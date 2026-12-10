#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 PWA 目录打包成一个可直接用文件管理器打开的 HTML（单文件版）。"""
import pathlib, re

here = pathlib.Path(__file__).parent
html = (here / 'index.html').read_text(encoding='utf-8')
css = (here / 'styles.css').read_text(encoding='utf-8')
core = (here / 'core.js').read_text(encoding='utf-8')
app = (here / 'app.js').read_text(encoding='utf-8')

for name, code in [('core.js', core), ('app.js', app)]:
    assert '</script' not in code.lower(), f'{name} 含 </script>，内联会截断'

html = html.replace('<link rel="manifest" href="manifest.webmanifest">\n', '')
html = re.sub(r'<link rel="(?:icon|apple-touch-icon)"[^>]*>\n?', '', html)
html = html.replace('<link rel="stylesheet" href="styles.css">',
                    '<style>\n' + css + '\n</style>')
html = html.replace('<script src="core.js"></script>',
                    '<script>window.MG_SINGLE_FILE=true;</script>\n<script>\n' + core + '\n</script>')
html = html.replace('<script src="app.js"></script>', '<script>\n' + app + '\n</script>')

out = here.parent / '望月手机祈愿簿-单文件版.html'
out.write_text(html, encoding='utf-8')
print(f'生成 {out.name}  {out.stat().st_size / 1024:.1f} KB')
