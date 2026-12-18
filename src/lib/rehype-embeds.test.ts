import { describe, expect, test } from 'bun:test';
import { unified } from 'unified';
import rehypeParse from 'rehype-parse';
import rehypeStringify from 'rehype-stringify';
import rehypeEmbeds, { classifyEmbedSizing, isLocalEmbedSrc, type RehypeEmbedsOptions } from './rehype-embeds';
import {
  EMBED_CAPTION,
  EMBED_FRAME,
  EMBED_FRAME_AUTHORED,
  EMBED_FRAME_BARE,
  EMBED_FRAME_LOCAL,
  EMBED_OPEN,
  EMBED_PRINT_NOTE,
} from './ui-classes';

const labels: RehypeEmbedsOptions['labels'] = {
  open: 'Open in new tab',
  printNote: (url) => `Interactive demo: ${url}`,
  feedLink: (title) => `Open the interactive demo: ${title}`,
};

function run(html: string, options: Partial<RehypeEmbedsOptions> = {}): string {
  return String(
    unified()
      .use(rehypeParse, { fragment: true })
      .use(rehypeEmbeds, { labels, siteUrl: 'https://site.test', ...options })
      .use(rehypeStringify)
      .processSync(html),
  );
}

const openLink = (href: string) =>
  `<span data-pagefind-ignore="" class="${EMBED_OPEN}"><a href="${href}" target="_blank" rel="noopener" data-embed-open="">Open in new tab</a></span>`;
const printNote = (url: string) =>
  `<p data-embed-print="" data-pagefind-ignore="" class="${EMBED_PRINT_NOTE}">Interactive demo: ${url}</p>`;

describe('classifyEmbedSizing', () => {
  test('width and height set a ratio, height alone a fixed height, neither the 16:9 default', () => {
    expect(classifyEmbedSizing({ width: 800, height: 600 })).toEqual({ kind: 'ratio', ratio: '800 / 600' });
    expect(classifyEmbedSizing({ width: '560px', height: '315' })).toEqual({ kind: 'ratio', ratio: '560 / 315' });
    expect(classifyEmbedSizing({ height: 480 })).toEqual({ kind: 'height', height: 480 });
    expect(classifyEmbedSizing({ width: '100%', height: '152' })).toEqual({ kind: 'height', height: 152 });
    expect(classifyEmbedSizing({ height: '175px' })).toEqual({ kind: 'height', height: 175 });
    expect(classifyEmbedSizing({})).toEqual({ kind: 'default' });
    expect(classifyEmbedSizing({ width: 800 })).toEqual({ kind: 'default' });
    expect(classifyEmbedSizing({ height: 'auto' })).toEqual({ kind: 'default' });
    expect(classifyEmbedSizing({ height: 0 })).toEqual({ kind: 'default' });
  });

  test('an inline style means the author sized it', () => {
    expect(classifyEmbedSizing({ style: 'width:100%;height:300px', height: 480 })).toEqual({ kind: 'authored' });
    expect(classifyEmbedSizing({ style: '  ', height: 480 })).toEqual({ kind: 'height', height: 480 });
  });
});

