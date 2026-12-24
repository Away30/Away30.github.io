"""生成“星球电台”和“深空日报”两页：python3 scripts/radio/build.py

内容都在同目录的两个文件里，改完跑一遍这个脚本就行：
  songs.json  每首歌一条：id、date、title、artist、lyrics（[[英文, 中文], …]）、note（感想）；preview（苹果 30 秒试听）、apple、netease 没有就不写。
  daily.json  issues：每天一期，date、song（当天放哪首）、title、body、history（历史上的今天）、good / bad（黄历）；
              tales：星球见闻，每篇 song、date、kind、title、body。每期登截至当天最新的三篇，电台里那颗星球下面也会放。
  标题里的 | 是允许换行的地方，不会显示出来。
写出 radio/index.html、daily/index.html（最新一期）、daily/<日期>/index.html（往期）。页面外壳取自 voyage/index.html。
天数、航程、离下一颗星还有几天，和 js/voyage.js 用同一个算法：2022-01-19 出发，每秒 17 公里。
"""
import os, re, json, html
from datetime import date
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../..'); read = lambda p: open(os.path.join(ROOT, p), encoding='utf8').read(); e = lambda s: html.escape(s, quote=True)
SONGS, D = json.loads(read('scripts/radio/songs.json')), json.loads(read('scripts/radio/daily.json')); SHELL = read('voyage/index.html')
BORN, DAY = date(2022, 1, 19), 86400 * 17 / 149597870.7; NEXT = [('月球', .0026), ('火星', .52), ('木星', 4.20), ('土星', 8.58), ('天王星', 18.2), ('海王星', 29.1), ('冥王星', 38.5)]
on = lambda s: date(*map(int, s.split('-'))); days = lambda s: (on(s) - BORN).days; au = lambda s: (days(s) + .5) * DAY  # 按当天中午算
dot = lambda s: s.replace('-', '.'); phrases = lambda s: ''.join(f'<i>{e(p)}</i>' for p in s.split('|')); plain = lambda s: s.replace('|', '')
paras = lambda b: '\n'.join('<p>' + re.sub(r'^(\d\d:\d\d)', r'<b class="np-t">\1</b>', e(p)) + '</p>' for p in b); song = {s['id']: s for s in SONGS}

