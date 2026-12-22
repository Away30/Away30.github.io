import { createSpace, type Key } from './space/engine';
import { STATIONS, dayAt, xOf, passed, nextStation } from '../lib/stations';
import { LAUNCH, dateAt, dayOf, flownAU } from '../lib/voyage';

const root = document.documentElement;
const $ = <T extends HTMLElement>(sel: string, from: ParentNode = document) => from.querySelector<T>(sel);
const canvas = $<HTMLCanvasElement>('#space')!, veil = $('#veil')!, hud = $('#hud')!;
const space = createSpace(canvas);
root.classList.add(space ? 'live' : 'flat');

let view = $('#view')!;
const keyOf = (v: HTMLElement): Key => v.dataset.scene === 'orbit' ? { scene: 'orbit', id: v.dataset.id } : { scene: v.dataset.scene as Key['scene'] };
const today = () => dayOf(Date.now());
const auOf = (v: HTMLElement) => (v.dataset.scene === 'home' ? 1 + flownAU(today()) : Number(v.dataset.au));

// ---- 每个页面装好之后要做的事 ----
let frame: (() => void)[] = [];
function log(day: number) {
  const set = (k: string, s: string) => view.querySelectorAll(`[data-log=${k}]`).forEach((e) => { e.textContent = s; });
  const next = nextStation(day);
  set('day', String(Math.floor(day)));
  set('au', flownAU(day).toFixed(day < 100 ? 2 : 1));
  set('n', String(passed(day).length));
  set('next', next ? `下一站${next.name}` : '全部经过了');
}

function mount() {
  frame = [];
  const now = today();
  log(now);
  view.querySelectorAll<HTMLElement>('.route').forEach((r) => r.style.setProperty('--now', String(xOf(now))));
  const accent = getComputedStyle(view).getPropertyValue('--accent');
  document.body.style.setProperty('--accent', accent);
  drive();
  towers();
  photos();
  scroll();
}

// 首页：拖着地球看别的日子
function drive() {
  const input = $<HTMLInputElement>('#day', view);
  if (!input) return;
  const route = input.closest<HTMLElement>('.route')!, memo = $('.memo', view)!, promise = $<HTMLTemplateElement>('#promise', view)!.innerHTML;
  const posts: { t: string; d: string; h: string }[] = JSON.parse($('#when', view)!.textContent!);
  const written = posts.map((p) => ({ ...p, day: dayOf(new Date(p.d.replace(' ', 'T')).getTime()) }));
  const first = written.reduce((a, b) => (a.day < b.day ? a : b)).day;
  const start = xOf(today());
  input.value = String(start);
  const link = (p: { t: string; h: string }) => Object.assign(document.createElement('a'), { href: p.h, textContent: `《${p.t}》` });
  input.addEventListener('input', () => {
    // 靠近今天、写文章的日子和飞越行星的日子时，吸附过去
    let x = Number(input.value);
    const close = (d: number) => Math.abs(xOf(d) - x) < 0.009;
    const live = close(dayAt(start));
    const post = live ? undefined : written.filter((p) => close(p.day)).sort((a, b) => Math.abs(xOf(a.day) - x) - Math.abs(xOf(b.day) - x))[0];
    const near = live || post ? undefined : STATIONS.find((s) => s.id !== 'moon' && close(s.day));
    x = live ? start : post ? xOf(post.day) : near ? xOf(near.day) : x;
    const day = post?.day ?? near?.day ?? dayAt(x);
    route.style.setProperty('--now', String(x));
    space?.setDay(day);
    log(day);
    const quote = [3, 10].some((y) => Math.abs(new Date(2022 + y, 0, 21).getTime() - (LAUNCH + day * 864e5)) < 22 * 864e5) && day > first;
    memo.hidden = live;
    if (quote) memo.innerHTML = promise;
    else {
      memo.textContent = near ? `${dateAt(near.day)}，飞越${near.name}` : dateAt(day);
      if (post) memo.append('，写下', link(post));
    }
    input.setAttribute('aria-valuetext', `${dateAt(day)}，启航第 ${Math.floor(day)} 天`);
  });
}

