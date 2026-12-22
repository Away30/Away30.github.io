export const site = {
  name: 'Away’s space',
  title: 'Away的博客',
  headline: 'I can do all things',
  description: '世界很大，城市很闹，幸好还有一个无人知晓的博客',
};

// 样稿阶段只有首页和歌词集是新版，其余栏目先指向线上现有页面。
export const OLD = 'https://away30.github.io';

export const nav = [
  { label: '首页', href: '/', ready: true },
  { label: '归档', href: '/archives/' },
  { label: '分类', href: '/categories/' },
  { label: '标签', href: '/tags/' },
  { label: '留言板', href: '/board/' },
  { label: 'talking', href: '/talking/' },
  { label: '关于', href: '/about/' },
  { label: '友链', href: '/links/' },
].map((n) => ({ ...n, href: n.ready ? n.href : OLD + n.href }));
