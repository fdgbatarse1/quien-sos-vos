"""Render real portraits without changing the source files. Requires Pillow >=10."""

import argparse
import hashlib
import json
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps


def poster(image):
    # Keep the whole photograph. Do not crop out hats, glasses, or clothes.
    photo = ImageOps.pad(ImageOps.exif_transpose(image).convert("RGB"),
                         (480, 480), color="#302134")
    smooth = photo.filter(ImageFilter.MedianFilter(3))
    smooth = ImageEnhance.Color(smooth).enhance(1.23)
    smooth = ImageEnhance.Contrast(smooth).enhance(1.10)
    paint = smooth.quantize(colors=88, dither=Image.Dither.NONE).convert("RGB")
    # Outline existing features. Use tinted ink, not solid black over details.
    luminance = ImageOps.grayscale(smooth).filter(ImageFilter.GaussianBlur(0.85))
    edges = ImageChops.subtract(luminance.filter(ImageFilter.MaxFilter(3)), luminance)
    ink = edges.point(lambda x: min(145, max(0, (x-8)*4)))
    return Image.composite(Image.new("RGB", paint.size, "#281529"), paint, ink)


def build(source, output, review):
    source, output = source.resolve(), output.resolve()
    if source == output or output.is_relative_to(source):
        raise ValueError("Use an output folder outside the originals.")
    portraits = output / "portraits"
    portraits.mkdir(parents=True, exist_ok=True)
    rows = []
    seen = set()
    for file in sorted(source.iterdir(), key=lambda f: f.name.casefold()):
        if file.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            continue
        digest = hashlib.sha256(file.read_bytes()).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        filename = digest[:16] + ".jpg"
        with Image.open(file) as picture:
            poster(picture).save(portraits / filename, quality=90, optimize=True)
        rows.append({"source": file.name, "portrait": filename, "sha256": digest,
                     "traits": review.get(filename, {})})
    if not rows:
        raise ValueError("No portrait files found.")
    (output / "manifest.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False),
                                          encoding="utf-8")
    sheet = Image.new("RGB", (5*200, math.ceil(len(rows)/5)*228), "#231522")
    draw = ImageDraw.Draw(sheet)
    for i, row in enumerate(rows):
        x, y = i % 5 * 200, i // 5 * 228
        with Image.open(portraits / row["portrait"]) as tile:
            sheet.paste(tile.resize((196, 196)), (x, y))
        draw.text((x+3,y+199), row["source"], fill="#ffddc5")
        draw.text((x+3,y+213), row["portrait"], fill="#bda6cc")
    sheet.save(output / "contact.jpg", quality=92)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--review", type=Path,
                        help="JSON of manually reviewed traits keyed by output filename.")
    args = parser.parse_args()
    review = json.loads(args.review.read_text(encoding="utf-8")) if args.review else {}
    build(args.source, args.output, review)
