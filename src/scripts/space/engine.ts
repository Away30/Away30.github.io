// 舷窗外的画面。一块全屏画布，从后往前画四层：天空、港口巨环、流浪的地球、星球地面。
// 页面之间切换时画布不销毁，飞船从一颗星飞到另一颗星。
import { SKY } from './sky.glsl';
import { GROUND, EARTH, RING } from './layers.glsl';
import scenes from '../../data/scenes.json';
import { STATIONS } from '../../lib/stations';
import { viewAt, dayOf } from '../../lib/voyage';

export type Key = { scene: 'home' | 'jupiter' | 'museum' | 'orbit'; id?: string };
type V2 = [number, number];
type Planet = { kind: number; radius: number; phase: number; x: number; y: number; alpha: number; spin: number };
type Ground = { name: 'jupiter' | 'museum'; off: number; zoom: number; focus: V2; blurY: number; blurZ: number; alpha: number; pow: number };
type Earth = { x: number; y: number; r: number; sweep: number; alpha: number };
type Ring = { yaw: number; pitch: number; roll: number; dist: number; x: number; y: number; alpha: number };
type Frame = { planet: Planet; warp: number; van: V2; ring?: Ring; earth?: Earth; grounds: Ground[] };
type Scene = { w: number; h: number; horizon: number; beams?: number[][]; screens?: number[][]; ship?: number[] };
export type Flight = { key: () => Key | undefined; ready: () => boolean; arrive: () => void; tick?: (k: number) => void };

