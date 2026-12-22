// 逐字比对：旧站 HTML 里的文字 与 新构建的 dist/ 是否完全一致（只忽略空白）。
import { readFile } from 'node:fs/promises';

const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const text = (html) => decode(html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, '');
const all = (html, re) => [...html.matchAll(re)].map((m) => m[1]);
const attrs = (html, re) => all(html, re).map(decode);

let failed = 0;
function same(name, was, now) {
  if (was === now) return console.log(`  一致  ${name}（${[...was].length} 字）`);
  failed++;
  let i = 0;
  while (was[i] === now[i]) i++;
  console.log(`  不同  ${name}，第 ${i} 字起\n    旧：${was.slice(i - 8 < 0 ? 0 : i - 8, i + 30)}\n    新：${now.slice(i - 8 < 0 ? 0 : i - 8, i + 30)}`);
}

console.log('首页');
{
  const was = all(await readFile('index.html', 'utf8'), /<article class="col-12([\s\S]*?)<\/article>/g).map((a) => '<i ' + a);
  const now = all(await readFile('dist/index.html', 'utf8'), /<article[^>]*>([\s\S]*?)<\/article>/g);
  same('文章数', String(was.length), String(now.length));
  was.forEach((w, i) => {
    const n = now[i];
    const pick = (h, title, excerpt, date) => [text(h.match(title)[1]), text(h.match(excerpt)[1]), h.match(date)[1],
      all(h, /\/categories\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g).map(text), all(h, /\/tags\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g).map(text)].flat(2).join('|');
    same(`第 ${i + 1} 篇：标题、摘要、日期、分类、标签`,
      pick(w, /<h1[^>]*>([\s\S]*?)<\/h1>/, /<p class="index-excerpt">([\s\S]*?)<\/p>/, /datetime="([^"]+)"/),
      pick(n, /<h2[^>]*>([\s\S]*?)<\/h2>/, /<p class="excerpt"[^>]*>([\s\S]*?)<\/p>/, /datetime="([^"]+)"/));
  });
}

console.log('歌词集');
{
  const path = '2022/03/21/歌词集（持续更新）/index.html';
  const was = await readFile(path, 'utf8'), now = await readFile(`dist/${path}`, 'utf8');
  const body = was.match(/<div class="markdown-body">([\s\S]*?)<\/div>\s*<hr>/)[1];
  const intro = body.indexOf('<h2');
  const tracks = now.match(/<div class="tracks"[^>]*>([\s\S]*?)<div class="end"/)[1];
  same('正文（年份、歌名、歌词、译文、感想）', text(body.slice(intro)), text(tracks));
  same('标题', text(was.match(/<h1 style="display: none">([\s\S]*?)<\/h1>/)?.[1] ?? was.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1]), text(now.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1]));
  same('开头语', text(body.slice(0, intro).match(/<p>([\s\S]*?)<\/p>/)[1]), text(now.match(/<p class="intro"[^>]*>([\s\S]*?)<\/p>/)[1]));
  same('更新时间', text(was.match(/<p class="note note-info">([\s\S]*?)<\/p>/)[1]), text(now.match(/<span[^>]*>(本文最后更新于[\s\S]*?)<\/span>/)[1]));
  same('版权说明', text(was.match(/<p class="note note-warning">([\s\S]*?)<\/p>/)?.[1] ?? ''), text(now.match(/<div class="end"[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/)[1]));
  const ids = attrs(body, /<h[23] id="([^"]+)"/g), has = new Set(attrs(now, / id="([^"]+)"/g));
  same('旧锚点仍可用', ids.join(), ids.filter((i) => has.has(i)).join());
}

console.log('电影票根博物馆');
{
  const path = '2023/01/23/电影票根博物馆/index.html';
  const was = await readFile(path, 'utf8'), now = await readFile(`dist/${path}`, 'utf8');
  const body = was.match(/<div class="markdown-body">([\s\S]*?)<\/div>\s*<hr>/)[1];
  const films = now.match(/<div class="films"[^>]*>([\s\S]*?)<div class="end"/)[1];
  same('正文（片名、感想、观影日期）', text(body), text(films));
  const file = (s) => decodeURIComponent(s).split('/').at(-1);
  const old = all(body, /<img src="([^"]+)"/g).map(file).map((f) => f.replace(/\.\w+$/, ''));
  const cur = all(films, /<img src="([^"]+)"/g).map(file).map((f) => f.replace(/\.[^.]+\.webp$/, ''));
  same('照片数量和顺序', old.join('|'), cur.join('|'));
  same('标题', text(was.match(/<h1 style="display: none">([\s\S]*?)<\/h1>/)[1]), text(now.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1]));
  same('更新时间', text(was.match(/<p class="note note-info">([\s\S]*?)<\/p>/)[1]), text(now.match(/<span[^>]*>(本文最后更新于[\s\S]*?)<\/span>/)[1]));
  same('版权说明', text(was.match(/<p class="note note-warning">([\s\S]*?)<\/p>/)[1]), text(now.match(/<div class="end"[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/)[1]));
  const ids = attrs(body, /<h2 id="([^"]+)"/g), has = new Set(attrs(now, / id="([^"]+)"/g));
  same('旧锚点仍可用', ids.join(), ids.filter((i) => has.has(i)).join());
}

console.log('分类');
{
  const was = await readFile('categories/index.html', 'utf8'), now = await readFile('dist/categories/index.html', 'utf8');
  const old = [...was.matchAll(/<div class="category row">([\s\S]*?)<\/a>\s*<a[^>]*category-count[\s\S]*?<span>(\d+)<\/span>([\s\S]*?)<\/div>\s*<\/div>/g)]
    .map((m) => [text(m[1]), m[2], ...all(m[3], /<span class="category-post">([\s\S]*?)<\/span>/g).map(text)].join('|'));
  const cur = [...now.matchAll(/<details[^>]*>([\s\S]*?)<\/details>/g)]
    .map((m) => [text(m[1].match(/<h2[^>]*>([\s\S]*?)<\/h2>/)[1]), m[1].match(/<span[^>]*>(\d+) 篇/)[1], ...all(m[1], /<a [^>]*>([\s\S]*?)<time/g).map(text)].join('|'));
  same('分类、篇数、文章顺序', old.join(' / '), cur.join(' / '));
}

console.log(failed ? `\n${failed} 处不一致` : '\n全部一致');
process.exit(failed ? 1 : 0);
