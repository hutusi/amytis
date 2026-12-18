import { describe, expect, test } from 'bun:test';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { getPostBySlug } from '@/lib/content/posts';
import { markdownToHtml } from '@/lib/markdown-to-html';
import { renderAsync } from '@/test-utils/render';

const FLOW = [
  'Talk recording and a clip:',
  '',
  '<iframe src="https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&autoplay=0" title="Talk" allowfullscreen></iframe>',
  '',
  '<video poster="./clip.jpg"><source src="./clip.mp4" type="video/mp4"></video>',
  '',
  '<audio src="./episode.mp3"></audio>',
].join('\n');

describe('Integration: video and audio embeds', () => {
  test('an iframe embed without a size renders lazy, full width and 16:9', async () => {
    const html = await renderAsync(MarkdownRenderer({ content: FLOW, slug: 'flows/2026/11/16' }));
    expect(html).toMatch(/<div data-embed-frame="" class="[^"]*rounded-lg[^"]*"><iframe loading="lazy" src="https:\/\/player\.bilibili\.com\/player\.html\?bvid=BV1xx411c7mD&amp;autoplay=0"[^>]*class="block w-full border-0 aspect-video"/);
  });

  test('width and height keep their ratio; a height alone stays fixed', async () => {
    const html = await renderAsync(MarkdownRenderer({
      content: [
        '<iframe src="https://www.youtube.com/embed/x" width="560" height="315" title="Talk"></iframe>',
        '',
        '<iframe src="https://open.spotify.com/embed/episode/x" width="100%" height="152" title="Episode"></iframe>',
      ].join('\n'),
    }));
    expect(html).toContain('<iframe loading="lazy" src="https://www.youtube.com/embed/x" title="Talk" data-embed-sizing="ratio" data-embed-ratio="560 / 315" class="block w-full border-0" style="aspect-ratio:560 / 315"></iframe>');
    expect(html).toContain('<iframe loading="lazy" src="https://open.spotify.com/embed/episode/x" title="Episode" data-embed-sizing="height" data-embed-height="152" class="block w-full border-0" style="height:152px"></iframe>');
  });

  // The flow stream renders every entry on /flows/, so a relative path
  // left as written would resolve to /flows/clip.mp4 there.
  test('co-located media resolve to the entry folder, on its page and in the flow stream', async () => {
    for (const headingIdPrefix of [undefined, 'f-2026-11-16-']) {
      const html = await renderAsync(MarkdownRenderer({ content: FLOW, slug: 'flows/2026/11/16', headingIdPrefix }));
      expect(html).toContain('poster="/flows/2026/11/16/clip.jpg"');
      expect(html).toContain('<source src="/flows/2026/11/16/clip.mp4" type="video/mp4"/>');
      expect(html).toContain('<audio src="/flows/2026/11/16/episode.mp3"');
    }
  });

  // Only block tags (div, iframe, source…) may span lines as raw HTML; a
  // <video>/<audio> opening tag whose `>` sits on its own line falls apart
  // into text and an empty blockquote.
  test('the showcase post renders its HTML5 video and audio players', async () => {
    const post = getPostBySlug('multimedia-showcase');
    expect(post).not.toBeNull();
    const html = await renderAsync(MarkdownRenderer({ content: post!.content, slug: post!.imageBaseSlug }));
    expect(html).toMatch(/<video [^>]*poster="https:\/\/peach\.blender\.org\/[^"]*"[^>]*>\s*<source src="https:\/\/commondatastorage/);
    expect(html).toMatch(/<audio [^>]*>\s*<source src="https:\/\/www\.soundhelix\.com/);
    expect(html).not.toMatch(/<p>&lt;(video|audio)\b/);
  });

  // A demo next to the post, written as a plain HTML figure (docs/EMBEDS.md).
  const DEMO = [
    '<figure>',
    '  <iframe src="./demos/raft.html" height="480" title="Raft leader election"></iframe>',
    '  <figcaption>Click a node to kill it.</figcaption>',
    '</figure>',
  ].join('\n');

  test('a co-located demo renders as a figure with its caption row and open link', async () => {
    for (const headingIdPrefix of [undefined, 'f-2026-11-16-']) {
      const html = await renderAsync(MarkdownRenderer({ content: DEMO, slug: 'posts/raft', headingIdPrefix }));
      expect(html).toContain('<figure data-embed="">');
      // EmbedControls renders nothing on the server; the runtime mounts after hydration.
      expect(html).not.toContain('data-embed-runtime');
      expect(html).toContain('<iframe loading="lazy" src="/posts/raft/demos/raft.html" title="Raft leader election" data-embed-sizing="height" data-embed-height="480" class="block w-full border-0" style="height:480px"></iframe>');
      expect(html).toMatch(/<figcaption class="[^"]*"><div>Click a node to kill it\.<\/div><span data-pagefind-ignore="" class="[^"]*print:hidden[^"]*"><a data-embed-open="" href="\/posts\/raft\/demos\/raft\.html" target="_blank" rel="noopener" class="[^"]*">Open in new tab<\/a><\/span><\/figcaption>/);
      expect(html).toMatch(/<p data-embed-print="" data-pagefind-ignore="" class="hidden print:block">Interactive demo: https?:\/\/[^<]+\/posts\/raft\/demos\/raft\.html<\/p>/);
    }
  });

  test('the demo\'s labels follow the content locale', async () => {
    const html = await renderAsync(MarkdownRenderer({ content: DEMO, slug: 'zh/posts/raft', locale: 'zh' }));
    expect(html).toContain('>在新标签页打开</a>');
    expect(html).toContain('交互演示：');
  });

  test('a feed item links to the demo at the asset base instead of embedding it', () => {
    const html = markdownToHtml(DEMO, {
      absoluteUrls: { pageUrl: 'https://site.test/series-x/raft/', siteUrl: 'https://site.test', imageBaseSlug: 'posts/raft' },
    });
    expect(html).not.toContain('<iframe');
    expect(html).toContain('<a href="https://site.test/posts/raft/demos/raft.html">Open the interactive demo: Raft leader election</a>');
    expect(html).toContain('<figcaption>Click a node to kill it.</figcaption>');
  });

  // Browsers strip the whitespace around a URL attribute, so a padded
  // external URL is still external: it must not resolve as a co-located file.
  const PADDED = '<iframe src=" https://example.com/embed " title="Padded"></iframe>';

  test('a padded external iframe src stays external on the page', async () => {
    const html = await renderAsync(MarkdownRenderer({ content: PADDED, slug: 'posts/demo' }));
    expect(html).not.toContain('/posts/demo/');
    expect(html).not.toContain('data-embed-open');
    // react-markdown drops a URL with a leading space as an unknown scheme;
    // stripped like a browser strips it, the embed keeps its src.
    expect(html).toContain('src="https://example.com/embed"');
  });

  test('a padded external iframe src stays external in a feed', () => {
    const html = markdownToHtml(PADDED, {
      absoluteUrls: { pageUrl: 'https://site.test/posts/demo/', siteUrl: 'https://site.test', imageBaseSlug: 'posts/demo' },
    });
    expect(html).toContain('<iframe src="https://example.com/embed" title="Padded"></iframe>');
    expect(html).not.toContain('interactive demo');
  });

  test('a whitespace-only iframe src in a feed is no demo link back to the article', () => {
    const html = markdownToHtml('<iframe src="   " title="Blank"></iframe>', {
      absoluteUrls: { pageUrl: 'https://site.test/posts/demo/', siteUrl: 'https://site.test', imageBaseSlug: 'posts/demo' },
    });
    expect(html).toBe('<iframe src="" title="Blank"></iframe>');
  });

  test('the showcase\'s styled podcast players keep their authored height', async () => {
    const post = getPostBySlug('multimedia-showcase');
    const html = await renderAsync(MarkdownRenderer({ content: post!.content, slug: post!.imageBaseSlug }));
    expect(html).toMatch(/<iframe loading="lazy" src="https:\/\/open\.spotify\.com\/embed\/episode\/[^"]*"[^>]*data-embed-sizing="authored" width="100%" height="152"/);
  });

  test('feed items point co-located media at the asset base, not the page URL', () => {
    const html = markdownToHtml(FLOW, {
      absoluteUrls: { pageUrl: 'https://site.test/series-x/talk/', siteUrl: 'https://site.test', imageBaseSlug: 'posts/talk' },
    });
    expect(html).toContain('poster="https://site.test/posts/talk/clip.jpg"');
    expect(html).toContain('<source src="https://site.test/posts/talk/clip.mp4" type="video/mp4">');
    expect(html).toContain('<audio src="https://site.test/posts/talk/episode.mp3">');
    expect(html).toContain('src="https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&#x26;autoplay=0"');
  });
});
