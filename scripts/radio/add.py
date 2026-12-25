"""给电台加一首歌：多一颗星球，当天和第二天的日报头版就放它。

  python3 scripts/radio/add.py find 歌名 歌手        查苹果和网易云，列出候选（苹果的才有试听）
  python3 scripts/radio/add.py add 一首歌.json       加进去，生成星球和图片，重排两页，约一分钟
  python3 scripts/radio/add.py drop 编号             撤掉一首歌

一首歌.json（放在仓库外面）：
  {"id": "英文小写短名", "title": "歌名", "artist": "歌手", "lyrics": [["英文", "中文"]], "note": "感想",
   "itunes": 苹果曲目编号, "country": "us", "netease": 网易云编号, "date": "2026-12-25", "planet": {"kind": "gas", "pal": […], "atm": […], …}}
lyrics、note 是博主的原话，一个字都不改；没有译文就只写一项 [["原句"]]，没发歌词就写 []。itunes、netease 查不到就不写；date 不写就是北京时间今天。
planet 的写法照 planets.json 里同一种 kind 抄一份改颜色；seed 不写会自动给一个没用过的。
需要 numpy、pillow、node、playwright（全局装的也行）。
"""
import sys, os, re, json, shutil, subprocess, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '../..')); SONGS, SPEC = (os.path.join(HERE, f) for f in ('songs.json', 'planets.json')); IMG = os.path.join(ROOT, 'img/radio')
KINDS = {'rock': (), 'dune': (), 'gas': (), 'ocean': ('water',), 'ice': ('crack',), 'lava': ('crack',)}
load = lambda p: json.load(open(p, encoding='utf8')); today = lambda: datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d')
def get(url, **q): return json.loads(urllib.request.urlopen(urllib.request.Request(url + '?' + urllib.parse.urlencode(q), headers={'User-Agent': 'Mozilla/5.0'}), timeout=20).read())
def save(songs, spec): # 一条一行，和原来的写法一样
    for p, v in ((SONGS, songs), (SPEC, spec)): open(p, 'w', encoding='utf8').write('[\n' + ',\n'.join('  ' + json.dumps(c, ensure_ascii=False) for c in v) + '\n]\n')
def run(*a, **k): print('…', *(os.path.basename(x) for x in a[1:]), flush=True); subprocess.run(a, cwd=ROOT, check=True, **k)

def find(words):
    for c in ('hk', 'tw', 'us') if re.search('[\u4e00-\u9fff]', words) else ('us', 'hk', 'jp'): # 苹果中国区的接口搜不到歌；中文歌美国区常常只有翻弹
        r = get('https://itunes.apple.com/search', term=words, entity='song', country=c, limit=5)['results']
        for t in r: print(f"苹果 {c}  {t['trackId']}  {t['trackName']} - {t['artistName']}（{t.get('collectionName', '')}，{t.get('releaseDate', '')[:4]}）{'' if t.get('previewUrl') else ' 没有试听'}")
        if r: break
    for t in (get('https://music.163.com/api/search/get', s=words, type=1, limit=5).get('result') or {}).get('songs', []): print(f"网易云   {t['id']}  {t['name']} - {'/'.join(a['name'] for a in t['artists'])}（{t['album']['name']}）")

