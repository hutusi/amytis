import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  checkSite,
  documentBase,
  formatReport,
  pageUrlFor,
  resolveInternal,
  scanPage,
  shouldFail,
  targetFile,
  type LinkReport,
} from '../../scripts/check-links';

const createdDirs: string[] = [];

afterEach(() => {
  for (const dir of createdDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** A miniature export: file path → contents. */
function makeSite(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amytis-links-'));
  createdDirs.push(dir);
  for (const [file, contents] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), contents, 'utf8');
  }
  return dir;
}

const page = (body: string, head = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const SITE_HOST = 'site.test';

const emptyReport = (): LinkReport => ({
  pages: 1,
  checkedLinks: 1,
  brokenLinks: [],
  missingImages: [],
  brokenWikilinks: [],
  missingAnchors: [],
  redirectLinks: [],
});

describe('resolveInternal', () => {
  test('site paths, relative paths and own-host URLs are internal; query dropped, fragment kept and decoded', () => {
    expect(resolveInternal('/about/', '/', SITE_HOST)).toEqual({ path: '/about/', fragment: '' });
    expect(resolveInternal('./y/', '/blog/x/', SITE_HOST)).toEqual({ path: '/blog/x/y/', fragment: '' });
    expect(resolveInternal('../', '/blog/x/', SITE_HOST)).toEqual({ path: '/blog/', fragment: '' });
    expect(resolveInternal('/a/?collection=s#Team', '/', SITE_HOST)).toEqual({ path: '/a/', fragment: 'Team' });
    expect(resolveInternal('https://site.test/a/', '/', SITE_HOST)).toEqual({ path: '/a/', fragment: '' });
    expect(resolveInternal('/%E4%B8%AD%E6%96%87/#%E6%A0%87', '/', SITE_HOST)).toEqual({ path: '/中文/', fragment: '标' });
  });

  test('an empty or bare "#" href resolves to the base itself', () => {
    expect(resolveInternal('#', '/blog/x/', SITE_HOST)).toEqual({ path: '/blog/x/', fragment: '' });
    expect(resolveInternal('', '/blog/x/', SITE_HOST)).toEqual({ path: '/blog/x/', fragment: '' });
  });

  test('other hosts and schemes, and mail and script links, are skipped', () => {
    for (const href of ['https://example.com/a', '//cdn.example.com/x.js', 'ftp://site.test/a.txt', 'mailto:a@b.c', 'tel:123', 'javascript:void(0)']) {
      expect(resolveInternal(href, '/', SITE_HOST)).toBeNull();
    }
  });
});

describe('documentBase', () => {
  test('a page without <base href> resolves against itself', () => {
    expect(documentBase('/blog/x/', undefined)).toBe('/blog/x/');
  });

  test('a <base href> resolves against the page, and relative URLs against it', () => {
    const base = documentBase('/guide.HTM', '/assets/');
    expect(resolveInternal('intro.htm', base, SITE_HOST)).toEqual({ path: '/assets/intro.htm', fragment: '' });
    expect(resolveInternal('../top/', documentBase('/blog/x/', 'sub/'), SITE_HOST)).toEqual({ path: '/blog/x/top/', fragment: '' });
    expect(resolveInternal('a/', documentBase('/', 'https://site.test/docs/'), SITE_HOST)).toEqual({ path: '/docs/a/', fragment: '' });
  });

  test('a base on another host or scheme makes relative URLs external', () => {
    expect(resolveInternal('a.png', documentBase('/', 'https://cdn.example.com/x/'), SITE_HOST)).toBeNull();
    // The HTML standard lets any scheme but data: and javascript: be a base.
    expect(resolveInternal('intro.txt', documentBase('/', 'ftp://files.example.org/manuals/'), SITE_HOST)).toBeNull();
    expect(resolveInternal('intro.txt', documentBase('/', 'ftp://site.test/manuals/'), SITE_HOST)).toBeNull();
  });

  test('a data:, javascript: or unparseable base is ignored, as browsers ignore it', () => {
    expect(documentBase('/blog/', 'javascript:void(0)')).toBe('/blog/');
    expect(documentBase('/blog/', 'data:text/html,x')).toBe('/blog/');
    expect(documentBase('/blog/', 'http://[bad')).toBe('/blog/');
  });
});

describe('targetFile and pageUrlFor', () => {
  const files = new Set(['index.html', 'about/index.html', 'feed.xml', 'legacy.html']);

  test('a path resolves to the file the static host would serve', () => {
    expect(targetFile('/', files)).toBe('index.html');
    expect(targetFile('/about/', files)).toBe('about/index.html');
    expect(targetFile('/about', files)).toBe('about/index.html');
    expect(targetFile('/feed.xml', files)).toBe('feed.xml');
    expect(targetFile('/legacy', files)).toBe('legacy.html');
    expect(targetFile('/missing/', files)).toBeNull();
  });

  test('falls back to the disk check (case-insensitive filesystems)', () => {
    expect(targetFile('/About/', files, (file) => file === 'About/index.html')).toBe('About/index.html');
  });

  test('page files map back to their URL', () => {
    expect(pageUrlFor('index.html')).toBe('/');
    expect(pageUrlFor('posts/a/index.html')).toBe('/posts/a/');
    expect(pageUrlFor('404.html')).toBe('/404.html');
  });

  test('only a file named index.html is a directory index', () => {
    expect(pageUrlFor('subindex.html')).toBe('/subindex.html');
    expect(pageUrlFor('docs/myindex.html')).toBe('/docs/myindex.html');
  });

  test('a page named like an index keeps its self-links and anchors', () => {
    const dir = makeSite({
      'subindex.html': page('<a href="#">top</a><a href="#here">here</a><a href="#nope">nope</a><h2 id="here">Here</h2>'),
    });
    const report = checkSite(dir, { siteHost: SITE_HOST });
    expect(report.brokenLinks).toEqual([]);
    expect(report.missingAnchors).toEqual([{ page: '/subindex.html', target: '#nope' }]);
  });
});

describe('scanPage', () => {
  test('collects links, images, ids, broken wikilinks and redirects, ignoring inline scripts', () => {
    const scan = scanPage(
      page(
        `<h2 id="intro">Intro</h2><a name="old-anchor"></a>
         <a href="/a/">a</a><img src="/i.png" alt="">
         <span class="wikilink wikilink--broken" title="[[future-note]] not found">future</span>
         <script>self.__next_f.push(["<a href=\\"/inside-script/\\">"])</script>
         <pre><code>&lt;a href="/in-code/"&gt;</code></pre>`,
        '<meta http-equiv="refresh" content="0;url=/new/">',
      ),
    );
    expect(scan.links).toEqual(['/a/']);
    expect(scan.images).toEqual(['/i.png']);
    expect([...scan.ids].sort()).toEqual(['intro', 'old-anchor']);
    expect(scan.brokenWikilinks).toEqual(['future-note']);
    expect(scan.redirectTo).toBe('/new/');
  });

  test('records the first <base> that has an href, as browsers use it', () => {
    expect(scanPage(page('', '<base target="_blank"><base href="/assets/"><base href="/later/">')).base).toBe('/assets/');
    expect(scanPage(page('<a href="/a/">a</a>')).base).toBeUndefined();
  });

  test('collects og:image and twitter:image, but not their width or alt', () => {
    const scan = scanPage(
      page(
        '',
        `<meta property="og:image" content="https://site.test/og.png"/>
         <meta property="og:image:width" content="1200"/><meta property="og:image:alt" content="x"/>
         <meta name="twitter:image" content="https://cdn.example.com/c.jpg"/><meta name="description" content="d"/>`,
      ),
    );
    expect(scan.images).toEqual(['https://site.test/og.png', 'https://cdn.example.com/c.jpg']);
  });
});

describe('checkSite: share images', () => {
  test('an own-host og:image with no exported file is a missing image; other hosts are skipped', () => {
    const dir = makeSite({
      'index.html': page(
        '',
        `<meta property="og:image" content="https://site.test/arts/cover.jpg"/>
         <meta name="twitter:image" content="https://site.test/arts/cover.jpg"/>`,
      ),
      'ok/index.html': page(
        '',
        `<meta property="og:image" content="https://site.test/og/ok.png"/>
         <meta name="twitter:image" content="https://cdn.example.com/arts/cover.jpg"/>`,
      ),
      'og/ok.png': 'png',
    });
    expect(checkSite(dir, { siteHost: SITE_HOST }).missingImages).toEqual([
      { page: '/', target: 'https://site.test/arts/cover.jpg' },
    ]);
  });

  test('a page is not an image, though the page exists', () => {
    const dir = makeSite({
      'index.html': page(
        '<img src="/posts/hello/" alt=""><a href="/posts/hello/">the page itself is a fine link</a>',
        `<meta property="og:image" content="https://site.test/posts/hello/"/><meta name="twitter:image" content="https://site.test/about.html"/>
         <meta property="og:image" content="/cover.htm"/><meta property="og:image" content="/cover.HTML"/>`,
      ),
      'posts/hello/index.html': page('hello'),
      'about.html': page('about'),
      'cover.htm': page('a page with an .htm extension'),
      'cover.HTML': page('a page with an upper-case extension'),
    });
    const report = checkSite(dir, { siteHost: SITE_HOST });
    // Document order: the head's share images, then the body's <img>.
    expect(report.missingImages).toEqual([
      { page: '/', target: 'https://site.test/posts/hello/' },
      { page: '/', target: 'https://site.test/about.html' },
      { page: '/', target: '/cover.htm' },
      { page: '/', target: '/cover.HTML' },
      { page: '/', target: '/posts/hello/' },
    ]);
    expect(report.brokenLinks).toEqual([]);
  });
});

describe('checkSite', () => {
  const site = () =>
    makeSite({
      'index.html': page(`
        <a href="/about/">ok</a><a href="/about">ok, no slash</a><a href="/missing/">broken</a>
        <a href="/%E4%B8%AD%E6%96%87/">unicode</a>
        <a href="/about/?collection=x#team">anchor ok</a><a href="/about/#nope">anchor missing</a>
        <a href="https://site.test/about/">own host</a><a href="https://site.test/gone/">own host broken</a>
        <a href="https://example.com/x">external</a><a href="mailto:a@b.c">mail</a>
        <a href="#local">same page</a><a href="#absent">same page missing</a><span id="local"></span>
        <a href="/old/">alias</a><a href="/images/">a directory with no index.html</a>
        <a href="/feed.xml/">a path through a file</a>
        <img src="/images/a.png" alt=""><img src="/images/missing.png" alt="">
        <img src="/images/nextImageExportOptimizer/b-opt-1920.WEBP" alt="">
        <img src="/images/nextImageExportOptimizer/c-opt-640.WEBP" alt="">
        <img src="https://cdn.example.com/x.png" alt="">
        <span class="wikilink wikilink--broken" title="[[nowhere]] not found">nowhere</span>`),
      'about/index.html': page('<h2 id="team">Team</h2>'),
      '中文/index.html': page('中文'),
      'old/index.html': page('<a href="/about/">moved</a>', '<meta http-equiv="refresh" content="0;url=/about/">'),
      'blog/index.html': page('blog'),
      'blog/x/index.html': page('<a href="../">up</a><a href="./y/">down, broken</a>'),
      'feed.xml': '<rss/>',
      'images/a.png': 'png',
      'images/b.jpg': 'jpg',
    });

  test('reports each category once per page and target', () => {
    const report = checkSite(site(), { siteHost: SITE_HOST });
    expect(report.pages).toBe(6);
    // Pages are scanned in sorted file order: blog/x/index.html before index.html.
    expect(report.brokenLinks).toEqual([
      { page: '/blog/x/', target: './y/' },
      { page: '/', target: '/missing/' },
      { page: '/', target: 'https://site.test/gone/' },
      { page: '/', target: '/images/' },
      { page: '/', target: '/feed.xml/' },
    ]);
    expect(report.missingImages).toEqual([
      { page: '/', target: '/images/missing.png' },
      { page: '/', target: '/images/nextImageExportOptimizer/c-opt-640.WEBP' },
    ]);
    expect(report.missingAnchors).toEqual([
      { page: '/', target: '/about/#nope' },
      { page: '/', target: '#absent' },
    ]);
    expect(report.brokenWikilinks).toEqual([{ page: '/', target: '[[nowhere]]' }]);
    expect(report.redirectLinks).toEqual([{ page: '/', target: '/old/' }]);
  });
});

describe('checkSite: iframe embeds', () => {
  test('a local embed is checked like a link; its own page is scanned too', () => {
    const report = checkSite(makeSite({
      'posts/raft/index.html': page(
        '<iframe src="/posts/raft/demos/raft.html"></iframe><iframe src="/posts/raft/demos/gone.html"></iframe>' +
        '<iframe src="https://www.youtube.com/embed/x"></iframe><iframe srcdoc="<p>inline</p>"></iframe>' +
        // srcdoc wins over src, so the fallback src isn't what the frame shows.
        '<iframe src="/posts/raft/demos/fallback.html" srcdoc="<p>inline</p>"></iframe><iframe src="/posts/raft/demos/fallback.html" srcdoc=""></iframe>',
      ),
      'posts/raft/demos/raft.html': page('<a href="./raft.js">source</a><a href="./missing.js">broken</a>'),
      'posts/raft/demos/raft.js': '',
    }), { siteHost: SITE_HOST });
    // Sorted file order: the demo's page comes before the post's.
    expect(report.brokenLinks).toEqual([
      { page: '/posts/raft/demos/raft.html', target: './missing.js' },
      { page: '/posts/raft/', target: '/posts/raft/demos/gone.html' },
    ]);
    expect(report.pages).toBe(2);
  });
});

describe('checkSite: .htm and upper-case .HTML pages', () => {
  test('are scanned like .html pages, and serve as link and anchor targets', () => {
    const dir = makeSite({
      'index.html': page('<a href="/notes.htm#intro">ok</a><a href="/notes.htm#nope">anchor missing</a>'),
      'notes.htm': page('<h2 id="intro">Intro</h2><a href="/gone/">broken</a>'),
      'OLD.HTML': page('<img src="/missing.png" alt="">'),
    });
    const report = checkSite(dir, { siteHost: SITE_HOST });
    expect(report.pages).toBe(3);
    expect(report.brokenLinks).toEqual([{ page: '/notes.htm', target: '/gone/' }]);
    expect(report.missingImages).toEqual([{ page: '/OLD.HTML', target: '/missing.png' }]);
    expect(report.missingAnchors).toEqual([{ page: '/', target: '/notes.htm#nope' }]);
  });
});

describe('checkSite: <base href>', () => {
  test('links and images resolve against the base, on .htm and .html pages alike', () => {
    const dir = makeSite({
      'guide.HTM': page(
        '<a href="intro.htm">ok</a><a href="missing.htm">broken</a><img src="pic.png" alt="">',
        '<base href="/assets/">',
      ),
      'blog/index.html': page(
        '<a href="a/">ok</a><img src="gone.png" alt=""><a href="https://cdn.example.com/x/">external</a>',
        '<base href="https://site.test/docs/">',
      ),
      'cdn/index.html': page('<a href="nowhere/">resolves off-site</a>', '<base href="https://cdn.example.com/">'),
      'assets/intro.htm': page('intro'),
      'assets/pic.png': 'png',
      'docs/a/index.html': page('a'),
    });
    const report = checkSite(dir, { siteHost: SITE_HOST });
    expect(report.brokenLinks).toEqual([{ page: '/guide.HTM', target: 'missing.htm' }]);
    expect(report.missingImages).toEqual([{ page: '/blog/', target: 'gone.png' }]);
  });

  test('an empty or bare "#" href is checked when the base moves it off the page', () => {
    const dir = makeSite({
      'index.html': page('<a href="">reload</a><a href="#">top</a>'),
      'moved/index.html': page('<a href="">empty</a><a href="#">bare</a>', '<base href="/missing/">'),
      'here/index.html': page('<a href="#">top</a>', '<base href="https://site.test/here/">'),
    });
    const report = checkSite(dir, { siteHost: SITE_HOST });
    expect(report.brokenLinks).toEqual([
      { page: '/moved/', target: '' },
      { page: '/moved/', target: '#' },
    ]);
    // Links back to their own page aren't counted as checked.
    expect(report.checkedLinks).toBe(2);
  });

  test('relative URLs under an ftp: base are off-site, not local', () => {
    const dir = makeSite({
      'index.html': page('<a href="intro.txt">manual</a><img src="cover.png" alt="">', '<base href="ftp://files.example.org/manuals/">'),
    });
    const report = checkSite(dir, { siteHost: SITE_HOST });
    expect(report.brokenLinks).toEqual([]);
    expect(report.missingImages).toEqual([]);
    expect(report.checkedLinks).toBe(0);
  });

  test('an image at "#" is its own page, and a page is not an image', () => {
    const dir = makeSite({
      'index.html': page('<img src="#" alt="">'),
      'shared/index.html': page('shared', '<meta property="og:image" content="#">'),
    });
    expect(checkSite(dir, { siteHost: SITE_HOST }).missingImages).toEqual([
      { page: '/', target: '#' },
      { page: '/shared/', target: '#' },
    ]);
  });
});

describe('checkSite: redirect loops', () => {
  test('a link to a stub that redirects to itself is broken, not an alias hop', () => {
    // What a case-insensitive filesystem leaves when /authors/Amytis/ (a
    // legacy stub to /authors/amytis/) overwrites /authors/amytis/.
    const dir = makeSite({
      'index.html': page('<a href="/authors/amytis/">author</a>'),
      'authors/amytis/index.html': page('<a href="#main-content">skip</a>', '<meta http-equiv="refresh" content="0;url=/authors/amytis/">'),
    });
    const report = checkSite(dir, { siteHost: SITE_HOST });
    // Reported where it's linked from, not again for the stub's own skip link.
    expect(report.brokenLinks).toEqual([{ page: '/', target: '/authors/amytis/ (redirects to itself)' }]);
    expect(report.redirectLinks).toEqual([]);
  });
});

describe('shouldFail', () => {
  test('only error mode fails, and only on broken links or missing images', () => {
    const broken = { ...emptyReport(), brokenLinks: [{ page: '/', target: '/x/' }] };
    const image = { ...emptyReport(), missingImages: [{ page: '/', target: '/i.png' }] };
    const soft = {
      ...emptyReport(),
      brokenWikilinks: [{ page: '/', target: '[[x]]' }],
      missingAnchors: [{ page: '/', target: '#a' }],
      redirectLinks: [{ page: '/', target: '/old/' }],
    };
    expect(shouldFail(broken, 'error')).toBe(true);
    expect(shouldFail(image, 'error')).toBe(true);
    expect(shouldFail(soft, 'error')).toBe(false);
    expect(shouldFail(broken, 'warn')).toBe(false);
    expect(shouldFail(broken, 'off')).toBe(false);
  });
});

describe('formatReport', () => {
  test('a clean site says so', () => {
    expect(formatReport(emptyReport())).toBe('[links] checked 1 internal links on 1 pages\n[links] no problems found');
  });

  test('summarizes per category, names the source file, and caps the detail lines', () => {
    const report = {
      ...emptyReport(),
      brokenLinks: [
        { page: '/a/', target: '/x/' },
        { page: '/a/', target: '/y/' },
        { page: '/b/', target: '/x/' },
      ],
    };
    const full = formatReport(report, { sources: new Map([['/a/', 'content/posts/a.mdx']]) });
    expect(full).toContain('[links] 3 broken links on 2 pages');
    expect(full).toContain('  broken link: content/posts/a.mdx (/a/)\n    → /x/\n    → /y/');
    expect(full).toContain('  broken link: /b/\n    → /x/');

    const capped = formatReport(report, { limit: 2 });
    expect(capped).toContain('… 3 more lines; run `bun run check-links --all` for the full list');
    expect(capped).not.toContain('/b/');
  });
});
