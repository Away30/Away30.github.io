"""生成“星球电台”和“深空日报”两页：python3 scripts/radio/build.py

加歌、加稿子以后跑一遍就行。平时不用跑：日报由网页按当天日期自己排（js/daily.js），这里只把资料放进页面，再排一份当天的静态版给没有脚本的人看。
  songs.json    每首歌一条：id、date、title、artist、lyrics（[[英文, 中文], …]，只有中文就写 [[中文]]）、note（感想）；preview（苹果 30 秒试听）、apple、netease 没有就不写。
  daily.json    first：创刊日。issues：指定某一天怎么排，{日期: {song, title, body, history, good, bad}}，平时不用写。
                stories：agy 给某首歌写的头版稿，{歌的 id: [{from, title, body}]}；没有稿子的歌，头版就用歌词和博主的感想。
                tales：星球见闻 [{song, from, title, body}]，一颗星球一篇小报道，轮到那首歌上头版时登；almanac：黄历 [{from, good, bad}]。from 是从哪天起可以用，写加进来的那天。
  history.json  历史上的今天，{月-日: {year, text}}，一年一轮；有照片再写 image、alt、credit。
  标题里的 | 是允许换行的地方，不会显示出来。
页面外壳取自 voyage/index.html。需要 node。
"""
import os, re, json, html, subprocess
from datetime import date, datetime, timedelta, timezone
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../..'); read = lambda p: open(os.path.join(ROOT, p), encoding='utf8').read(); e = lambda s: html.escape(s, quote=True)
SONGS, D = json.loads(read('scripts/radio/songs.json')), json.loads(read('scripts/radio/daily.json')); HISTORY = json.loads(read('scripts/radio/history.json')); SHELL = read('voyage/index.html')
BORN, DAY = date(2022, 1, 19), 86400 * 17 / 149597870.7; TODAY = max(D['first'], datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d'))
on = lambda s: date(*map(int, s.split('-'))); days = lambda s: (on(s) - BORN).days; au = lambda s: (days(s) + .5) * DAY  # 按当天中午算
dot = lambda s: s.replace('-', '.'); plain = lambda s: s.replace('|', '')
paras = lambda b: '\n'.join('<p>' + re.sub(r'^(\d\d:\d\d)', r'<b class="np-t">\1</b>', e(p)) + '</p>' for p in b); song = {s['id']: s for s in SONGS}

def page(path, title, desc, board, cls):
    h = SHELL
    for a, b in ((r'<title>.*?</title>', f'<title>{title} - Away的博客</title>'), (r'(?<=og:title" content=")[^"]*', title), (r'(?<=og:url" content=")[^"]*', f'https://away30.github.io/{path}index.html'), (r'(?<=<meta name="description" content=")[^"]*', e(desc)), (r'(?<=og:description" content=")[^"]*', e(desc)),
                 (r'<link rel="stylesheet" href="/css/pages.css">', '<link rel="stylesheet" href="/css/pages.css">\n<link rel="stylesheet" href="/css/radio.css">\n<script>document.documentElement.classList.add("ra-wait")</script>'), (r'<header style="[^"]*"', '<header style="height: 0;"'), (r'<div class="page-header hc-head fade-in-up">', '<div class="page-header sr-only">'), (r'id="subtitle" title="航程"', f'id="subtitle" title="{title}"'),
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
    days_ = e(json.dumps({k: v['song'] for k, v in D['issues'].items()}))
    page('radio/', '星球电台', '一首歌一颗星球', f'    <section class="ra" data-first="{D['first']}" data-days="{days_}">\n      <ol class="ra-list">\n' + '\n'.join(out) + '\n      </ol>\n    </section>', 'ra-board')

def daily():
    keep = ('id', 'title', 'artist', 'date', 'lyrics', 'note'); songs = [{**{k: s[k] for k in keep}, 'ring': int(RING(s['id'])), 'play': int(bool(s.get('preview'))), 'stories': D['stories'].get(s['id'], [])} for s in sorted(SONGS, key=lambda s: s['date'])]
    data = {'first': D['first'], 'songs': songs, 'issues': D['issues'], 'tales': D['tales'], 'almanac': D['almanac'], 'history': HISTORY}; text = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    paper = subprocess.run(['node', '--input-type=module', '-e', "import fs from 'node:fs'; (0, eval)(fs.readFileSync('js/daily.js', 'utf8')); process.stdout.write(globalThis.AwayDaily.html(JSON.parse(fs.readFileSync(0, 'utf8')), process.argv[1]));", TODAY], input=text, cwd=ROOT, capture_output=True, text=True, check=True).stdout
    page('daily/', '深空日报', '每天一首歌、一颗星球，和一点星球见闻', f'    <section class="np" data-day="{TODAY}">\n{paper}\n    </section>\n    <script type="application/json" class="np-data">{text}</script>', 'np-board')
RECIPE = {c['id']: c for c in json.loads(read('scripts/radio/planets.json'))}; RING = lambda i: 'ring' in RECIPE.get(i, {})
if __name__ == '__main__':
    ids = [t['song'] for t in D['tales'] + list(D['issues'].values())] + list(D['stories']); assert not [i for i in ids if i not in song], '日报里写了歌单里没有的歌'; assert not [k for k in HISTORY if not re.fullmatch(r'\d\d-\d\d', k)]; radio(); daily()
