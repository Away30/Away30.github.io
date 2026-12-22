// 把《电影票根博物馆》的 Markdown 拆成一部部电影：标题、照片、感想、观影日期。
export type Film = { id: string; title: string; photos: string[]; lines: string[]; seen: string };

export function parseFilms(body: string): Film[] {
  return body.split(/^## /m).slice(1).map((part) => {
    const [title, ...rest] = part.split('\n').map((l) => l.trim());
    const photos: string[] = [], lines: string[] = [];
    let seen = '';
    for (const l of rest) {
      const img = l.match(/^!\[\]\(<(.+)>\)$/);
      if (img) photos.push(img[1].split('/').at(-1)!);
      else if (/^观于/.test(l)) seen = l;
      else if (l) lines.push(l);
    }
    return { id: title.replace(/[《》：]/g, ''), title, photos, lines, seen };
  });
}
