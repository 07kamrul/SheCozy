"""The built-in studio: garments keep their shape and go to the right part of the body."""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image, ImageChops, ImageDraw

from model.local_studio_fit import render_local_studio_frame, segment_garment_rgba
from model.vton_engine import MODEL_DIR, HybridVTONRouter, load_model_manifest

AVATARS = {avatar["id"]: avatar for avatar in load_model_manifest()["avatars"]}
BLUE = (30, 60, 150)
# Outlines in a 400 x 600 picture: a shirt with wide sleeves, trousers with a gap, and a flared dress.
SHAPES: dict[str, list[tuple[int, int]]] = {
    "upper_body": [
        (130, 100), (270, 100), (380, 190), (340, 240), (270, 200), (270, 400), (130, 400), (130, 200), (60, 240),
        (20, 190),
    ],
    "lower_body": [(130, 60), (270, 60), (290, 540), (215, 540), (200, 200), (185, 540), (110, 540)],
    "overall": [(140, 40), (260, 40), (250, 220), (330, 560), (70, 560), (150, 220)],
}  # fmt: skip


def garment_picture(folder: Path, category: str) -> Path:
    image = Image.new("RGB", (400, 600), (240, 240, 244))
    ImageDraw.Draw(image).polygon(SHAPES[category], fill=BLUE)
    path = folder / f"{category}.png"
    image.save(path)
    return path


def outline(points: list[tuple[int, int]]) -> tuple[int, int, int, int]:
    xs, ys = [x for x, _ in points], [y for _, y in points]
    return min(xs), min(ys), max(xs), max(ys)


def dress(folder: Path, pose: str, category: str) -> tuple[Image.Image, Image.Image, tuple[float, ...]]:
    """Return the studio model before, after, and the place the renderer reports."""
    avatar = MODEL_DIR / AVATARS[pose]["file"]
    output = folder / "out.png"
    placed = render_local_studio_frame(
        garment_picture(folder, category),
        avatar,
        output,
        pose_id=pose,
        body_box=tuple(AVATARS[pose]["body_boxes"][category]),
        category=category,
        on_display=False,
    )
    with Image.open(avatar) as before, Image.open(output) as after:
        return before.convert("RGB"), after.convert("RGB"), placed


def changed(before: Image.Image, after: Image.Image) -> Image.Image:
    """White where the garment is."""
    return ImageChops.difference(before, after).convert("L").point(lambda value: 255 if value > 20 else 0)


def width_of_row(mask: Image.Image, y: int) -> int:
    box = mask.crop((0, y, mask.width, y + 1)).getbbox()
    return box[2] - box[0] if box else 0


def test_zero_api_auto_router_defaults_to_local_studio_fit() -> None:
    router = HybridVTONRouter(preferred_backend="auto", cuda_override=False)

    assert router.status().active_backend == "local_studio_fit"
    assert router.status().ready_for_local_generation is True
    assert router.resolve_backend().name == "local_studio_fit"


def test_segment_garment_removes_light_and_dark_backgrounds() -> None:
    for bg_rgb, fg_rgb in [((245, 245, 248), (180, 50, 90)), ((18, 20, 26), (220, 180, 195))]:
        img = Image.new("RGB", (400, 500), bg_rgb)
        ImageDraw.Draw(img).rounded_rectangle((80, 90, 320, 410), radius=30, fill=fg_rgb)
        segmented = segment_garment_rgba(img)
        assert segmented.mode == "RGBA"
        # Tightly cropped around foreground
        assert segmented.width < 320
        assert segmented.height < 420


def test_a_garment_that_touches_the_edge_of_its_photo_is_still_cut_out() -> None:
    photo = Image.new("RGB", (400, 600), (240, 240, 244))
    ImageDraw.Draw(photo).rectangle((140, 80, 260, 599), fill=BLUE)

    garment = segment_garment_rgba(photo)

    assert garment.width < 140  # and not the whole photo with its background