// 木星：标签钉在发动机的喷口上，点开时镜头推近
function towers() {
  const list = [...view.querySelectorAll<HTMLDetailsElement>('.tower')];
  if (!list.length) return;
  const title = view.querySelector('h1')!;
  const place = () => {
    const scene = space!.scene('jupiter');
    for (const t of list) {
      const b = scene.beams![Number(t.dataset.tower)], [x, y] = space!.project(b[0], b[1], b[3]);
      const w = t.offsetWidth, head = t.firstElementChild!.clientHeight, H = innerHeight;
      const tx = Math.min(innerWidth - w - 16, Math.max(16, x - w / 2));
      t.style.setProperty('--tx', `${tx.toFixed(1)}px`);
      let ty = y - head - H * 0.055;
      if (t.open && innerHeight > innerWidth) ty = Math.min(ty, title.offsetTop - t.offsetHeight - 12); // 竖屏展开时不压住标题
      t.style.setProperty('--ty', `${(Math.max(70, ty) + scrollY * 0.36).toFixed(1)}px`);
    }
  };
  if (space) frame.push(place);
  const sync = () => { const o = list.find((t) => t.open); space?.focus(o ? Number(o.dataset.tower) : -1); };
  list.forEach((t) => t.addEventListener('toggle', sync));
  open(location.hash);
}
function open(hash: string) {
  const t = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
  if (t instanceof HTMLDetailsElement) t.open = true;
}

// 博物馆：点照片放大
function photos() {
  const box = $<HTMLDialogElement>('#light', view);
  if (!box) return;
  const all = [...view.querySelectorAll<HTMLAnchorElement>('.photos a')], img = $<HTMLImageElement>('img', box)!, cap = $('p', box)!;
  let i = 0;
  const show = (n: number) => {
    i = (n + all.length) % all.length;
    const thumb = $<HTMLImageElement>('img', all[i])!;
    img.src = all[i].href;
    img.alt = thumb.alt;
    img.width = Number(all[i].dataset.w); img.height = Number(all[i].dataset.h);
    cap.textContent = `${all[i].closest('.film')!.querySelector('h2')!.textContent}　${i + 1} / ${all.length}`;
  };
  all.forEach((a, n) => a.addEventListener('click', (e) => { e.preventDefault(); show(n); box.showModal(); }));
  $('.prev', box)!.addEventListener('click', () => show(i - 1));
  $('.next', box)!.addEventListener('click', () => show(i + 1));
  box.addEventListener('click', (e) => { if (e.target === box || (e.target as HTMLElement).className === 'shut') box.close(); });
  box.addEventListener('close', () => all[i].focus({ preventScroll: true }));
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(i - 1); if (e.key === 'ArrowRight') show(i + 1); });
}

function scroll() { veil.style.opacity = String(Math.min(0.965, Math.max(0, (scrollY / innerHeight - 0.12) * 1.25))); }
addEventListener('scroll', scroll, { passive: true });

// ---- 飞行 ----
type Page = { doc: Document; view: HTMLElement; url: string };
const cache = new Map<string, Promise<Page | null>>();
const bare = (u: string) => u.split('#')[0];
function get(url: string) {
  const u = bare(url);
  if (!cache.has(u)) cache.set(u, fetch(u).then(async (r) => {
    if (!r.ok) return null;
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html'), v = doc.getElementById('view');
    return v ? { doc, view: v, url: u } : null;
  }).catch(() => null));
  return cache.get(u)!;
}
const local = (a: HTMLAnchorElement) => new URL(a.href).host === location.host && !a.target && !a.hasAttribute('download') && !/\.(webp|jpe?g|png)$/i.test(a.pathname);

function swap(page: Page, url: string, push: boolean) {
  if (push) try { history.pushState({}, '', url); } catch { /* 预览框里不能改地址 */ }
  document.title = page.doc.title;
  for (const s of ['meta[name=description]', 'link[rel=canonical]']) {
    const a = document.head.querySelector(s), b = page.doc.head.querySelector(s);
    if (a && b) a.replaceWith(document.importNode(b, true));
  }
  const have = new Set([...document.querySelectorAll('link[rel=stylesheet], style')].map((e) => (e as HTMLLinkElement).href || e.textContent));
  page.doc.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet], style').forEach((e) => {
    const n = document.importNode(e, true) as HTMLLinkElement;
    if (e instanceof HTMLLinkElement || e.tagName === 'LINK') n.href = new URL(e.getAttribute('href')!, page.url).href;
    if (!have.has(n.href || n.textContent)) document.head.append(n);
  });
  const next = document.importNode(page.view, true);
  view.replaceWith(next);
  view = next;
  view.classList.add('in');
  scrollTo({ top: 0, behavior: 'instant' });
  mount();
}