describe('isLocalEmbedSrc', () => {
  test('relative and site-absolute paths, and absolute URLs on the site, are local', () => {
    expect(isLocalEmbedSrc('./demo.html')).toBe(true);
    expect(isLocalEmbedSrc('demos/a.html')).toBe(true);
    expect(isLocalEmbedSrc('/posts/x/demo.html')).toBe(true);
    expect(isLocalEmbedSrc('https://site.test/posts/x/demo.html', 'https://site.test')).toBe(true);
  });

  test('an absolute URL on the site matches whatever its case or default port', () => {
    expect(isLocalEmbedSrc('HTTPS://SITE.TEST/demos/a.html', 'https://site.test')).toBe(true);
    expect(isLocalEmbedSrc('https://site.test:443/demos/a.html', 'https://site.test')).toBe(true);
    expect(isLocalEmbedSrc('https://site.test:8443/demos/a.html', 'https://site.test')).toBe(false);
    expect(isLocalEmbedSrc('http://site.test/demos/a.html', 'https://site.test')).toBe(false);
  });

  test('a site with a base path owns only the URLs inside it', () => {
    expect(isLocalEmbedSrc('https://user.github.io/blog/demos/a.html', 'https://user.github.io/blog')).toBe(true);
    expect(isLocalEmbedSrc('https://user.github.io/blog', 'https://user.github.io/blog/')).toBe(true);
    expect(isLocalEmbedSrc('https://user.github.io/blogger/a.html', 'https://user.github.io/blog')).toBe(false);
    expect(isLocalEmbedSrc('https://user.github.io/other/a.html', 'https://user.github.io/blog')).toBe(false);
  });

  test('the whitespace browsers strip around a URL does not make it local', () => {
    expect(isLocalEmbedSrc(' https://example.com/embed ')).toBe(false);
    expect(isLocalEmbedSrc('\n//player.bilibili.com/player.html')).toBe(false);
    expect(isLocalEmbedSrc('  ./demo.html ')).toBe(true);
    expect(isLocalEmbedSrc('   ')).toBe(false);
  });

  test('other hosts, schemes and empty values are not', () => {
    expect(isLocalEmbedSrc('https://www.youtube.com/embed/x', 'https://site.test')).toBe(false);
    expect(isLocalEmbedSrc('https://site.test.evil/x', 'https://site.test')).toBe(false);
    expect(isLocalEmbedSrc('//player.bilibili.com/player.html')).toBe(false);
    expect(isLocalEmbedSrc('about:blank')).toBe(false);
    expect(isLocalEmbedSrc('data:text/html,hi')).toBe(false);
    expect(isLocalEmbedSrc('')).toBe(false);
    expect(isLocalEmbedSrc('#x')).toBe(false);
    expect(isLocalEmbedSrc(undefined)).toBe(false);
  });
});

