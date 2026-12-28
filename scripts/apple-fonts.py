# The handwritings of the page as files the native apps can read (TTF), from the same
# packages the page takes them from (@fontsource; the licences go along):
#   pip install fonttools brotli
#   python3 scripts/apple-fonts.py
# Prints the name each one has for iOS (see src/lib/fonts.ts and tests/apple/drawings.ts).

import shutil
from pathlib import Path

from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'node_modules/@fontsource'
OUT = ROOT / 'apple/Shared/Fonts'
FONTS = {
    'patrick': 'patrick-hand', 'kalam': 'kalam', 'handlee': 'handlee', 'neucha': 'neucha',
    'schoolbell': 'schoolbell', 'indie': 'indie-flower', 'shadows': 'shadows-into-light-two',
    'annie': 'annie-use-your-telescope', 'sueellen': 'sue-ellen-francisco',
    'covered': 'covered-by-your-grace', 'delicious': 'delicious-handrawn', 'gaegu': 'gaegu',
}


def read(package):
    font = TTFont(SOURCE / package / 'files' / f'{package}-latin-400-normal.woff2')
    font.flavor = None
    return font


def fill_in(font, other):
    """What the font has not (Gaegu: ä, ö, ü …), written by the other hand, as on the page."""
    scale = font['head'].unitsPerEm / other['head'].unitsPerEm
    have, there, shapes = font.getBestCmap(), other.getBestCmap(), other.getGlyphSet()
    order = font.getGlyphOrder()
    for code, name in there.items():
        if code in have or code < 0x20:
            continue
        pen = TTGlyphPen(None)
        # (composed letters are taken apart: their parts are not in this font)
        from fontTools.pens.recordingPen import DecomposingRecordingPen
        drawn = DecomposingRecordingPen(shapes)
        shapes[name].draw(drawn)
        drawn.replay(TransformPen(pen, (scale, 0, 0, scale, 0, 0)))
        new = f'other{code:04X}'
        order.append(new)
        font['glyf'][new] = pen.glyph()
        font['hmtx'][new] = (round(other['hmtx'][name][0] * scale), round(other['hmtx'][name][1] * scale))
        for table in font['cmap'].tables:
            if table.isUnicode():
                table.cmap[code] = new
    font.setGlyphOrder(order)
    # (hints and the rest of the shaping know nothing of the new letters)
    for tag in ('GSUB', 'GPOS', 'GDEF', 'fpgm', 'prep', 'cvt ', 'gasp', 'vhea', 'vmtx', 'VORG'):
        if tag in font:
            del font[tag]


OUT.mkdir(parents=True, exist_ok=True)
for key, package in FONTS.items():
    font = read(package)
    if key == 'gaegu':
        fill_in(font, read('patrick-hand'))
    missing = [c for c in 'ÄÖÜäöüß„“–·…€' if ord(c) not in font.getBestCmap()]
    font.save(OUT / f'{key}.ttf')
    shutil.copy(SOURCE / package / 'LICENSE', OUT / f'{key}-LICENSE.txt')
    print(key, font['name'].getDebugName(6), (OUT / f'{key}.ttf').stat().st_size // 1024, 'KB', 'without ' + ''.join(missing) if missing else '')