let busy = false;
async function go(url: string, push = true) {
  if (busy) return;
  busy = true;
  const from = view, a0 = auOf(from);
  let page: Page | null | undefined, styled = false;
  const fetched = get(url).then((p) => { page = p; if (p && space) space.preload(keyOf(p.view)).then(() => { styled = true; }); });
  view.classList.remove('in', 'settled');
  view.classList.add('out');
  await Promise.all([new Promise((r) => setTimeout(r, 280)), Promise.race([fetched, new Promise((r) => setTimeout(r, 900))])]);
  if (page === null) { location.assign(url); return; }
  scrollTo({ top: 0, behavior: 'instant' });
  scroll();
  if (!space) { await fetched; if (!page) { location.assign(url); return; } swap(page!, url, push); busy = false; return; }

  const label = $('.to', hud)!, left = $('.left', hud)!;
  let named = false;
  const near = page && keyOf(page.view).scene !== 'home' && keyOf(from).scene !== 'home' && page.view.dataset.id === from.dataset.id;
  hud.hidden = !!near;
  label.textContent = left.textContent = '';
  const quick = () => space.skip();
  addEventListener('pointerdown', quick);
  addEventListener('keydown', quick);
  await space.fly({
    key: () => page ? keyOf(page.view) : undefined,
    ready: () => { if (page === null) location.assign(url); return !!page && styled; },
    tick(k) {
      if (!page) return;
      if (!named) { named = true; label.textContent = page.view.dataset.scene === 'home' ? '返回地球' : `飞往${page.view.dataset.name}`; }
      const d = Math.abs(auOf(page.view) - a0) * (1 - (k * k * (3 - 2 * k)));
      left.textContent = `还有 ${d.toFixed(d < 10 ? 2 : 1)} 天文单位`;
      hud.classList.toggle('gone', k > 0.86);
    },
    arrive() { swap(page!, url, push); },
  });
  removeEventListener('pointerdown', quick);
  removeEventListener('keydown', quick);
  hud.hidden = true;
  hud.classList.remove('gone');
  view.classList.add('settled');
  busy = false;
  const h1 = $('h1', view);
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
  const t = new URL(url, location.href).hash;
  if (t) document.getElementById(decodeURIComponent(t.slice(1)))?.scrollIntoView();
}

document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.('a');
  if (!a || !a.href || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !local(a)) return;
  if (bare(a.href) === bare(location.href) || bare(a.href) === current) { if (a.hash) { open(a.hash); return; } e.preventDefault(); scrollTo({ top: 0 }); return; }
  e.preventDefault();
  current = bare(a.href);
  go(a.href);
});
let current = bare(location.href);
for (const type of ['pointerover', 'focusin'] as const) document.addEventListener(type, (e) => {
  const a = (e.target as Element).closest?.('a');
  if (a?.href && local(a) && bare(a.href) !== current) get(a.href);
});
addEventListener('popstate', () => {
  if (bare(location.href) === current) return;
  if (busy) { location.reload(); return; }
  current = bare(location.href);
  go(location.href, false);
});
history.scrollRestoration = 'manual';

// ---- 开场 ----
setInterval(() => {
  const s = Math.floor((Date.now() - LAUNCH) / 1000), two = (n: number) => String(n).padStart(2, '0'), out = $('.alive span', view);
  if (out) out.textContent = `${Math.floor(s / 86400)} 天 ${two(Math.floor(s / 3600) % 24)} 小时 ${two(Math.floor(s / 60) % 60)} 分 ${two(s % 60)} 秒`;
}, 1000);
if (space) { space.onframe = () => frame.forEach((f) => f()); space.show(keyOf(view)); }
view.classList.add('settled');
mount();
if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