describe('rehypeEmbeds (page)', () => {
  test('a local embed in a figure: framed, print note, caption row ending in the open link', () => {
    const html = run(
      '<figure><iframe src="/posts/raft/demos/raft.html" height="480" title="Raft"></iframe><figcaption>Click a <code>node</code>.</figcaption></figure>',
    );
    expect(html).toBe(
      '<figure data-embed="">' +
        `<div data-embed-frame="" class="${EMBED_FRAME_LOCAL}"><iframe src="/posts/raft/demos/raft.html" title="Raft" data-embed-sizing="height" data-embed-height="480"></iframe></div>` +
        printNote('https://site.test/posts/raft/demos/raft.html') +
        `<figcaption class="${EMBED_CAPTION}"><div>Click a <code>node</code>.</div>${openLink('/posts/raft/demos/raft.html')}</figcaption>` +
        '</figure>',
    );
  });

  test('a bare local iframe gets a figure of its own, with only the open link as caption', () => {
    const html = run('<iframe src="/posts/x/demo.html" width="800" height="600"></iframe>');
    expect(html).toBe(
      '<figure data-embed="">' +
        `<div data-embed-frame="" class="${EMBED_FRAME_LOCAL}"><iframe src="/posts/x/demo.html" title="demo.html" data-embed-sizing="ratio" data-embed-ratio="800 / 600"></iframe></div>` +
        printNote('https://site.test/posts/x/demo.html') +
        `<figcaption class="${EMBED_CAPTION}">${openLink('/posts/x/demo.html')}</figcaption>` +
        '</figure>',
    );
  });

  test('a missing title falls back to the caption text, then the file name', () => {
    expect(run('<figure><iframe src="/a/raft%20sim.html"></iframe><figcaption>  Leader\n election </figcaption></figure>'))
      .toContain('title="Leader election"');
    expect(run('<iframe src="/a/raft%20sim.html?v=2#start"></iframe>')).toContain('title="raft sim.html"');
    // An external embed only borrows a caption; a file name says nothing there.
    expect(run('<iframe src="https://www.youtube.com/embed/x"></iframe>')).not.toContain('title=');
    expect(run('<figure><iframe src="https://www.youtube.com/embed/x"></iframe><figcaption>Talk</figcaption></figure>'))
      .toContain('title="Talk"');
  });

  test('data-autoheight is kept for the runtime', () => {
    expect(run('<iframe src="/a/demo.html" height="480" data-autoheight></iframe>'))
      .toContain('<iframe src="/a/demo.html" data-autoheight="" title="demo.html" data-embed-sizing="height" data-embed-height="480">');
  });

  test('an authored style keeps the iframe as written; a local one still gets the figure', () => {
    const external = '<iframe src="https://open.spotify.com/embed/x" style="border-radius:12px" width="100%" height="152"></iframe>';
    expect(run(external)).toBe(external.replace('></iframe>', ' data-embed-sizing="authored"></iframe>'));
    const local = run('<iframe src="/a/demo.html" style="height:300px" width="100%" height="300" title="Demo"></iframe>');
    expect(local).toContain(`<div data-embed-frame="" class="${EMBED_FRAME_AUTHORED}"><iframe src="/a/demo.html" style="height:300px" width="100%" height="300" title="Demo" data-embed-sizing="authored"></iframe></div>`);
    expect(local).toContain(openLink('/a/demo.html'));
  });

  test('an external embed is only framed and sized', () => {
    expect(run('<iframe src="https://www.youtube.com/embed/x" width="560" height="315" title="Talk"></iframe>')).toBe(
      `<div data-embed-frame="" class="${EMBED_FRAME_BARE}"><iframe src="https://www.youtube.com/embed/x" title="Talk" data-embed-sizing="ratio" data-embed-ratio="560 / 315"></iframe></div>`,
    );
    expect(run('<figure><iframe src="https://www.youtube.com/embed/x" title="Talk"></iframe><figcaption>Talk</figcaption></figure>')).toBe(
      `<figure><div data-embed-frame="" class="${EMBED_FRAME}"><iframe src="https://www.youtube.com/embed/x" title="Talk" data-embed-sizing="default"></iframe></div><figcaption>Talk</figcaption></figure>`,
    );
  });

  test('a padded external src stays external; a padded local one links without the padding', () => {
    expect(run('<iframe src=" https://example.com/embed "></iframe>')).not.toContain('data-embed-open');
    expect(run('<iframe src=" https://example.com/embed "></iframe>', { feed: true }))
      .toBe('<iframe src=" https://example.com/embed "></iframe>');
    const html = run('<iframe src="  ./demo.html "></iframe>');
    expect(html).toContain(openLink('./demo.html'));
    expect(html).toContain('title="demo.html"');
  });

  test('a relative src left unresolved still counts as local and prints as written', () => {
    const html = run('<iframe src="./demo.html"></iframe>');
    expect(html).toContain(printNote('./demo.html'));
    expect(html).toContain(openLink('./demo.html'));
  });

  test('two local embeds in one figure share one caption row', () => {
    const html = run('<figure><iframe src="/a/one.html"></iframe><iframe src="/a/two.html"></iframe><figcaption>Pair</figcaption></figure>');
    expect(html.match(/data-embed-frame/g)).toHaveLength(2);
    expect(html.match(/data-embed-open/g)).toHaveLength(1);
    expect(html).toContain(openLink('/a/one.html'));
  });

  test('a sandboxed demo is never linked to: no open link, no printed URL', () => {
    // Opened on its own, the page would run at the site's origin without the
    // sandbox; the figure still mounts the runtime for the theme message.
    for (const sandbox of ['sandbox', 'sandbox="allow-scripts"']) {
      const bare = run(`<iframe src="/a/demo.html" ${sandbox} title="Demo"></iframe>`);
      expect(bare).toStartWith('<figure data-embed="">');
      expect(bare).toContain(`<div data-embed-frame="" class="${EMBED_FRAME_LOCAL}">`);
      expect(bare).not.toContain('data-embed-open');
      expect(bare).not.toContain('data-embed-print');
      expect(bare).not.toContain('<figcaption');
    }
    expect(run('<figure><iframe src="/a/demo.html" sandbox="allow-scripts"></iframe><figcaption>Untrusted</figcaption></figure>'))
      .toBe(`<figure data-embed=""><div data-embed-frame="" class="${EMBED_FRAME_LOCAL}"><iframe src="/a/demo.html" sandbox="allow-scripts" title="Untrusted" data-embed-sizing="default"></iframe></div><figcaption>Untrusted</figcaption></figure>`);
  });

  test('a figure links only its unsandboxed demo', () => {
    const html = run('<figure><iframe src="/a/untrusted.html" sandbox></iframe><iframe src="/a/mine.html"></iframe><figcaption>Pair</figcaption></figure>');
    expect(html.match(/data-embed-open/g)).toHaveLength(1);
    expect(html).toContain(openLink('/a/mine.html'));
    expect(html).not.toContain('Interactive demo: https://site.test/a/untrusted.html');
  });

  test('a demo wrapped in other markup inside a figure still belongs to that figure', () => {
    const html = run('<figure><div class="wide"><iframe src="/a/demo.html"></iframe></div><figcaption>Leader election</figcaption></figure>');
    expect(html).toBe(
      '<figure data-embed="">' +
        '<div class="wide">' +
        `<div data-embed-frame="" class="${EMBED_FRAME_LOCAL}"><iframe src="/a/demo.html" title="Leader election" data-embed-sizing="default"></iframe></div>` +
        printNote('https://site.test/a/demo.html') +
        '</div>' +
        `<figcaption class="${EMBED_CAPTION}"><div>Leader election</div>${openLink('/a/demo.html')}</figcaption>` +
        '</figure>',
    );
    // An external embed wrapped the same way is framed as part of the figure, without the bare margin.
    expect(run('<figure><div><iframe src="https://www.youtube.com/embed/x"></iframe></div><figcaption>Talk</figcaption></figure>'))
      .toContain(`<div><div data-embed-frame="" class="${EMBED_FRAME}"><iframe src="https://www.youtube.com/embed/x" title="Talk"`);
  });

  test('an iframe showing srcdoc is no local demo: its src page is never shown', () => {
    for (const srcdoc of ['srcdoc="<p>inline</p>"', 'srcdoc=""']) {
      const html = run(`<iframe src="/a/demo.html" ${srcdoc}></iframe>`);
      expect(html).toStartWith(`<div data-embed-frame="" class="${EMBED_FRAME_BARE}">`);
      expect(html).not.toContain('data-embed-open');
      expect(html).not.toContain('data-embed-print');
      expect(html).not.toContain('title=');
    }
  });

  test('a nested figure owns its own demo', () => {
    const html = run('<figure><figure><iframe src="/a/inner.html"></iframe><figcaption>Inner</figcaption></figure><figcaption>Outer</figcaption></figure>');
    expect(html).toStartWith('<figure><figure data-embed="">');
    expect(html).toContain('title="Inner"');
    expect(html).toContain('<figcaption>Outer</figcaption></figure>');
  });

  test('embeds nested in other markup are found', () => {
    expect(run('<div class="grid"><iframe src="/a/demo.html"></iframe></div>')).toContain('<div class="grid"><figure data-embed="">');
  });
});

