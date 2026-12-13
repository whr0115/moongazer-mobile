#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从选中的星盘原图生成 PWA 三套图标 + Android mipmap / 自适应图标。

用法：python3 make-icons.py <原图路径>
原图要求：正方形、深色底、主体居中。这里按 MIUI 14 的圆形/圆角遮罩留足安全区。
"""
import sys, pathlib
from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).parent
SRC = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'design' / 'source.png'
im = Image.open(SRC).convert('RGBA')
assert im.width == im.height, '原图必须为正方形'
S = im.width

# 取四角平均色当纯色背景（原图本身就是深色渐变，maskable/foreground 需要不透明底）
corners = [im.getpixel(p) for p in [(4, 4), (S - 5, 4), (4, S - 5), (S - 5, S - 5)]]
BG = tuple(sum(c[i] for c in corners) // len(corners) for i in range(3)) + (255,)


def resize(n):
    return im.resize((n, n), Image.LANCZOS)


def opaque_bg(n):
    """纯色底 + 居中图案，图案缩到 n*0.82，四周留安全边距（maskable / 桌面 PNG）"""
    canvas = Image.new('RGBA', (n, n), BG)
    k = int(n * 0.82)
    fg = resize(k)
    canvas.alpha_composite(fg, ((n - k) // 2, (n - k) // 2))
    return canvas


def round_icon(n):
    """圆形版：深色圆底，圆外透明，图案同样缩到 0.82"""
    base = opaque_bg(n)
    mask = Image.new('L', (n, n), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, n - 1, n - 1), fill=255)
    base.putalpha(mask)
    return base


def adaptive_foreground(n):
    """自适应图标前景：透明底，主体居中占 108dp 画布的约 62%（安全区内）"""
    canvas = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    k = int(n * 0.62)
    fg = resize(k)
    canvas.alpha_composite(fg, ((n - k) // 2, (n - k) // 2))
    return canvas


# ---- PWA 三套 ----
IC = HERE / 'icons'
IC.mkdir(exist_ok=True)
resize(192).save(IC / 'icon-192.png')
resize(512).save(IC / 'icon-512.png')
opaque_bg(512).convert('RGB').save(IC / 'icon-maskable-512.png')

# ---- Android mipmap（满幅方形给旧版 / fallback，圆形给 roundIcon）----
RES = HERE / 'android-native/app/src/main/res'
DENS = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for d, n in DENS.items():
    p = RES / f'mipmap-{d}'
    p.mkdir(exist_ok=True)
    resize(n).save(p / 'ic_launcher.png')
    round_icon(n).save(p / 'ic_launcher_round.png')

# 自适应图标前景（432 = 108dp × 4 for xxxhdpi）
(RES / 'mipmap-xxxhdpi').mkdir(exist_ok=True)
adaptive_foreground(432).save(RES / 'mipmap-xxxhdpi/ic_launcher_foreground.png')

(RES / 'mipmap-anydpi-v26').mkdir(exist_ok=True)
adaptive = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
'''
(RES / 'mipmap-anydpi-v26/ic_launcher.xml').write_text(adaptive, encoding='utf-8')
(RES / 'mipmap-anydpi-v26/ic_launcher_round.xml').write_text(adaptive, encoding='utf-8')
(RES / 'values/colors.xml').write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
    f'    <color name="ic_launcher_background">#{BG[0]:02x}{BG[1]:02x}{BG[2]:02x}</color>\n'
    '</resources>\n', encoding='utf-8')

# 留一份原图归档，方便以后换配色重新生成
# 源图已归档在 design/source.png，不重复写回 icons/
print(f'背景色 #{BG[0]:02x}{BG[1]:02x}{BG[2]:02x}')
print('生成：PWA 3 张 + mipmap 5 档×2 + 自适应前景/XML/colors')
