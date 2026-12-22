// 解析《歌词集》的 Markdown。写法约定（沿用原文）：
//   ## 年份 / ### 《歌名》 / 歌词与译文逐行 / ——歌手《歌名》 / 月.日 感想
export type Track = {
  year: string; title: string; slug: string;
  lines: { en: string; zh: string }[];
  credit: string; date: string; note: string;
};
export type Album = { heading: string; intro: string; tracks: Track[] };

const HAN = /[\u4e00-\u9fff]/;

export function slugify(text: string, seen: Map<string, number>) {
  const base = text.toLowerCase().replace(/[《》’'"“”,.!?！？，。]/g, '').trim().replace(/\s+/g, '-');
  const n = (seen.get(base) ?? 0) + 1;
  seen.set(base, n);
  return n === 1 ? base : `${base}-${n}`;
}

export function parseLyrics(markdown: string): Album {
  const album: Album = { heading: '', intro: '', tracks: [] };
  const seen = new Map<string, number>();
  let year = '';
  let track: Track | null = null;

  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('### ')) {
      const title = line.slice(4);
      track = { year, title, slug: slugify(title, seen), lines: [], credit: '', date: '', note: '' };
      album.tracks.push(track);
    } else if (line.startsWith('## ')) {
      year = line.slice(3);
    } else if (line.startsWith('# ')) {
      album.heading = line.slice(2);
    } else if (!track) {
      album.intro += line;
    } else if (line.startsWith('——')) {
      track.credit = line;
    } else if (track.credit) {
      const m = !track.date && line.match(/^(\d{1,2}\.\d{1,2})(.*)$/);
      if (m) { track.date = m[1]; track.note = m[2]; } else track.note += line;
    } else if (HAN.test(line)) {
      const last = track.lines.at(-1);
      if (last && !last.zh) last.zh = line;
      else track.lines.push({ en: '', zh: line });
    } else {
      const last = track.lines.at(-1);
      // 原文里有几句英文是被折成两行的，这里接回一句
      if (last && !last.zh) last.en += ' ' + line;
      else track.lines.push({ en: line, zh: '' });
    }
  }
  return album;
}
