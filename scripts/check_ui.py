#!/usr/bin/env python3
"""Static checks for the vanilla frontend and UI3 token discipline."""
from html.parser import HTMLParser
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / 'static'
REQUIRED_FILES = ('index.html', 'app.js', 'style.css', 'tokens.css', 'favicon.svg')


class HtmlChecker(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = []
        self.buttons = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.append(attrs['id'])


def main():
    for name in REQUIRED_FILES:
        if not (STATIC / name).is_file():
            raise SystemExit(f'Thiếu tệp giao diện: static/{name}')

    html = (STATIC / 'index.html').read_text(encoding='utf-8')
    parser = HtmlChecker()
    parser.feed(html)
    duplicates = sorted({item for item in parser.ids if parser.ids.count(item) > 1})
    if duplicates:
        raise SystemExit(f'ID HTML bị trùng: {", ".join(duplicates)}')

    tokens = (STATIC / 'tokens.css').read_text(encoding='utf-8')
    style = (STATIC / 'style.css').read_text(encoding='utf-8')
    defined = set(re.findall(r'(--[a-z0-9-]+)\s*:', tokens))
    used = set(re.findall(r'var\((--[a-z0-9-]+)', style))
    missing = sorted(used - defined)
    if missing:
        raise SystemExit(f'Token CSS chưa định nghĩa trong tokens.css: {", ".join(missing)}')
    if ':root[data-theme="dark"]' not in tokens:
        raise SystemExit('Thiếu bộ token dark mode trong tokens.css')
    if re.search(r'#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(', style):
        raise SystemExit('style.css chứa màu hard-code; chỉ dùng token trong tokens.css')
    for font in ('Segoe UI', 'Noto Sans', 'DejaVu Sans'):
        if font not in tokens:
            raise SystemExit(f'Thiếu font hỗ trợ tiếng Việt trong tokens.css: {font}')
    path_box = re.search(r'\.path-item\s*\{[^}]*\}', style, re.S)
    if not path_box or 'font-family: var(--font-sans)' not in path_box.group(0):
        raise SystemExit('.path-item phải dùng font sans để hiển thị tiếng Việt đúng')

    print('UI checks passed: HTML hợp lệ, token UI3 đầy đủ, không hard-code màu trong style.css.')


if __name__ == '__main__':
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:  # pragma: no cover - CI fallback message
        print(f'UI check thất bại: {exc}', file=sys.stderr)
        raise SystemExit(1)
