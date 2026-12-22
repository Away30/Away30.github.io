// 把博客当成一艘探测器：建站那天从地球轨道出发，以旅行者 1 号的速度径直向外飞。
export const LAUNCH = new Date(2022, 0, 19).getTime(); // 与旧站页脚的建站时间一致
export const DAY = 86400000;

const KM_PER_S = 17;
const KM_PER_AU = 149597870.7;
export const AU_PER_DAY = (KM_PER_S * 86400) / KM_PER_AU;

export type Body = { id: number; name: string; au: number; day: number; accent: string };

const body = (id: number, name: string, au: number, accent: string): Body => ({
  id, name, au, accent, day: Math.max(0, (au - 1) / AU_PER_DAY),
});

// au 是轨道半长轴；探测器从 1 AU 出发，所以路程要减掉 1。
export const BODIES: Body[] = [
  body(0, '地球', 1, '#9cc4ee'),
  body(1, '火星', 1.524, '#e9a27c'),
  body(2, '木星', 5.203, '#e6c3a0'),
  body(3, '土星', 9.537, '#ead6a4'),
  body(4, '天王星', 19.19, '#a9dfe2'),
  body(5, '海王星', 30.07, '#8fb2f5'),
  body(6, '冥王星', 39.48, '#e3c9b0'),
];

// 靠得再近也留出标题和导航的位置；土星要给光环让出宽度
const apparent = (b: Body, x: number) => (x / (1 + (x / 0.47) ** 6) ** (1 / 6)) * (b.id === 3 ? 0.58 : 1);

export const dayOf = (ms: number) => (ms - LAUNCH) / DAY;
export const flownAU = (day: number) => day * AU_PER_DAY;
export const dateAt = (day: number) => {
  const d = new Date(LAUNCH + day * DAY);
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};

export type View = {
  body: Body; radius: number; phase: number; x: number; y: number; alpha: number; passed: boolean;
};

// 某一天舷窗外的画面：接近时行星由小变大、由满变半；飞越后回望，只剩一弯月牙。
export function viewAt(day: number): View {
  const leave = (i: number) =>
    i + 1 < BODIES.length ? BODIES[i].day + 0.22 * (BODIES[i + 1].day - BODIES[i].day) : Infinity;
  let i = 0;
  while (day > leave(i)) i++;
  const b = BODIES[i];
  const arrive = i ? leave(i - 1) : -40;
  const mix = (a: number, c: number, t: number) => a + (c - a) * t;
  if (day <= b.day) {
    const u = Math.max(0, (day - arrive) / (b.day - arrive));
    return {
      body: b, passed: false,
      radius: apparent(b, 0.066 / (1 - u + 0.11)),
      phase: mix(0.35, 1.32, u * u),
      x: mix(0.62, 0.765, u * u), y: mix(0.38, 0.47, u * u),
      alpha: Math.min(1, u / 0.06),
    };
  }
  const v = Math.min(1, (day - b.day) / ((leave(i) === Infinity ? b.day + 400 : leave(i)) - b.day));
  return {
    body: b, passed: true,
    radius: apparent(b, 0.066 / (v * 0.89 + 0.11)),
    phase: mix(1.32, 2.62, Math.sqrt(v)),
    x: mix(0.765, 0.62, v), y: mix(0.47, 0.38, v),
    alpha: Math.min(1, (1 - v) / 0.06),
  };
}
