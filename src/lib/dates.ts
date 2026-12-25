// frontmatter 里写的是本地时间，YAML 会按 UTC 读进来，所以这里统一用 UTC 取值。
export const ymd = (d: Date) => d.toISOString().slice(0, 10);

// 时段划分沿用旧站（moment 的 zh-cn 规则）
export function updatedText(d: Date) {
  const hm = d.getUTCHours() * 100 + d.getUTCMinutes();
  const part = hm < 600 ? '凌晨' : hm < 900 ? '早上' : hm < 1130 ? '上午' : hm < 1230 ? '中午' : hm < 1800 ? '下午' : '晚上';
  return `本文最后更新于：${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${part}`;
}
