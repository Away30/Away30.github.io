#!/usr/bin/env python3
"""talking 那一页的宋体：只取 data/talking.json 用到的字。改了那份文件以后跑一遍：python3 scripts/columns/font.py
字体是思源宋体（Noto Serif SC，SIL OFL 1.1），从 Google Fonts 取子集。没跑也能看，只是新出现的字会用系统的宋体。"""
import json, pathlib, re, urllib.parse, urllib.request
ROOT = pathlib.Path(__file__).resolve().parents[2]
says = json.loads((ROOT / 'data/talking.json').read_text('utf8'))
chars = ''.join(sorted(set(''.join(s['text'] for s in says)) - {' ', '\n'}))
if not chars:
    print('Talking 暂无动态，保留原字体。')
    raise SystemExit(0)
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read()
css = get('https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@700&text=' + urllib.parse.quote(chars)).decode()
urls = re.findall(r'url\((https://fonts\.gstatic\.com/[^)]+)\) format\(.woff2.\)', css)
assert len(urls) == 1, css[:400]
data = get(urls[0])
assert data[:4] == b'wOF2'
(ROOT / 'css/font/song-700.woff2').write_bytes(data)
print(len(chars), '个字', round(len(data) / 1024, 1), 'KB')