@pytest.mark.parametrize("category", list(SHAPES))
@pytest.mark.parametrize("pose", list(AVATARS))
def test_a_garment_keeps_its_shape(tmp_path: Path, pose: str, category: str) -> None:
    before, after, placed = dress(tmp_path, pose, category)

    left, top, right, bottom = outline(SHAPES[category])
    shape = (right - left) / (bottom - top)
    placed_width = (placed[2] - placed[0]) * before.width
    placed_height = (placed[3] - placed[1]) * before.height
    assert placed_width / placed_height == pytest.approx(shape, rel=0.04)
    seen = changed(before, after).getbbox()
    assert seen is not None
    if seen[3] < before.height:  # else the picture ends before the garment does
        assert (seen[2] - seen[0]) / (seen[3] - seen[1]) == pytest.approx(shape, rel=0.06)


@pytest.mark.parametrize("category", list(SHAPES))
@pytest.mark.parametrize("pose", list(AVATARS))
def test_a_garment_goes_to_its_part_of_the_body(tmp_path: Path, pose: str, category: str) -> None:
    before, after, _ = dress(tmp_path, pose, category)
    left, top, right, bottom = AVATARS[pose]["body_boxes"][category]

    seen = changed(before, after).getbbox()

    assert seen is not None
    assert seen[1] / before.height == pytest.approx(top, abs=0.02)
    assert seen[3] / before.height <= min(1.0, bottom) + 0.01
    assert (seen[0] + seen[2]) / 2 / before.width == pytest.approx((left + right) / 2, abs=0.03)


def test_trousers_start_below_the_chest_and_a_dress_covers_both() -> None:
    for avatar in AVATARS.values():
        boxes = avatar["body_boxes"]
        assert boxes["lower_body"][1] > (boxes["upper_body"][1] + boxes["upper_body"][3]) / 2
        assert boxes["overall"][1] == pytest.approx(boxes["upper_body"][1], abs=0.01)
        assert boxes["overall"][3] == pytest.approx(boxes["lower_body"][3], abs=0.03)


def test_wide_sleeves_do_not_make_a_shirt_too_small(tmp_path: Path) -> None:
    before, after, _ = dress(tmp_path, "studio_front_full", "upper_body")
    left, _, right, _ = AVATARS["studio_front_full"]["body_boxes"]["upper_body"]

    mask = changed(before, after)
    seen = mask.getbbox()
    assert seen is not None
    row = seen[1] + (seen[3] - seen[1]) * 7 // 10  # below the sleeves

    assert width_of_row(mask, row) == pytest.approx((right - left) * before.width, rel=0.08)


def test_a_very_long_garment_ends_where_the_body_ends(tmp_path: Path) -> None:
    image = Image.new("RGB", (400, 1200), (240, 240, 244))
    ImageDraw.Draw(image).rectangle((170, 20, 230, 1180), fill=BLUE)
    image.save(tmp_path / "long.png")
    box = tuple(AVATARS["studio_front_full"]["body_boxes"]["overall"])

    placed = render_local_studio_frame(
        tmp_path / "long.png",
        MODEL_DIR / AVATARS["studio_front_full"]["file"],
        tmp_path / "out.png",
        pose_id="studio_front_full",
        body_box=box,
        category="overall",
        on_display=False,
    )

    assert placed[3] <= box[3] + 0.005


@pytest.mark.parametrize("pose", list(AVATARS))
def test_underwear_goes_on_an_empty_display_card(
    tmp_path: Path, all_dress_fixtures: dict[str, Path], pose: str
) -> None:
    output = tmp_path / "card.png"

    placed = render_local_studio_frame(
        all_dress_fixtures["inner_bra"],
        tmp_path / "no-person.png",
        output,
        pose_id=pose,
        body_box=(0.3, 0.2, 0.7, 0.9),
        category="upper_body",
        on_display=True,
    )

    with Image.open(output) as card:
        assert card.size == (768, 1152)
        garment = card.convert("RGB").getpixel((300, int((placed[1] + placed[3]) / 2 * 1152)))
    assert 0 < placed[0] < placed[2] < 1
    assert 0 < placed[1] < placed[3] < 1
    assert garment[0] > garment[1] + 40  # the rose colour of the test garment
