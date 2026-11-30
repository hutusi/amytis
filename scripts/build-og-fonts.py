#!/usr/bin/env python3
"""Build the fonts the generated share cards (src/app/og/) render with.

Usage:
  python3 -m pip install fonttools brotli
  python3 scripts/build-og-fonts.py <full-NotoSerifSC-Bold.otf>

Writes src/fonts/og/. next/og (Satori) reads only ttf, otf and woff, so the
site's woff2 fonts are re-saved as plain TrueType. Chinese titles need a CJK
font: Noto Serif SC Bold (Serif/SubsetOTF/SC/NotoSerifSC-Bold.otf in the
notofonts/noto-cjk repository) is cut down to the CJK Unified Ideographs block
(U+4E00-U+9FFF, every hanzi in common use, rare ones such as 昇 included) plus
CJK punctuation. On top of that it keeps any character the cards draw that
Inter and Baskerville lack and Noto Serif SC has (Extension A/B hanzi, kana,
Cyrillic). It reads those from `bun scripts/og-card-chars.ts`: titles, series
and book names, authors and the site name, drafts and the placeholder card
included. That covers the text the build's [og] warning checks.

next/og fetches any glyph its fonts lack from Google Fonts during the build.
Offline and on mainland-China builds that stalls and prints boxes, and the
build names those characters in an [og] warning. Re-run this script when it
does. Emoji are never bundled: next/og always downloads them as images.
"""

from __future__ import annotations

import io
import json
import subprocess
import sys
import unicodedata
from pathlib import Path

try:
    import brotli  # noqa: F401 -- fontTools needs it to read WOFF2
    from fontTools import subset
    from fontTools.ttLib import TTFont
except ImportError:
    sys.exit("build-og-fonts.py needs fontTools and brotli: python3 -m pip install fonttools brotli")


ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src" / "fonts"
OUT_DIR = SRC_DIR / "og"

# Site fonts re-saved for Satori: the card title is set in Baskerville, the
# kicker and meta lines in Inter.
WOFF2_TO_TTF = ["LibreBaskerville-Bold", "Inter-Regular", "Inter-Bold"]

PUNCTUATION_RANGES = [
    (0x00B7, 0x00B7),  # middle dot
    (0x2010, 0x2027),  # dashes, curly quotes, ellipsis
    (0x3000, 0x303F),  # CJK symbols and punctuation: 、。「」《》【】
    (0xFF00, 0xFFEF),  # fullwidth forms: ，！？：；（）
]


# CJK Unified Ideographs: GB2312's 6,763 common hanzi and the ~14,000 rarer ones
# (in names, place names, product names, classical text) that GB2312 leaves out.
HANZI_BLOCK = (0x4E00, 0x9FFF)


def block_hanzi(cmap: dict[int, str]) -> list[int]:
    """The hanzi of the CJK Unified Ideographs block that the upstream font draws."""
    lo, hi = HANZI_BLOCK
    return [cp for cp in range(lo, hi + 1) if cp in cmap]


def card_chars() -> set[int]:
    """Every character the share cards draw, from scripts/og-card-chars.ts."""
    try:
        result = subprocess.run(
            ["bun", "scripts/og-card-chars.ts"],
            cwd=ROOT,
            capture_output=True,
            check=True,
            # Bun writes UTF-8; the locale's default (GBK, cp1252, ASCII) would garble it.
            encoding="utf-8",
        )
    except FileNotFoundError:
        sys.exit("build-og-fonts.py runs `bun scripts/og-card-chars.ts`; install bun first")
    except subprocess.CalledProcessError as error:
        sys.exit(f"bun scripts/og-card-chars.ts failed:\n{error.stderr}")
    return {ord(ch) for ch in json.loads(result.stdout)}


def latin_coverage() -> set[int]:
    """Code points the re-saved Inter and Baskerville draw; the cards need no CJK copy of these."""
    covered: set[int] = set()
    for name in WOFF2_TO_TTF:
        covered.update(TTFont(OUT_DIR / f"{name}.ttf").getBestCmap())
    return covered


def convert_woff2(name: str) -> None:
    # recalcTimestamp off: a rebuild from the same inputs is byte-identical.
    font = TTFont(io.BytesIO((SRC_DIR / f"{name}.woff2").read_bytes()), recalcTimestamp=False)
    font.flavor = None
    font.save(OUT_DIR / f"{name}.ttf")


def subset_cjk(src: Path) -> None:
    font = TTFont(io.BytesIO(src.read_bytes()), recalcTimestamp=False)
    # Upstream maps ~30,900 code points; this script's own output ~21,300.
    if len(font.getBestCmap()) < 25000:
        sys.exit(f"{src} is already a subset; pass the full upstream NotoSerifSC-Bold.otf")

    hanzi = block_hanzi(font.getBestCmap())
    if len(hanzi) < 20000:
        sys.exit(f"expected 20,000+ hanzi in U+4E00-U+9FFF, found {len(hanzi)}")
    options = subset.Options()
    options.layout_features = ["locl", "ccmp", "kern", "palt", "halt"]
    options.name_IDs = ["*"]  # keep the copyright and license records
    options.hinting = False  # rasterized at 52px and up; hints only add bytes
    subsetter = subset.Subsetter(options)
    punctuation = [cp for lo, hi in PUNCTUATION_RANGES for cp in range(lo, hi + 1)]
    # Satori takes a mark from the font of the letter it sits on, so keep marks
    # even where Baskerville has them: on a CJK letter they must come from here.
    latin = {cp for cp in latin_coverage() if not unicodedata.category(chr(cp)).startswith("M")}
    wanted = card_chars() - latin - set(hanzi) - set(punctuation)
    extra = sorted(cp for cp in wanted if cp in font.getBestCmap())
    absent = sorted(wanted - set(extra))
    subsetter.populate(unicodes=hanzi + punctuation + extra)
    print(f"Block hanzi: {len(hanzi)}, extra card characters: {''.join(map(chr, extra))}")
    if absent:
        names = " ".join(f"{chr(cp)} (U+{cp:04X})" for cp in absent)
        # Whether a card still downloads one depends on the font that draws its
        # letter; the build's [og] warning knows that, this script doesn't.
        print(f"Not in Noto Serif SC, so not bundled (the build's [og] warning names any a card still needs): {names}")
    subsetter.subset(font)
    subset.save_font(font, str(OUT_DIR / "NotoSerifSC-Bold.otf"), options)


def main() -> None:
    # The characters printed below may not fit the log's encoding (ASCII, or
    # GBK and an emoji). Escape them rather than abort before the font is saved.
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(errors="backslashreplace")
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name in WOFF2_TO_TTF:
        convert_woff2(name)
    subset_cjk(Path(sys.argv[1]))
    for path in sorted(OUT_DIR.glob("*.[ot]tf")):
        print(f"{path.relative_to(ROOT)}: {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