def page(path, title, desc, board, cls):
    h = SHELL
    for a, b in ((r'<title>.*?</title>', f'<title>{title} - Away的博客</title>'), (r'(?<=og:title" content=")[^"]*', title), (r'(?<=og:url" content=")[^"]*', f'https://away30.github.io/{path}index.html'), (r'(?<=<meta name="description" content=")[^"]*', e(desc)), (r'(?<=og:description" content=")[^"]*', e(desc)),
                 (r'<link rel="stylesheet" href="/css/pages.css">', '<link rel="stylesheet" href="/css/pages.css">\n<link rel="stylesheet" href="/css/radio.css">'), (r'<header style="[^"]*"', '<header style="height: 0;"'), (r'<div class="page-header hc-head fade-in-up">', '<div class="page-header sr-only">'), (r'id="subtitle" title="航程"', f'id="subtitle" title="{title}"'),
                 (r'<div id="board" class="hc-board">.*?(?=\s*<a id="scroll-top-button")', f'<div id="board" class="{cls}">\n{board}\n        </div>\n      </div>\n')):
        h, n = re.subn(a, lambda m: b, h, count=1, flags=re.S); assert n == 1, a
    p = os.path.join(ROOT, path); os.makedirs(p, exist_ok=True); open(p + 'index.html', 'w', encoding='utf8').write(h); print(path, len(h) // 1024, 'KB')

def radio():
    tales = {t['song']: t for t in D['tales']}; out = []
    for s in sorted(SONGS, key=lambda s: s['date']):
        q = [f'''      <li data-id="{s['id']}"{f' data-preview="{e(s["preview"])}"' if s.get('preview') else ''}>
        <p class="ra-d"><time datetime="{s['date']}">{dot(s['date'])}</time> <span>第 {days(s['date'])} 天，飞船在 {au(s['date']):.2f} AU 外</span></p>
        <h2>{e(s['title'])}</h2>
        <p class="ra-a">{e(s['artist'])}</p>
        <div class="ra-w">''']
        q += ['          <p>' + (f'<b lang="en">{e(p[0])}</b>' if len(p) > 1 else '') + f'<span>{e(p[-1])}</span></p>' for p in s['lyrics']]; q.append('        </div>')
        links = [f'<a href="{e(u)}" target="_blank" rel="noopener">{n}</a>' for n, u in (('Apple Music', s.get('apple')), ('网易云', s.get('netease') and f"https://music.163.com/song?id={s['netease']}")) if u]
        q.append(f'        <p class="ra-l"><span>听整首</span>{"".join(links)}</p>\n        <p class="ra-n">{e(s["note"])}</p>')
        t = tales.get(s['id'])
        if t: q.append(f'        <details class="ra-f"><summary><b>星球见闻</b>{e(plain(t["title"]))}</summary>\n{paras(t["body"])}\n        </details>')
        out.append('\n'.join(q) + '\n      </li>')
    today = max(D['issues'], key=lambda i: i['date'])['song']
    page('radio/', '星球电台', '一首歌一颗星球', f'    <section class="ra" data-today="{today}">\n      <ol class="ra-list">\n' + '\n'.join(out) + '\n      </ol>\n    </section>', 'ra-board')

def daily():
    issues = sorted(D['issues'], key=lambda i: i['date'])
    for k, i in enumerate(issues):
        n, a = days(i['date']), au(i['date']); lag = a * 499.004784 / 60; w = '一二三四五六日'[on(i['date']).weekday()]; y, m, d = map(int, i['date'].split('-')); nx = next(((x, int(v / DAY) - n) for x, v in NEXT if v > n * DAY), None); s = song[i['song']]; H = i.get('history')
        three = sorted((t for t in D['tales'] if t['date'] <= i['date']), key=lambda t: t['date'], reverse=True)[:3]; url = lambda j: '/daily/' + ('' if j == len(issues) - 1 else issues[j]['date'] + '/')
        side = []
        if H: side.append(f'''<span class="np-k">{H['year']} 年的今天</span>
        <img class="np-e" src="{H['image']}" alt="{e(H['alt'])}" width="900" height="900">
        <p>{e(H['text'])}</p>
        <p class="np-c">{e(H['credit'])}</p>''')
        side.append(f'''<div class="np-y"><span class="np-k">航行黄历</span>
          <p><b>宜</b><span>{e(i['good'])}</span></p>
          <p><b class="np-j">忌</b><span>{e(i['bad'])}</span></p>''' + (f'\n          <p class="np-n"><strong>{nx[1]} 天</strong>后到{nx[0]}</p>' if nx else '') + '\n        </div>')
        tales = '\n'.join(f'''        <article>
          <div class="np-ph"><img src="/img/radio/{t['song']}.webp" alt="" width="900" height="900" loading="lazy"{' class="np-ring"' if RING(t['song']) else ''}></div>
          <span class="np-k">{e(song[t['song']]['title'])} · {e(t['kind'])}</span>
          <h3>{phrases(t['title'])}</h3>
{paras(t['body'])}
        </article>''' for t in three)
        nav = ''.join(f'<a href="{url(j)}">{t}</a>' for j, t in ((k - 1, '上一期'), (k + 1, '下一期')) if 0 <= j < len(issues))
        page(url(k)[1:], '深空日报', f'第 {n} 期：{plain(i["title"])}', f'''    <section class="np">
      <div class="np-m">
        <p>第 {n} 期<br>{y} 年 {m} 月 {d} 日 星期{w}</p>
        <h1>深空日报</h1>
        <p>发自 {a:.2f} AU 外<br>信号走了 {int(lag // 60)} 小时 {int(lag % 60)} 分</p>
      </div>
      <div class="np-g">
        <div>
          <div class="np-ph"><img src="/img/radio/{i['song']}.webp" alt="{e(s['title'])} 的星球" width="900" height="900"{' class="np-ring"' if RING(i['song']) else ''}><a class="np-listen" href="/radio/#{i['song']}"><svg width="14" height="15" viewBox="0 0 20 22" aria-hidden="true"><path d="M2 1.6v18.8a1 1 0 0 0 1.5.86l15.6-9.4a1 1 0 0 0 0-1.72L3.5.74A1 1 0 0 0 2 1.6z" fill="currentColor"/></svg>听今天这首</a></div>
          <h2>{phrases(i['title'])}</h2>
{paras(i['body'])}
        </div>
        <div>{(chr(10) + '        ').join(side)}</div>
      </div>
      <div class="np-s"><h4>星球见闻</h4><span>纯属虚构</span></div>
      <div class="np-3">
{tales}
      </div>{f'{chr(10)}      <p class="np-more">{nav}</p>' if nav else ''}
    </section>''', 'np-board')
RECIPE = {c['id']: c for c in json.loads(read('scripts/radio/planets.json'))}; RING = lambda i: 'ring' in RECIPE.get(i, {})
if __name__ == '__main__':
    assert not [t['song'] for t in D['tales'] + D['issues'] if t['song'] not in song], '见闻或日报里写了歌单里没有的歌'; radio(); daily()
