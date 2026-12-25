import { STATIONS } from '../lib/stations';

export const site = {
  name: 'Away’s space',
  title: 'Away的博客',
  headline: 'I can do all things',
  description: '世界很大，城市很闹，幸好还有一个无人知晓的博客',
};

// 样片阶段还没搬过来的文章和栏目，先指向线上现有页面。
export const OLD = 'https://away30.github.io';
const MOVED = ['歌词集', '电影票根博物馆'];
export const moved = (url: string) => MOVED.some((m) => url.includes(m));
export const hrefOf = (url: string) => (moved(url) ? url : OLD + url);

// 栏目顺序与旧站一致，每个栏目是一颗星球
export const nav = [
  { label: '首页', name: '地球', href: '/', accent: '#8fc4ff' },
  ...['归档', '分类', '标签', '留言板', 'talking', '关于', '友链'].map((label) => {
    const s = STATIONS.find((x) => x.section === label)!;
    return { label, name: s.name, href: s.path, accent: s.accent };
  }),
];