const VERT = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const TEX = ['moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'moon'];
const VAN: V2 = [0.5, 0.43];
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const station = (id?: string) => STATIONS.find((s) => s.id === id);
const same = (a: Key, b: Key) => a.scene === b.scene && a.id === b.id;

export function createSpace(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const base = canvas.dataset.base ?? '/space/';
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // ---- 着色器 ----
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const program = (src: string) => {
    const prog = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, src]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    const at: Record<string, [WebGLUniformLocation, number]> = {};
    for (let i = 0; i < (gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) ?? 0); i++) {
      const u = gl.getActiveUniform(prog, i)!, name = u.name.replace('[0]', '');
      at[name] = [gl.getUniformLocation(prog, u.name)!, u.type];
    }
    return (values: Record<string, number | number[]>) => {
      gl.useProgram(prog);
      for (const name in values) {
        const u = at[name], v = values[name];
        if (!u) continue;
        if (typeof v === 'number') u[1] === gl.FLOAT ? gl.uniform1f(u[0], v) : gl.uniform1i(u[0], v);
        else if (u[1] === gl.FLOAT_MAT3) gl.uniformMatrix3fv(u[0], false, v);
        else if (u[1] === gl.FLOAT_VEC2) gl.uniform2fv(u[0], v);
        else if (u[1] === gl.FLOAT_VEC3) gl.uniform3fv(u[0], v);
        else gl.uniform4fv(u[0], v);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };
  const sky = program(SKY), ground = program(GROUND), earth = program(EARTH), ring = program(RING);

  // ---- 贴图 ----
  const tex: Record<string, WebGLTexture | undefined> = {}, wait: Record<string, Promise<void>> = {};
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const load = (name: string) => (wait[name] ??= new Promise<void>((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try { await img.decode(); } catch { /* 已经加载完，直接用 */ }
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const wrap = TEX.includes(name) || name.startsWith('ring');
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso && wrap) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      tex[name] = t;
      kick();
      done();
    };
    let retry = true;
    img.onerror = () => { // 直接读不到就换 fetch 再试一次；还是不行，少一张图也照常飞
      if (!retry) return done();
      retry = false;
      fetch(`${base}${name}.webp`).then((r) => r.blob()).then((b) => { img.src = URL.createObjectURL(b); }).catch(() => done());
    };
    img.src = `${base}${name}.webp`;
  }));
  const bind = (unit: number, name: string) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex[name] ?? null);
    gl.activeTexture(gl.TEXTURE0);
    return unit;
  };

  // ---- 尺寸 ----
  let W = 1, H = 1, quality = 1;
  const tall = () => W / H < 0.95;
  const file = (name: string) => `${name}-${tall() ? 'p' : 'l'}`;
  const resize = () => {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const cap = Math.min(1, Math.sqrt(2.6e6 / (W * H * dpr * dpr)));
    canvas.width = Math.round(W * dpr * cap * quality);
    canvas.height = Math.round(H * dpr * cap * quality);
  };
  const needs = (k: Key) => k.scene === 'home' ? ['earth', 'earth-fire', 'ring', 'ring-win', TEX[homePlanet().kind]]
    : k.scene === 'orbit' ? [k.id!] : [file(k.scene), `${file(k.scene)}-d`, 'jupiter'];
  const preload = (k: Key) => Promise.all(needs(k).map(load));

  // ---- 各处的静止构图 ----
  let day = dayOf(Date.now());
  function homePlanet(): Planet {
    const v = viewAt(day), kind = v.body.id || 7;
    return { kind, radius: v.radius * (tall() ? 0.16 : 0.30), phase: v.phase, alpha: v.alpha, spin: station(TEX[kind])!.spin,
      x: tall() ? 0.86 : 0.27, y: tall() ? 0.085 : 0.235 };
  }
  const planetOf = (k: Key): Planet => {
    if (k.scene === 'home') return homePlanet();
    if (k.scene === 'jupiter') return { kind: 2, radius: 0.60, phase: 1.02, x: tall() ? 0.40 : 0.335, y: tall() ? 0.30 : 0.36, alpha: 1, spin: 0.44 };
    if (k.scene === 'museum') return { kind: 2, radius: tall() ? 0.20 : 0.235, phase: 1.0, x: tall() ? 0.20 : 0.20, y: tall() ? 0.17 : 0.33, alpha: 1, spin: 0.44 };
    const s = station(k.id)!;
    return { kind: s.kind, radius: s.kind === 3 ? (tall() ? 0.24 : 0.25) : tall() ? 0.40 : 0.37, phase: 0.95, x: tall() ? 0.56 : 0.66, y: tall() ? 0.30 : 0.42, alpha: 1, spin: s.spin };
  };
  const ringAt = (): Ring => tall()
    ? { yaw: -0.62, pitch: 0.16, roll: 0.34, dist: 3.0, x: 0.58, y: 0.345, alpha: 1 }
    : { yaw: -0.66, pitch: 0.16, roll: 0.34, dist: 2.75, x: 0.735, y: 0.42, alpha: 1 };
  const earthAt = (): Earth => tall()
    ? { x: 0.45, y: 0.35, r: 0.19 * W, sweep: 1, alpha: 1 }
    : { x: 0.635, y: 0.43, r: 0.165 * Math.min(H, W * 0.62), sweep: 1, alpha: 1 };
  const groundOf = (k: Key): Ground | null => k.scene === 'jupiter' || k.scene === 'museum'
    ? { name: k.scene, off: 0, zoom: 1, focus: [0.5, 0.6], blurY: 0, blurZ: 0, alpha: 1, pow: 1 } : null;

  // ---- 状态 ----
  let key: Key = { scene: 'home' };
  let since = 0;                         // 到达之后过了多久（秒）
  let focusOn = -1, focusK = 0, focusAt: V2 = [0.5, 0.6];
  let flight: (Flight & { stage: 0 | 1 | 2; t: number; hold: number; pass: Planet[]; hop: boolean; swapped: boolean; fast: boolean; done: () => void }) | null = null;
  let clock = 0, warpT = 0;
  let look: V2 = [0, 0], aim: V2 = [0, 0];

  const here = () => (flight?.swapped ? flight.key()! : key); // 页面换好之后，就算还在降落也按新地方算

  const idle = (): Frame => {
    const scroll = scrollY / H, f: Frame = { planet: planetOf(key), warp: 0, van: VAN, grounds: [] };
    const intro = still.matches ? 1 : 1 - (1 - clamp(since / 2.2)) ** 3;
    f.planet.y -= scroll * 0.22;
    if (key.scene === 'home') {
      f.earth = { ...earthAt(), sweep: still.matches ? 1 : clamp((since - 0.3) / 2.6), alpha: smooth(0, 0.8, since) };
      f.ring = { ...ringAt(), alpha: smooth(0, 1, since) };
      f.ring.dist += (1 - intro) * 0.9 + scroll * 0.3;
      f.ring.yaw += 0.02 * Math.sin(clock * 0.16);
      f.earth.y -= scroll * 0.4;
      f.ring.y -= scroll * 0.42;
      if (still.matches) f.earth.alpha = f.ring.alpha = 1;
    }
    const g = groundOf(key);
    if (g) {
      g.alpha = still.matches ? 1 : smooth(0, 0.7, since);
      g.pow = still.matches ? 1 : smooth(0.2, 1.7, since) * (1 + 0.5 * Math.exp(-(((since - 1.5) / 0.25) ** 2)));
      g.off = -scroll * 0.36 * H;
      g.zoom = 1 + 0.26 * focusK;
      g.focus = focusAt;
      f.grounds.push(g);
    }
    return f;
  };

  // 站在木星的城市和博物馆之间走动，不用跃迁
  const hop = (fl: NonNullable<typeof flight>): Frame => {
    const to = fl.key()!, into = to.scene === 'museum', a = groundOf(key)!, b = groundOf(to)!;
    const k = fl.stage === 0 ? fl.t * 0.5 : 0.5 + fl.t * 0.5;
    const e = smooth(0, 1, k), P = planetOf(key), Q = planetOf(to);
    const f: Frame = { warp: 0, van: VAN, grounds: [a, b],
      planet: { ...Q, radius: mix(P.radius, Q.radius, e), x: mix(P.x, Q.x, e), y: mix(P.y, Q.y, e) } };
    const u = clamp(k / 0.55), v = clamp((k - 0.42) / 0.58);
    a.alpha = 1 - smooth(0.62, 1, u);
    b.alpha = smooth(0, 0.4, v);
    b.pow = smooth(0.2, 1, v);
    if (into) {
      const at = tall() ? [0.207, 0.56] : [0.413, 0.64];
      a.focus = [at[0], at[1]]; a.zoom = 1 + 0.26 * focusK * (1 - u) + 2.2 * u ** 2.6; a.blurZ = 0.16 * u ** 3;
      b.off = 0.30 * H * (1 - v) ** 3; b.blurY = 0.05 * (1 - v) ** 2;
    } else {
      a.off = 0.55 * H * u ** 2.6; a.blurY = 0.10 * u ** 2;
      b.off = 0.30 * H * (1 - v) ** 3; b.blurY = 0.05 * (1 - v) ** 2;
    }
    return f;
  };

  const flying = (fl: NonNullable<typeof flight>): Frame => {
    if (fl.hop) return hop(fl);
    const k = fl.t;
    if (fl.stage === 0) { // 点火升空，穿过巨环
      const f: Frame = { planet: planetOf(key), warp: smooth(0.66, 1, k), van: VAN, grounds: [] };
      const p = k ** 2.4, turn = smooth(0, 0.62, k);
      const run = k ** 2.1;
      f.ring = { yaw: 0, pitch: 0, roll: k * 0.5, dist: mix(10, -1.6, run), x: VAN[0], y: VAN[1], alpha: smooth(0.12, 0.4, k) };
      if (key.scene === 'home') {
        const r = ringAt(), e = earthAt();
        f.ring = { yaw: r.yaw * (1 - turn), pitch: r.pitch * (1 - turn), roll: r.roll + k * 0.3, dist: mix(r.dist, -1.6, k ** 2.8), x: mix(r.x, VAN[0], turn), y: mix(r.y, VAN[1], turn), alpha: 1 };
        f.earth = { ...e, x: e.x - 1.35 * k ** 3.2, y: e.y + 0.30 * k ** 3.2, r: e.r * (1 + 1.7 * k ** 3.2) };
        f.planet.alpha *= 1 - smooth(0.3, 0.8, k);
      } else if (key.scene === 'orbit') {
        f.planet.x += 1.5 * p; f.planet.y += 0.25 * p; f.planet.radius *= 1 + 1.1 * p;
      } else {
        f.planet.y += 1.15 * p; f.planet.alpha = 1 - smooth(0.7, 1, k);
        const g = groundOf(key)!;
        g.zoom = 1 + 0.26 * focusK * (1 - k); g.focus = focusAt;
        g.off = 1.3 * H * p; g.blurY = 0.22 * k ** 1.4 * smooth(0, 0.3, k); g.pow = 1 - smooth(0.5, 0.88, k);
        f.grounds.push(g);
      }
      return f;
    }
    if (fl.stage === 1) { // 跃迁，途经的行星从舷窗边掠过
      const i = Math.floor((fl.t - 0.12) / 0.62), u = clamp((fl.t - 0.12 - i * 0.62) / 0.62);
      const b = fl.pass[i], f: Frame = { planet: { kind: 7, radius: 0.001, phase: 1, x: 2, y: 2, alpha: 0, spin: 0 }, warp: 1, van: VAN, grounds: [] };
      if (b) {
        const r = 0.02 / (1.045 - u), side = i % 2 ? -1 : 1;
        f.planet = { ...b, radius: r * (b.kind === 3 ? 0.6 : 1), x: VAN[0] + side * r * 1.9 * Math.min(1.2, H / W), y: VAN[1] - r * 0.55, alpha: smooth(0, 0.25, u) };
      }
      return f;
    }
    // 目的地由远到近
    const to = fl.key()!, T = planetOf(to), e = 1 - (1 - k) ** 3.4;
    const f: Frame = { planet: { ...T, radius: T.radius * mix(0.02, 1, e), x: mix(VAN[0], T.x, e), y: mix(VAN[1], T.y, e), alpha: T.alpha * smooth(0, 0.16, k) }, warp: 1 - smooth(0, 0.42, k), van: VAN, grounds: [] };
    const g = groundOf(to), rise = clamp((k - 0.30) / 0.70);
    if (g) {
      g.off = 1.2 * H * (1 - rise) ** 3.2; g.blurY = 0.20 * (1 - rise) ** 2 * smooth(0, 0.1, rise);
      g.pow = smooth(0.45, 1, k); f.grounds.push(g);
    }
    if (to.scene === 'home') {
      const r = ringAt(), w = earthAt();
      f.earth = { ...w, x: mix(VAN[0], w.x, e), y: mix(VAN[1], w.y, e), r: w.r * mix(0.02, 1, e), sweep: smooth(0.35, 1, k), alpha: smooth(0, 0.16, k) };
      f.ring = { ...r, dist: r.dist / mix(0.02, 1, e), x: mix(VAN[0], r.x, e), y: mix(VAN[1], r.y, e), yaw: mix(-0.15, r.yaw, e), alpha: smooth(0, 0.2, k) };
    }
    return f;
  };

  // ---- 绘制 ----
  const rect = (s: Scene) => { // 图铺满画布，留一点边给视差
    const w = canvas.width, h = canvas.height, k = Math.max(w / s.w, h / s.h) * 1.035;
    const rw = s.w * k, rh = s.h * k;
    return [(w - rw) * (tall() ? 0.5 : 0.62), (h - rh) * 0.62, rw, rh];
  };
  const PAR = 30;
  const rot = ({ yaw, pitch, roll }: Ring) => { // 列主序，把镜头坐标变到环的坐标
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const X = [cr, sr, 0], Y = [-sr, cr, 0], Z = [0, 0, 1];
    const m = (v: number[]) => { const y = v[1] * cp - v[2] * sp, z = v[1] * sp + v[2] * cp; return [v[0] * cy + z * sy, y, -v[0] * sy + z * cy]; };
    return [...m(X), ...m(Y), ...m(Z)];
  };
  const paint = (f: Frame) => {
    const w = canvas.width, h = canvas.height, unit = Math.min(h, w * 1.06), k = w / W;
    const common = { uRes: [w, h], uTime: clock };
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    const p = f.planet, name = TEX[p.kind];
    if (p.alpha > 0.01) load(name);
    sky({ ...common, uKind: p.kind, uRadius: p.radius, uPhase: p.phase, uAlpha: p.alpha, uCenter: [p.x, p.y], uLook: look, uVan: f.van,
      uTexOn: tex[name] ? 1 : 0, uTex: bind(0, name), uSpin: p.spin, uWarp: f.warp, uWarpT: warpT });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (f.ring && tex.ring && tex['ring-win'] && f.ring.alpha > 0.01 && f.ring.dist > -1.5) {
      const r = f.ring;
      ring({ ...common, uAlpha: r.alpha, uTile: bind(0, 'ring'), uWin: bind(1, 'ring-win'), uDist: r.dist,
        uRot: rot({ ...r, yaw: r.yaw + look[0] * 0.05, pitch: r.pitch + look[1] * 0.04 }), uShift: [(r.x - 0.5) * w / unit, (0.5 - r.y) * h / unit] });
    }
    if (f.earth && tex.earth && tex['earth-fire'] && f.earth.alpha > 0.01) {
      const e = f.earth;
      earth({ ...common, uAlpha: e.alpha, uPow: 1, uBody: bind(0, 'earth'), uFire: bind(1, 'earth-fire'), uPos: [(e.x * W + look[0] * 10) * k, (e.y * H - look[1] * 10) * k], uR: e.r * k, uSweep: e.sweep });
    }
    for (const g of f.grounds) {
      const n = file(g.name), s = (scenes as unknown as Record<string, Scene>)[n];
      if (!tex[n] || !tex[`${n}-d`] || g.alpha < 0.01 || g.off > H * 1.25) continue;
      const beams = s.beams ?? [], jup = g.name === 'jupiter';
      ground({ ...common, uAlpha: g.alpha, uPow: g.pow, uImg: bind(0, n), uDep: bind(1, `${n}-d`), uRect: rect(s), uPar: [-look[0] * PAR * k, look[1] * PAR * 0.6 * k],
        uOff: [0, g.off * k], uFocus: g.focus, uZoom: g.zoom, uBlurY: g.blurY, uBlurZ: g.blurZ, uHz: s.horizon, uSnow: jup ? 1 : 0.4, uMist: jup ? 1 : 0.5,
        uTint: jup ? [0.22, 0.29, 0.40] : [0.13, 0.19, 0.23], uBeam: [...beams.flat(), ...Array(32).fill(0)].slice(0, 32), uBeams: beams.length });
    }
  };

  // 图上的一点落在屏幕的什么位置（给塔顶的标签用）
  const project = (ix: number, iy: number, dist = 40): V2 => {
    const s = (scenes as unknown as Record<string, Scene>)[file(here().scene)];
    if (!s) return [0, 0];
    const r = rect(s), k = canvas.width / W, d = (1.6 / dist) ** 0.6 - 0.12, z = 1 + 0.26 * focusK;
    const x = focusAt[0] + (ix - focusAt[0]) * z, y = focusAt[1] + (iy - focusAt[1]) * z;
    return [(x * r[2] + r[0]) / k - look[0] * PAR * d, (y * r[3] + r[1]) / k + look[1] * PAR * 0.6 * d - (scrollY * 0.36)];
  };

  // ---- 主循环 ----
  let raf = 0, last = 0, frames = 0, acc = 0, slow = false;
  let onframe: (() => void) | null = null;
  const DEPART = 1.35, ARRIVE = 2.0;
  const step = (dt: number) => {
    clock += dt;
    if (!flight) { since += dt; focusK += ((focusOn >= 0 ? 1 : 0) - focusK) * (still.matches ? 1 : 1 - Math.exp(-dt * 4.5)); return idle(); }
    const fl = flight, sp = fl.fast ? 5 : 1;
    if (fl.stage === 0) {
      fl.t += (dt * sp) / (fl.hop ? 0.85 : DEPART);
      if (fl.t >= 1) {
        if (fl.hop && !fl.ready()) fl.t = 1;
        else { fl.stage = fl.hop ? 2 : 1; fl.t = 0; }
      }
    }
    if (fl.stage === 1) {
      const to = fl.key();
      if (to && !fl.pass.length && fl.hold < 0) { fl.pass = between(key, to); fl.hold = Math.max(0.55, 0.12 + fl.pass.length * 0.62); }
      fl.t += dt * sp;
      if (fl.hold >= 0 && fl.t >= fl.hold && fl.ready()) { fl.stage = 2; fl.t = 0; }
    } else if (fl.stage === 2) fl.t += (dt * sp) / (fl.hop ? 0.9 : ARRIVE);
    const total = fl.stage === 0 ? fl.t * 0.3 : fl.stage === 1 ? 0.3 + 0.35 * clamp(fl.t / Math.max(0.1, fl.hold)) : 0.65 + 0.35 * fl.t;
    fl.tick?.(clamp(total));
    if (fl.stage === 2 && !fl.swapped && fl.t > (fl.hop ? 0.35 : 0.56)) { fl.swapped = true; focusOn = -1; focusK = 0; fl.arrive(); }
    if (fl.stage === 2 && fl.t >= 1) {
      key = fl.key()!; since = 9; flight = null;
      fl.done();
      return idle();
    }
    const f = flying(fl);
    warpT += dt * (0.15 + 1.5 * f.warp);
    return f;
  };
  const loop = (now: number) => {
    raf = 0;
    if (document.hidden) { last = 0; return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    if (last && now - last < 400) {
      acc += now - last;
      if (++frames === 20) {
        const avg = acc / frames;
        frames = acc = 0;
        if (avg > 28 && quality > 0.45) { quality *= 0.8; resize(); } else if (avg > 110) slow = true;
      }
    }
    last = now;
    look = [look[0] + (aim[0] - look[0]) * 0.05, look[1] + (aim[1] - look[1]) * 0.05];
    paint(step(dt));
    onframe?.();
    const covered = !flight && scrollY > H * 1.15;
    if (flight || (!still.matches && !covered && !(slow && since > 6)) || (still.matches && Math.abs(focusK - (focusOn >= 0 ? 1 : 0)) > 0.01)) raf = requestAnimationFrame(loop);
    else last = 0;
  };
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }

  const between = (a: Key, b: Key): Planet[] => { // 两站之间会路过的行星，最多两颗
    const at = (k: Key) => k.scene === 'home' ? dayOf(Date.now()) : station(k.id ?? 'jupiter')!.day;
    const [x, y] = [at(a), at(b)], lo = Math.min(x, y), hi = Math.max(x, y);
    const list = STATIONS.filter((s) => s.id !== 'moon' && s.day > lo + 1 && s.day < hi - 1);
    if (x > y) list.reverse();
    const pick = list.length > 2 ? [list[0], list[list.length - 1]] : list;
    pick.forEach((s) => load(s.id));
    return pick.map((s) => ({ kind: s.kind, radius: 0.1, phase: 1.1, x: 0, y: 0, alpha: 1, spin: s.spin }));
  };

  new ResizeObserver(() => { resize(); needs(key).forEach(load); kick(); }).observe(canvas);
  document.addEventListener('visibilitychange', kick);
  addEventListener('scroll', kick, { passive: true });
  still.addEventListener('change', kick);
  canvas.addEventListener('webglcontextlost', () => location.reload());
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => { aim = [e.clientX / innerWidth - 0.5, 0.5 - e.clientY / innerHeight]; }, { passive: true });
  }
  resize();

  return {
    get flying() { return !!flight; },
    get portrait() { return tall(); },
    scene: (name: string) => (scenes as unknown as Record<string, Scene>)[file(name)],
    project, preload,
    set onframe(fn: (() => void) | null) { onframe = fn; },
    show(k: Key) { key = k; since = 0; focusOn = -1; focusK = 0; preload(k).then(() => { since = 0; kick(); }); kick(); },
    setDay(d: number) { day = d; kick(); },
    focus(i: number) { // 镜头推近某座发动机
      const s = (scenes as unknown as Record<string, Scene>)[file(here().scene)], b = s?.beams?.[i];
      if (b) focusAt = [b[0], Math.min(0.72, b[1] + 0.12)];
      focusOn = b ? i : -1;
      kick();
    },
    fly(f: Flight) {
      if (still.matches) { const wait = () => (f.ready() && f.key() ? (f.arrive(), this.show(f.key()!)) : setTimeout(wait, 60)); wait(); return Promise.resolve(); }
      const to = f.key();
      return new Promise<void>((done) => {
        flight = { ...f, stage: 0, t: 0, hold: -1, pass: [], swapped: false, fast: false, done, hop: !!to && groundOf(key) !== null && groundOf(to) !== null && !same(key, to) };
        kick();
      });
    },
    skip() { if (flight) flight.fast = true; },
  };
}
export type Space = NonNullable<ReturnType<typeof createSpace>>;
