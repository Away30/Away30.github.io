// 只把站内实际用到的字从霞鹜文楷里抽出来，生成 public/fonts/。构建前自动运行。
import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import subset from 'subset-font';

const SRC = 'node_modules/lxgw-wenkai-webfont';
const OUT = 'public/fonts';

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.(md|astro|ts|json)$/.test(e.name)) yield p;
  }
}

const used = new Set();
for await (const f of walk('src')) for (const c of await readFile(f, 'utf8')) if (c.codePointAt(0) > 0x7f && /\S/.test(c)) used.add(c.codePointAt(0));

const css = await readFile(`${SRC}/lxgwwenkai-regular.css`, 'utf8');
const inRange = (ranges, cp) => ranges.some(([a, b]) => cp >= a && cp <= b);
const jobs = [...css.matchAll(/url\('\.\/([^']+)'\)[^}]*?unicode-range:\s*([^}]+)\}/g)].map(([, file, range]) => ({
  file,
  ranges: range.replace(/;/g, '').split(',').map((r) => {
    const [a, b] = r.trim().replace(/^U\+/i, '').split('-').map((x) => parseInt(x, 16));
    return [a, b ?? a];
  }),
}));

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
let bytes = 0;
const rules = await Promise.all(jobs.map(async ({ file, ranges }) => {
  const cps = [...used].filter((c) => inRange(ranges, c)).sort((a, b) => a - b);
  if (!cps.length) return '';
  const buf = await subset(await readFile(`${SRC}/${file}`), String.fromCodePoint(...cps), { targetFormat: 'woff2' });
  const name = path.basename(file);
  await writeFile(`${OUT}/${name}`, buf);
  bytes += buf.length;
  return `@font-face{font-family:'WenKai Sub';src:url('./${name}') format('woff2');font-display:swap;unicode-range:${cps.map((c) => 'U+' + c.toString(16)).join(',')}}`;
}));
await writeFile(`${OUT}/wenkai.css`, rules.filter(Boolean).join('\n'));
console.log(`文楷子集：${used.size} 个字符，${rules.filter(Boolean).length} 个文件，${(bytes / 1024).toFixed(0)} KB`);
