// 每个栏目是一颗星球。path 是站内地址；old 是还没搬过来的栏目在现有网站上的地址。
import { AU_PER_DAY } from './voyage';

export type Station = {
  id: string; name: string; section: string; kind: number; au: number; day: number;
  accent: string; tex?: string; spin: number; path: string; built: boolean;
};
const make = (id: string, name: string, section: string, kind: number, au: number, accent: string, spin: number, old: string, built = false): Station => ({
  id, name, section, kind, au, accent, spin, built,
  tex: `/space/${id}.webp`,
  day: Math.max(0, (au - 1) / AU_PER_DAY),
  path: built ? old : `/draft/${id}/`,
});

export const STATIONS: Station[] = [
  make('moon', '月球', '归档', 7, 1, '#d7dadd', 0.5, '/archives/'),
  make('mars', '火星', '留言板', 1, 1.524, '#e9a27c', 0.2, '/board/'),
  make('jupiter', '木星', '分类', 2, 5.203, '#f0c9a0', 0.33, '/categories/', true),
  make('saturn', '土星', '标签', 3, 9.537, '#ead6a4', 0, '/tags/'),
  make('uranus', '天王星', 'talking', 4, 19.19, '#a9dfe2', 0, '/talking/'),
  make('neptune', '海王星', '友链', 5, 30.07, '#8fb2f5', 0.1, '/links/'),
  make('pluto', '冥王星', '关于', 6, 39.48, '#e3c9b0', 0.5, '/about/'),
];
const OLD_PATH: Record<string, string> = { moon: '/archives/', mars: '/board/', saturn: '/tags/', uranus: '/talking/', neptune: '/links/', pluto: '/about/' };
export const oldPath = (id: string) => OLD_PATH[id];

// 航线上各站等距排开；两站之间按天数插值
const N = STATIONS.length - 1;
export const LAST_DAY = STATIONS[N].day;
export function xOf(day: number) {
  if (day <= 0) return 0;
  for (let i = 0; i < N; i++) {
    const a = STATIONS[i].day, b = STATIONS[i + 1].day;
    if (day <= b) return (i + (day - a) / (b - a)) / N;
  }
  return 1;
}
export function dayAt(x: number) {
  const i = Math.min(N - 1, Math.floor(x * N)), f = x * N - i;
  return STATIONS[i].day + (STATIONS[i + 1].day - STATIONS[i].day) * f;
}
export const passed = (day: number) => STATIONS.filter((s) => s.id !== 'moon' && s.day <= day);
export const nextStation = (day: number) => STATIONS.find((s) => s.id !== 'moon' && s.day > day);
