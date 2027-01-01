#!/usr/bin/env python3
"""Writes app/card-fonts.css: the ten digits a player's card is numbered in.

The card's numbers are IBM Plex Sans Arabic (SIL Open Font License 1.1). The
page needs eleven glyphs of it, so it carries those and nothing else, under a
name of their own as the licence asks.

    python3 tools/build-card-fonts.py <folder with IBMPlexSansArabic-*.otf>

The files are in the app's repository, under Sirr/App. Needs fonttools and
brotli.
"""

import base64
import io
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

OUT = pathlib.Path(__file__).resolve().parent.parent / "app/card-fonts.css"
WEIGHTS = [("Medium", 500), ("SemiBold", 600)]
GLYPHS = "0123456789—"

HEADER = """/* The numbers on a player's card: the ten digits of IBM Plex Sans Arabic, and
   nothing else of it. Copyright 2019 IBM Corp. All rights reserved. This Font
   Software is licensed under the SIL Open Font License, Version 1.1
   (http://scripts.sil.org/OFL). A subset may not carry the original's reserved
   name, so here it is called Tamrin Card Digits.
   Rebuilt by tools/build-card-fonts.py. */
"""


def digits(path: pathlib.Path) -> str:
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern"]
    options.name_IDs = [0, 13, 14]
    options.notdef_outline = True
    options.hinting = False
    font = TTFont(path)
    cutter = subset.Subsetter(options)
    cutter.populate(text=GLYPHS)
    cutter.subset(font)
    font.flavor = "woff2"
    out = io.BytesIO()
    font.save(out)
    return base64.b64encode(out.getvalue()).decode()


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 1
    source = pathlib.Path(sys.argv[1])
    blocks = [HEADER]
    for name, weight in WEIGHTS:
        data = digits(source / f"IBMPlexSansArabic-{name}.otf")
        blocks.append(
            "@font-face {\n"
            "  font-family: 'Tamrin Card Digits';\n"
            f"  font-weight: {weight};\n"
            "  font-display: block;\n"
            f"  src: url(data:font/woff2;base64,{data}) format('woff2');\n"
            "}\n"
        )
    OUT.write_text("".join(blocks), encoding="utf-8")
    print(f"{OUT} ({OUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
