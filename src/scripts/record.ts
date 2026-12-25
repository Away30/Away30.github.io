// 金唱片：一首歌一条音轨。沟槽的起伏来自那一段文字的字符编码，所以每条都不一样。
type Track = { slug: string; title: string; text: string; year: string };
type Band = Track & { out: number; in: number; wave: Path2D };

const TAU = Math.PI * 2;
const OUTER = 0.945, INNER = 0.43, LABEL = 0.285;

export function createRecord(canvas: HTMLCanvasElement, tracks: Track[], label: { title: string; etched: string; name: string }) {
  const g = canvas.getContext('2d')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 860px)');
  let size = 0, R = 0, C = 0, bands: Band[] = [];
  let base: HTMLCanvasElement, spin: HTMLCanvasElement;
  let active = 0, progress = 0, hover = -1, angle = 0, arm = OUTER, turned = 0, raf = 0, last = 0, visible = true;

  const sheet = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d')!;
    x.translate(C, C);
    return [c, x] as const;
  };

  // 音轨宽度按文字长短分配，年份之间留一道空白
  function layout() {
    const years = new Set(tracks.map((t) => t.year)).size;
    const yearGap = 0.03, gap = 0.0055;
    const room = OUTER - INNER - (years - 1) * yearGap - (tracks.length - 1) * gap;
    const weight = (t: Track) => 90 + t.text.length;
    const total = tracks.reduce((s, t) => s + weight(t), 0);
    let r = OUTER;
    return tracks.map((t, i) => {
      if (i) r -= tracks[i - 1].year !== t.year ? yearGap + gap : gap;
      const w = (room * weight(t)) / total;
      const band = { ...t, out: r, in: r - w, wave: groove(t.text, r, w) };
      r -= w;
      return band;
    });
  }

  function groove(text: string, r: number, w: number) {
    const path = new Path2D();
    const codes = [...text].map((c) => ((c.codePointAt(0)! * 7919) % 997) / 997);
    const mid = (r - w / 2) * R, amp = w * R * 0.44;
    const unit = size / 1000;
    const steps = Math.round((mid * TAU) / (1.1 * unit));
    const turns = Math.round((mid * TAU) / (7.5 * unit)); // 载波：大约每 7.5 个单位一个波峰
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, k = t * codes.length;
      const ease = (1 - Math.cos((k % 1) * Math.PI)) / 2;
      const e = codes[Math.floor(k) % codes.length] * (1 - ease) + codes[Math.ceil(k) % codes.length] * ease;
      const rr = mid + amp * (0.1 + 0.9 * e * e) * Math.sin(t * turns * TAU);
      path.lineTo(rr * Math.cos(t * TAU), rr * Math.sin(t * TAU));
    }
    return path;
  }

  function build() {
    const px = canvas.clientWidth * Math.min(devicePixelRatio || 1, 2);
    if (!px || Math.round(px) === size) return;
    size = canvas.width = canvas.height = Math.round(px);
    C = size / 2;
    R = size * 0.465;
    bands = layout();
    let x: CanvasRenderingContext2D;

    // 不随转动变化的部分：金属底色、各向异性高光、细密沟纹
    [base, x] = sheet();
    const metal = x.createRadialGradient(-R * 0.35, -R * 0.4, R * 0.05, 0, 0, R);
    metal.addColorStop(0, '#f3d692'); metal.addColorStop(0.45, '#c8974a'); metal.addColorStop(0.8, '#96692c'); metal.addColorStop(1, '#6d491b');
    x.fillStyle = metal;
    x.beginPath(); x.arc(0, 0, R, 0, TAU); x.fill();
    x.save(); x.clip();
    const sheen = x.createConicGradient(-2.35, 0, 0);
    ([[0, 'rgba(255,246,214,.78)'], [0.045, 'rgba(255,232,170,.30)'], [0.12, 'rgba(50,28,4,.34)'], [0.23, 'rgba(30,16,2,.52)'], [0.33, 'rgba(120,78,24,.10)'],
      [0.44, 'rgba(255,226,160,.20)'], [0.5, 'rgba(255,238,196,.46)'], [0.56, 'rgba(255,226,160,.16)'], [0.67, 'rgba(60,34,6,.30)'], [0.78, 'rgba(30,16,2,.50)'],
      [0.88, 'rgba(70,42,10,.26)'], [0.955, 'rgba(255,232,170,.30)'], [1, 'rgba(255,246,214,.78)']] as const).forEach(([o, c]) => sheen.addColorStop(o, c));
    x.fillStyle = sheen;
    x.fillRect(-R, -R, 2 * R, 2 * R);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    x.lineWidth = Math.max(0.6, size / 1500);
    for (const b of bands) for (let r = b.in * R; r < b.out * R; r += size / 560) {
      x.strokeStyle = `rgba(38,20,2,${0.10 + 0.26 * rnd()})`;
      x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke();
    }
    x.restore();
    const lip = (r: number, c: string, w: number) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); };
    lip(R - size / 700, 'rgba(255,240,200,.55)', size / 600);
    lip(R * 0.972, 'rgba(40,22,4,.45)', size / 900);

    // 跟着转的部分：声波沟槽、刻字、标签
    [spin, x] = sheet();
    x.lineJoin = 'round';
    for (const b of bands) {
      x.lineWidth = size / 1150;
      x.save(); x.translate(size / 1100, size / 1100); x.strokeStyle = 'rgba(255,240,200,.34)'; x.stroke(b.wave); x.restore();
      x.strokeStyle = 'rgba(46,25,3,.62)'; x.stroke(b.wave);
    }
    const ink = 'rgba(52,29,5,.86)';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const etched = [...label.etched];
    const wave = (n: number, off: number) => {
      x.font = `${size * 0.0195}px "WenKai Sub", "Kaiti SC", serif`;
      x.fillStyle = ink;
      etched.forEach((c, i) => {
        x.save(); x.rotate(off + (i - (etched.length - 1) / 2) * 0.115); x.fillText(c, 0, -R * n); x.restore();
      });
    };
    wave(0.352, 0); wave(0.352, Math.PI);
    x.fillStyle = 'rgba(255,232,176,.34)';
    x.beginPath(); x.arc(0, 0, R * LABEL, 0, TAU); x.fill();
    x.strokeStyle = ink; x.lineWidth = size / 700;
    for (const r of [LABEL, LABEL - 0.012]) { x.beginPath(); x.arc(0, 0, R * r, 0, TAU); x.stroke(); }
    x.fillStyle = ink;
    x.font = `${size * 0.036}px "WenKai Sub", "Kaiti SC", serif`;
    x.fillText(label.title, 0, -R * 0.135);
    x.font = `500 ${size * 0.0165}px Jost, sans-serif`;
    x.fillText(label.name, 0, R * 0.12);
    x.fillText('PLANET EARTH', 0, R * 0.17);
    x.beginPath(); x.moveTo(-R * 0.2, 0); x.lineTo(-R * 0.05, 0); x.moveTo(R * 0.05, 0); x.lineTo(R * 0.2, 0); x.stroke();
    x.fillStyle = '#07090c';
    x.beginPath(); x.arc(0, 0, R * 0.021, 0, TAU); x.fill();
  }

  const ring = (b: Band, color: string) => {
    g.fillStyle = color;
    g.beginPath(); g.arc(0, 0, b.out * R, 0, TAU); g.arc(0, 0, b.in * R, 0, TAU, true); g.fill();
  };

  function draw() {
    if (!size) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    g.drawImage(base, 0, 0);
    g.translate(C, C);
    g.save(); g.rotate(angle); g.drawImage(spin, -C, -C); g.restore();
    if (hover >= 0 && hover !== active) ring(bands[hover], 'rgba(255,246,220,.24)');

    const b = bands[active];
    ring(b, 'rgba(24,12,2,.74)');
    g.save(); g.rotate(angle);
    g.strokeStyle = '#fff3cf'; g.lineWidth = Math.max(1, size / 760); g.stroke(b.wave);
    g.restore();

    if (compact.matches) { // 手机上只露出下沿，用一枚针尖指着
      const r = arm * R;
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(0, r); g.lineTo(-size * 0.012, r + size * 0.03); g.lineTo(size * 0.012, r + size * 0.03); g.fill();
      return;
    }
    // 唱臂：支点固定在右上角，按半径求落针位置
    const px = R * 0.90, py = -R * 0.96, L = R * 1.02, r = arm * R, d = Math.hypot(px, py);
    const a = Math.atan2(py, px) + Math.acos(Math.max(-1, Math.min(1, (d * d + r * r - L * L) / (2 * d * r))));
    const tx = r * Math.cos(a), ty = r * Math.sin(a), dir = Math.atan2(ty - py, tx - px);
    const elbow = [tx - Math.cos(dir - 0.38) * R * 0.17, ty - Math.sin(dir - 0.38) * R * 0.17];
    const stroke = (c: string, w: number, o: number) => {
      g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); g.moveTo(px + o, py + o); g.lineTo(elbow[0] + o, elbow[1] + o); g.lineTo(tx + o * 0.4, ty + o * 0.4); g.stroke();
    };
    stroke('rgba(10,5,0,.42)', size * 0.0105, size * 0.012);
    stroke('#8d949b', size * 0.0085, 0); stroke('#f4f6f7', size * 0.003, -size * 0.0012);
    g.strokeStyle = '#d9dde0'; g.lineWidth = size * 0.021; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + (elbow[0] - tx) * 0.42, ty + (elbow[1] - ty) * 0.42); g.stroke();
    const knob = g.createRadialGradient(px - R * 0.02, py - R * 0.025, 0, px, py, R * 0.07);
    knob.addColorStop(0, '#fbfcfc'); knob.addColorStop(0.55, '#a9b0b6'); knob.addColorStop(1, '#4c535a');
    g.fillStyle = knob;
    g.beginPath(); g.arc(px, py, R * 0.066, 0, TAU); g.fill();
  }

  function loop(t: number) {
    raf = 0;
    const dt = last ? Math.min(60, t - last) : 16;
    last = t;
    const b = bands[active];
    if (b) {
      const want = b.out + (b.in - b.out) * progress;
      arm += (want - arm) * (still.matches ? 1 : 0.12);
      if (!still.matches) angle = (angle + dt * 0.00012 + turned) % TAU;
      turned *= 0.86;
      draw();
    }
    if (visible && !document.hidden && !still.matches) raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } };

  new ResizeObserver(() => { build(); kick(); }).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(canvas);
  document.addEventListener('visibilitychange', kick);
  document.fonts?.ready.then(() => { size = 0; build(); kick(); });

  return {
    set(i: number, p: number) { active = i; progress = p; kick(); },
    spin(px: number) { turned += px * 0.00016; },
    hover(i: number) { hover = i; kick(); },
    // 把指针位置换算成音轨序号
    at(e: MouseEvent) {
      const box = canvas.getBoundingClientRect();
      const r = Math.hypot(e.clientX - box.x - box.width / 2, e.clientY - box.y - box.height / 2) / (box.width * 0.465);
      return bands.findIndex((b) => r <= b.out + 0.004 && r >= b.in - 0.004);
    },
  };
}
