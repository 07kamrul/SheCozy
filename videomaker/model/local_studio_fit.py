"""The built-in studio: cuts a garment out of its photo and lays it on the studio model or a display card."""

from __future__ import annotations

import math
from pathlib import Path
from statistics import median

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

Box = tuple[float, float, float, float]
Rgb = tuple[int, int, int]

MASK_WIDTH = 256
CARD_SIZE = (768, 1152)
SOLID = 128  # from this opacity a pixel counts as garment

# The rows, as parts of the garment's height, where it is as wide as the body below it: under the sleeves of
# a top, at the waistband of trousers and skirts, and around the waist of a dress.
BODY_ROWS: dict[str, tuple[float, float]] = {
    "upper_body": (0.55, 0.85),
    "lower_body": (0.04, 0.16),
    "overall": (0.28, 0.45),
}
CARD_COLOURS: dict[str, tuple[Rgb, Rgb]] = {
    "studio_front_full": ((248, 241, 244), (233, 221, 232)),
    "studio_three_quarter": ((246, 242, 238), (229, 220, 218)),
    "studio_upper_mid": ((244, 240, 247), (226, 218, 236)),
}
# Largest width and height, turn in degrees and height of the middle, for each view of the display card.
CARD_VIEWS: dict[str, tuple[float, float, float, float]] = {
    "studio_front_full": (0.70, 0.56, 0.0, 0.48),
    "studio_three_quarter": (0.72, 0.58, -3.5, 0.47),
    "studio_upper_mid": (0.80, 0.64, 1.5, 0.46),
}


