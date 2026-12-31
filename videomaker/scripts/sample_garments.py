"""One plain drawn garment for every garment type, for the start-up check and the tests."""

from __future__ import annotations

import io
from dataclasses import dataclass

from PIL import Image, ImageDraw

from model.instruction_parser import GarmentCaseId

Rgb = tuple[int, int, int]

PICTURE_SIZE = (640, 860)
BACKGROUND: Rgb = (238, 240, 244)


@dataclass(frozen=True)
class SampleGarment:
    colour: Rgb
    accent: Rgb
    description: str  # names the garment type, so that the type can be found in the text


SAMPLE_GARMENTS: dict[GarmentCaseId, SampleGarment] = {
    "inner_bra": SampleGarment((196, 118, 138), (222, 152, 170), "soft dusty rose everyday comfort bra"),
    "inner_panty_brief": SampleGarment(
        (176, 138, 156), (204, 168, 184), "seamless cotton hipster panty brief"
    ),
    "inner_lingerie_set": SampleGarment(
        (142, 42, 72), (186, 82, 110), "wine lace matching lingerie innerwear set"
    ),
    "inner_shapewear": SampleGarment((92, 78, 72), (124, 108, 100), "mocha seamless shapewear tummy tucker"),
    "inner_camisole_slip": SampleGarment((112, 136, 156), (148, 170, 188), "slate satin soft camisole slip"),
    "two_piece_coord": SampleGarment((18, 108, 122), (14, 86, 98), "teal two piece shirt and trouser set"),
    "full_dress": SampleGarment((156, 38, 82), (196, 72, 116), "rose maroon full maxi dress"),
    "upper_top": SampleGarment((42, 74, 152), (76, 110, 186), "royal blue embroidered kurti top"),
    "lower_bottom": SampleGarment((58, 62, 74), (82, 88, 102), "charcoal wide leg palazzo trouser"),
    "nightwear_set": SampleGarment(
        (118, 72, 146), (154, 104, 182), "lavender satin cozy nightwear pajama set"
    ),
    "saree_ethnic": SampleGarment((176, 46, 52), (218, 168, 62), "crimson and gold festive ethnic saree"),
}


def draw_garment(sample: SampleGarment) -> bytes:
    """A PNG picture of a plain shape with a neckline, a front border and woven lines."""
    width, height = PICTURE_SIZE

    def at(x: float, y: float) -> tuple[int, int]:
        return int(width * x), int(height * y)

    picture = Image.new("RGB", PICTURE_SIZE, BACKGROUND)
    canvas = ImageDraw.Draw(picture)
    canvas.rounded_rectangle((*at(0.14, 0.12), *at(0.86, 0.88)), radius=36, fill=sample.colour)
    canvas.rectangle((*at(0.46, 0.14), *at(0.54, 0.86)), fill=sample.accent)
    canvas.polygon([at(0.36, 0.12), at(0.50, 0.24), at(0.64, 0.12)], fill=BACKGROUND)
    for y in range(int(height * 0.16), int(height * 0.86), 28):
        canvas.line([(int(width * 0.16), y), (int(width * 0.84), y)], fill=sample.accent, width=2)
    buffer = io.BytesIO()
    picture.save(buffer, format="PNG")
    return buffer.getvalue()