def check(n, songs, spec):
    """返回要写进 songs.json 和 planets.json 的两条；哪里不对就停下，什么都不写"""
    bad = []; no = lambda c, m: c and bad.append(m); P = dict(n.get('planet') or {}); hexes = lambda k: isinstance(P.get(k), list) and len(P[k]) > 1 and all(isinstance(s, list) and len(s) == 2 and 0 <= s[0] <= 1 and re.fullmatch('#[0-9a-fA-F]{6}', str(s[1])) for s in P[k])
    no(not re.fullmatch(r'[a-z][a-z0-9]{1,15}', n.get('id', '')), 'id 要用 2–16 位小写英文和数字'); no(n.get('id') in {s['id'] for s in songs}, f"编号 {n.get('id')} 已经有了，换一个")
    no(not n.get('title') or not n.get('artist'), '缺歌名或歌手'); no(not isinstance(n.get('lyrics'), list) or not all(isinstance(l, list) and len(l) in (1, 2) and all(isinstance(x, str) and x.strip() for x in l) for l in n['lyrics']), 'lyrics 要写成 [["原句", "译文"], …]'); no(not n.get('lyrics') and not (n.get('note') or '').strip(), '歌词和感想至少要有一样')
    d = n.get('date') or today(); no(not re.fullmatch(r'\d{4}-\d\d-\d\d', d), 'date 要写成 2026-12-25'); no(d < max(s['date'] for s in songs), f'date {d} 比最后一首歌还早，会改动已经出过的日报')
    no(P.get('kind') not in KINDS, 'planet.kind 只有 ' + '、'.join(KINDS)); no(not hexes('pal'), 'planet.pal 要写成 [[0, "#rrggbb"], …]，至少两档'); no(not (isinstance(P.get('atm'), list) and len(P['atm']) == 3), 'planet.atm 要写三个 0–1 的数')
    for k in KINDS.get(P.get('kind'), ()): no(not hexes(k), f'{P["kind"]} 星球还要写 planet.{k}')
    no('cloud' in P and 'ccov' not in P, '写了 cloud 还要写 ccov（云量，0.45 左右）'); no('ring' in P and not (P['ring'] or {}).get('pal'), 'ring 里要写 pal'); no(any(c['id'] == n.get('id') for c in spec), '这颗星球的配方已经有了')
    if bad: sys.exit('没有加：\n  ' + '\n  '.join(bad))
    s = {'id': n['id'], 'date': d, 'title': n['title'], 'artist': n['artist'], 'lyrics': n['lyrics'], 'note': n.get('note') or ''}
    if n.get('itunes'):
        r = get('https://itunes.apple.com/lookup', id=n['itunes'], country=n.get('country', 'us'))['results']; r or sys.exit(f"没有加：苹果 {n.get('country', 'us')} 区没有 {n['itunes']} 这首")
        print('苹果：', r[0]['trackName'], '-', r[0]['artistName']); s['apple'] = r[0]['trackViewUrl'].replace('&uo=4', '')
        if r[0].get('previewUrl'): s['preview'] = r[0]['previewUrl']
    if n.get('netease'): s['netease'] = int(n['netease'])
    P.setdefault('seed', max(c['seed'] for c in spec) + 13); return s, {'id': n['id'], **{k: P[k] for k in sorted(P, key=lambda k: (k not in ('kind', 'seed'), k != 'kind'))}}

def clean(i):
    for x in ('.webp', '-s.webp', '-c-s.webp', '-g-s.webp', '-h.webp', '-near.webp'):
        if os.path.exists(os.path.join(IMG, i + x)): os.remove(os.path.join(IMG, i + x))
    p = os.path.join(IMG, 'planets.json'); J = load(p); J.pop(i, None); open(p, 'w', encoding='utf8').write('{\n' + ',\n'.join(json.dumps(k) + ':' + json.dumps(v, separators=(',', ':')) for k, v in J.items()) + '\n}\n')

def add(path):
    songs, spec = load(SONGS), load(SPEC); s, c = check(load(path), songs, spec); env = dict(os.environ)
    if not env.get('NODE_PATH') and shutil.which('npm'): env['NODE_PATH'] = subprocess.run(['npm', 'root', '-g'], capture_output=True, text=True).stdout.strip()
    save(songs + [s], spec + [c])
    try: run(sys.executable, os.path.join(HERE, 'planet.py'), s['id']); run('node', os.path.join(HERE, 'poster.mjs'), s['id'], env=env); run(sys.executable, os.path.join(HERE, 'near.py'), s['id']); run(sys.executable, os.path.join(HERE, 'build.py'))
    except (subprocess.CalledProcessError, OSError) as x: save(songs, spec); clean(s['id']); sys.exit(f'中途出错，已经退回原样：{x}')
    print(f"加好了：{s['title']}，{s['date']}。先看 img/radio/{s['id']}.webp 和 {s['id']}-near.webp（近景），不满意就 drop 掉，改配方再加。")

def drop(i):
    songs, spec, D = load(SONGS), load(SPEC), load(os.path.join(HERE, 'daily.json')); i in {s['id'] for s in songs} or sys.exit(f'没有 {i} 这首'); i in {t['song'] for t in D['tales'] + list(D['issues'].values())} | set(D['stories']) and sys.exit(f'daily.json 里有 {i} 的稿子，先处理稿子')
    save([s for s in songs if s['id'] != i], [c for c in spec if c['id'] != i]); clean(i); run(sys.executable, os.path.join(HERE, 'build.py'))

if __name__ == '__main__':
    a = sys.argv[1:]; a and a[0] in ('find', 'add', 'drop') and len(a) > 1 or sys.exit(__doc__); {'find': lambda: find(' '.join(a[1:])), 'add': lambda: add(a[1]), 'drop': lambda: drop(a[1])}[a[0]]()