def _border_colour(image: Image.Image) -> tuple[float, float, float]:
    """The backdrop of the photo. The median ignores the few points where the garment touches the edge."""
    right, bottom = image.width - 1, image.height - 1
    xs, ys = (0, right // 2, right), (0, bottom // 2, bottom)
    points = [image.getpixel((x, y)) for x in xs for y in ys if (x, y) != (xs[1], ys[1])]
    red, green, blue = (float(median(channel)) for channel in zip(*points, strict=True))
    return red, green, blue


def _garment_mask(rgb: Image.Image, tolerance: float) -> Image.Image:
    """Opaque where the photo differs from its backdrop, with a soft edge."""
    backdrop = _border_colour(rgb)
    size = (min(rgb.width, MASK_WIDTH), max(1, round(rgb.height * min(rgb.width, MASK_WIDTH) / rgb.width)))
    small = rgb.resize(size, Image.Resampling.BILINEAR)
    raw = small.tobytes()
    soft_band = tolerance * 0.65
    alpha = bytes(
        int(255 * min(1.0, max(0.0, (math.dist(raw[start : start + 3], backdrop) - tolerance) / soft_band)))
        for start in range(0, len(raw), 3)
    )
    mask = Image.frombytes("L", size, alpha).filter(ImageFilter.GaussianBlur(radius=1.2))
    return mask.resize(rgb.size, Image.Resampling.BILINEAR)


def _whole_photo(rgb: Image.Image) -> Image.Image:
    """For a photo without a plain backdrop: its middle part with soft round corners."""
    width, height = rgb.size
    middle = rgb.crop((int(width * 0.09), int(height * 0.09), int(width * 0.91), int(height * 0.91)))
    mask = Image.new("L", middle.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((4, 4, middle.width - 4, middle.height - 4), radius=24, fill=248)
    middle.putalpha(mask.filter(ImageFilter.GaussianBlur(radius=2.0)))
    return middle


def segment_garment_rgba(garment_img: Image.Image, *, tolerance: float = 34.0) -> Image.Image:
    """Remove a plain studio background and crop tightly around the garment."""
    rgb = garment_img.convert("RGB")
    mask = _garment_mask(rgb, tolerance)
    box = mask.point(lambda value: 255 if value >= SOLID else 0).getbbox()
    is_plausible = box and box[2] - box[0] > rgb.width * 0.18 and box[3] - box[1] > rgb.height * 0.18
    if not box or not is_plausible:
        return _whole_photo(rgb)
    rgb.putalpha(mask)
    return rgb.crop(box)


def _body_part(garment: Image.Image, category: str) -> tuple[int, int]:
    """Left and right edge of the part that covers the body, without sleeves or a wide hem."""
    solid = garment.getchannel("A").point(lambda value: 255 if value >= SOLID else 0)
    first, last = BODY_ROWS[category]
    middle = garment.width // 2
    edges: list[tuple[int, int]] = []
    for step in range(9):
        y = min(garment.height - 1, int(garment.height * (first + (last - first) * step / 8)))
        row = solid.crop((0, y, garment.width, y + 1)).tobytes()
        if row[middle]:
            right = row.find(0, middle)
            edges.append((row.rfind(0, 0, middle) + 1, garment.width if right < 0 else right))
    if not edges:
        return 0, garment.width
    return int(median(left for left, _ in edges)), int(median(right for _, right in edges))


def _paste(canvas: Image.Image, garment: Image.Image, left: int, top: int) -> Box:
    """Paste with the shadows of the picture below, and return the garment's place as fractions."""
    colours = garment.convert("RGB")
    below = canvas.crop((left, top, left + garment.width, top + garment.height))
    shaded = ImageChops.blend(colours, ImageChops.multiply(colours, below), 0.16)
    canvas.paste(shaded, (left, top), garment.getchannel("A").filter(ImageFilter.GaussianBlur(radius=1.0)))
    width, height = canvas.size
    return left / width, top / height, (left + garment.width) / width, (top + garment.height) / height


def render_studio_model_fit(
    garment: Image.Image, avatar: Image.Image, body_box: Box, category: str
) -> tuple[Image.Image, Box]:
    """Lay a cut-out garment on the studio model without changing its proportions.

    `body_box` says how wide the body is there, where the garment starts, and how far down it may reach.
    """
    canvas = avatar.convert("RGB")
    left, right = _body_part(garment, category)
    body_width = (body_box[2] - body_box[0]) * canvas.width
    scale = min(
        body_width / max(1, right - left),
        (body_box[3] - body_box[1]) * canvas.height / garment.height,
        canvas.width / garment.width,
    )
    size = (max(1, round(garment.width * scale)), max(1, round(garment.height * scale)))
    body_middle = (body_box[0] + body_box[2]) / 2 * canvas.width
    x = round(body_middle - (left + right) / 2 * scale)
    placed = _paste(
        canvas, garment.resize(size, Image.Resampling.LANCZOS), x, round(body_box[1] * canvas.height)
    )
    return canvas, placed


def _empty_card(pose_id: str) -> Image.Image:
    """A soft backdrop with a light spot in the middle. No person and no mannequin."""
    width, height = CARD_SIZE
    top, bottom = CARD_COLOURS[pose_id]
    shade = Image.linear_gradient("L").resize(CARD_SIZE)
    card = Image.composite(Image.new("RGB", CARD_SIZE, bottom), Image.new("RGB", CARD_SIZE, top), shade)
    light = Image.new("L", CARD_SIZE, 0)
    spot = (int(width * 0.12), int(height * 0.16), int(width * 0.88), int(height * 0.78))
    ImageDraw.Draw(light).ellipse(spot, fill=110)
    card.paste((255, 255, 255), mask=light.filter(ImageFilter.GaussianBlur(radius=48)))
    return card


def render_boutique_mannequin_view(garment: Image.Image, *, pose_id: str) -> tuple[Image.Image, Box]:
    """Show a garment by itself on a display card. This is the only way underwear is ever shown."""
    card = _empty_card(pose_id)
    width, height = card.size
    max_width, max_height, turn, middle = CARD_VIEWS[pose_id]
    scale = min(width * max_width / garment.width, height * max_height / garment.height)
    size = (max(1, round(garment.width * scale)), max(1, round(garment.height * scale)))
    polished = ImageEnhance.Contrast(garment.convert("RGB")).enhance(1.06)
    polished.putalpha(garment.getchannel("A"))
    fitted = polished.resize(size, Image.Resampling.LANCZOS)
    if turn:
        fitted = fitted.rotate(turn, resample=Image.Resampling.BICUBIC, expand=True)

    left, top = (width - fitted.width) // 2, int(height * middle) - fitted.height // 2
    shadow = Image.new("L", card.size, 0)
    shadow.paste(fitted.getchannel("A").point(lambda value: int(value * 0.32)), (left + 10, top + 18))
    card.paste((32, 24, 38), mask=shadow.filter(ImageFilter.GaussianBlur(radius=16)))
    card.paste(fitted, (left, top), fitted)
    return card, (left / width, top / height, (left + fitted.width) / width, (top + fitted.height) / height)


def render_local_studio_frame(
    garment_path: Path,
    avatar_path: Path,
    output_path: Path,
    *,
    pose_id: str,
    body_box: Box,
    category: str,
    on_display: bool,
) -> Box:
    """Render one picture and return where the garment is in it."""
    with Image.open(garment_path) as photo:
        garment = segment_garment_rgba(photo)
    if on_display:
        picture, placed = render_boutique_mannequin_view(garment, pose_id=pose_id)
    else:
        with Image.open(avatar_path) as avatar:
            picture, placed = render_studio_model_fit(garment, avatar, body_box, category)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    picture.save(output_path, format="PNG", compress_level=1)
    return placed
