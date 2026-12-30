"""用公开页面的现有元数据生成 robots、Sitemap 和 Atom。运行 python3 scripts/site_index.py。"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://away30.github.io/'
SECTIONS = ('about', 'archives', 'board', 'categories', 'daily', 'links',
            'radio', 'tags', 'talking', 'voyage')


class Metadata(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.values = {}
        self.feed(path.read_text(encoding='utf-8').split('</head>', 1)[0])

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if tag == 'meta' and 'property' in data and 'content' in data:
            self.values[data['property']] = data['content']


def write_xml(name, root):
    ET.indent(root)
    (ROOT / name).write_text(ET.tostring(root, encoding='utf-8', xml_declaration=True)
                             .decode('utf-8') + '\n', encoding='utf-8')


def generate():
    # 只收录博客页面，排除 404、开发工具和停用的样片。
    pages = [ROOT / 'index.html']
    for section in SECTIONS:
        pages.extend(sorted((ROOT / section).rglob('index.html')))
    posts = sorted(ROOT.glob('[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9]/*/index.html'))
    sitemap = ET.Element('urlset', xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
    entries = []
    for page in pages + posts:
        url = SITE + quote(page.relative_to(ROOT).as_posix().removesuffix('index.html'))
        item = ET.SubElement(sitemap, 'url')
        ET.SubElement(item, 'loc').text = url
        if page in posts:
            meta = Metadata(page).values
            updated = meta.get('article:modified_time', meta['article:published_time'])
            ET.SubElement(item, 'lastmod').text = updated
            entries.append((updated, url, meta))

    feed = ET.Element('feed', xmlns='http://www.w3.org/2005/Atom')
    ET.SubElement(feed, 'title').text = Metadata(pages[0]).values['og:site_name']
    ET.SubElement(feed, 'id').text = SITE
    ET.SubElement(feed, 'link', rel='self', href=SITE + 'atom.xml')
    ET.SubElement(feed, 'link', rel='alternate', href=SITE)
    ET.SubElement(feed, 'updated').text = max(e[0] for e in entries)
    for updated, url, meta in sorted(entries, reverse=True):
        item = ET.SubElement(feed, 'entry')
        ET.SubElement(item, 'title').text = meta['og:title']
        ET.SubElement(item, 'id').text = url
        ET.SubElement(item, 'link', rel='alternate', href=url)
        ET.SubElement(ET.SubElement(item, 'author'), 'name').text = meta['article:author']
        ET.SubElement(item, 'published').text = meta['article:published_time']
        ET.SubElement(item, 'updated').text = updated

    write_xml('sitemap.xml', sitemap)
    write_xml('atom.xml', feed)
    (ROOT / 'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n',
                                    encoding='utf-8')


if __name__ == '__main__':
    generate()
