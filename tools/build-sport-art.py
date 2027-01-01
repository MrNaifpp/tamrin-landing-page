#!/usr/bin/env python3
"""The app's picture libraries, cut for the web.

    python3 tools/build-sport-art.py <path to SportArt> [<path to Assets.xcassets>]

Writes app/assets/sport/<sport>/<name>.webp at the width a phone can show and
<name>-small.webp for the archive. Names stay the app's own: the picture a date
wears is drawn from them (app/src/session-art.js), so both draw the same one.
Nothing is enlarged. Pictures no longer in the app's folder are removed.
"""
import sys
from pathlib import Path
from PIL import Image, ImageOps

SIZES = (('', 1200, 82), ('-small', 560, 78))
OUT = Path(__file__).resolve().parent.parent / 'app/assets/sport'


def cut(source, folder, name):
    image = ImageOps.exif_transpose(Image.open(source)).convert('RGB')
    made = []
    for suffix, width, quality in SIZES:
        copy = image if image.width <= width else image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
        target = folder / f'{name}{suffix}.webp'
        copy.save(target, 'WEBP', quality=quality, method=6)
        made.append(target.name)
    return made


def main():
    library = Path(sys.argv[1])
    for sport in sorted(each for each in library.iterdir() if each.is_dir()):
        pictures = sorted(each for each in sport.iterdir() if each.suffix.lower() in ('.jpg', '.jpeg', '.png', '.heic', '.webp'))
        if not pictures:
            continue
        folder = OUT / sport.name
        folder.mkdir(parents=True, exist_ok=True)
        kept = [name for picture in pictures for name in cut(picture, folder, picture.stem)]
        for old in folder.iterdir():
            if old.name not in kept:
                old.unlink()
        print(sport.name, [picture.name for picture in pictures], sum(each.stat().st_size for each in folder.iterdir()) // 1024, 'KB')


main()