describe('rehypeEmbeds (feed)', () => {
  test('a local embed becomes a link to it; the caption stays', () => {
    expect(run(
      '<figure><iframe src="https://site.test/posts/raft/demo.html" title="Raft"></iframe><figcaption>Click a node.</figcaption></figure>',
      { feed: true },
    )).toBe(
      '<figure><p><a href="https://site.test/posts/raft/demo.html">Open the interactive demo: Raft</a></p><figcaption>Click a node.</figcaption></figure>',
    );
    expect(run('<iframe src="https://site.test/a/demo.html"></iframe>', { feed: true }))
      .toBe('<p><a href="https://site.test/a/demo.html">Open the interactive demo: demo.html</a></p>');
  });

  test('a sandboxed local demo stays an iframe, not a link that would drop its sandbox', () => {
    const html = '<iframe src="https://site.test/a/demo.html" sandbox="allow-scripts" title="Demo"></iframe>';
    expect(run(html, { feed: true })).toBe(html);
  });

  test('a demo wrapped inside a figure takes the figure\'s caption as its link title', () => {
    expect(run('<figure><div><iframe src="https://site.test/a/demo.html"></iframe></div><figcaption>Leader election</figcaption></figure>', { feed: true }))
      .toBe('<figure><div><p><a href="https://site.test/a/demo.html">Open the interactive demo: Leader election</a></p></div><figcaption>Leader election</figcaption></figure>');
  });

  test('an iframe showing srcdoc stays an iframe, not a link to its fallback src', () => {
    const html = '<iframe src="https://site.test/a/demo.html" srcdoc="<p>inline</p>"></iframe>';
    expect(run(html, { feed: true })).toBe(html);
  });

  test('external iframes pass through unchanged', () => {
    const html = '<iframe src="https://www.youtube.com/embed/x" width="560" height="315" title="Talk"></iframe>';
    expect(run(html, { feed: true })).toBe(html);
  });
});
