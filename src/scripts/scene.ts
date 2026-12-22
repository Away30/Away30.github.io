import { FRAG } from './planet.frag';
import { viewAt, type View } from '../lib/voyage';

const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

export type Scene = { show(day: number): void };

export function createScene(canvas: HTMLCanvasElement): Scene | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(prog, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(
    ['uRes', 'uTime', 'uKind', 'uRadius', 'uPhase', 'uAlpha', 'uCenter', 'uLook'].map((n) => [n, gl.getUniformLocation(prog, n)]),
  );

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let view: View = viewAt(0);
  let quality = 1, frames = 0, acc = 0, last = 0, raf = 0;
  let visible = true;
  let look = [0, 0], aim = [0, 0];
  let frozen = false; // 设备太慢时停在静止画面

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    // 控制总像素数，4K 屏也不会拖垮显卡
    const cap = Math.min(1, Math.sqrt(2.4e6 / Math.max(1, w * h * dpr * dpr)));
    canvas.width = Math.max(1, Math.round(w * dpr * cap * quality));
    canvas.height = Math.max(1, Math.round(h * dpr * cap * quality));
  };

  const draw = (t: number) => {
    const { clientWidth: w, clientHeight: h } = canvas;
    let { x, y } = view;
    if (w < h) { // 竖屏：行星靠右上，躲开导航和标题
      const r = view.radius * Math.min(h, w * 1.06); // 与着色器里的 unit 一致
      x += 0.035;
      y = Math.max(96 + r, h * 0.24) / h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    gl.uniform1f(u.uTime, t / 1000);
    gl.uniform1f(u.uKind, view.body.id);
    gl.uniform1f(u.uRadius, view.radius);
    gl.uniform1f(u.uPhase, view.phase);
    gl.uniform1f(u.uAlpha, view.alpha);
    gl.uniform2f(u.uCenter, x, y);
    gl.uniform2f(u.uLook, look[0], look[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const loop = (t: number) => {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = t - last;
    if (last && dt < 400) {
      acc += dt;
      if (++frames === 24) {
        const avg = acc / frames;
        frames = acc = 0;
        if (avg > 30 && quality > 0.5) { quality *= 0.8; resize(); }
        else if (avg > 90) frozen = true;
      }
    }
    last = t;
    look = look.map((v, i) => v + (aim[i] - v) * 0.05);
    draw(t);
    if (!still.matches && !frozen) raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } };

  new ResizeObserver(() => { resize(); kick(); }).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(canvas);
  document.addEventListener('visibilitychange', kick);
  still.addEventListener('change', kick);
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => { aim = [e.clientX / innerWidth - 0.5, 0.5 - e.clientY / innerHeight]; }, { passive: true });
  }
  resize();
  return { show(day) { view = viewAt(day); kick(); } };
}
