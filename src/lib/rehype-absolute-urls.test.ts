import { describe, expect, test } from 'bun:test';
import { unified } from 'unified';
import rehypeParse from 'rehype-parse';
import rehypeStringify from 'rehype-stringify';
import rehypeAbsoluteUrls, { type AbsoluteUrlsOptions } from './rehype-absolute-urls';

const base: AbsoluteUrlsOptions = {
  pageUrl: 'https://site.test/series-x/my-post/',
  siteUrl: 'https://site.test',
  imageBaseSlug: 'posts/my-post',
};

function run(html: string, options: AbsoluteUrlsOptions = base): string {
  return String(
    unified().use(rehypeParse, { fragment: true }).use(rehypeAbsoluteUrls, options).use(rehypeStringify).processSync(html),
  );
}

describe('rehypeAbsoluteUrls', () => {
  test('co-located images resolve against the asset base, not the page URL', () => {
    expect(run('<img src="./a.png">')).toBe('<img src="https://site.test/posts/my-post/a.png">');
    expect(run('<img src="a.png">')).toBe('<img src="https://site.test/posts/my-post/a.png">');
    expect(run('<img src="/images/a.png">')).toBe('<img src="https://site.test/images/a.png">');
  });

  test('applies the CDN prefix to local images', () => {
    expect(run('<img src="./a.png">', { ...base, cdnBaseUrl: 'https://cdn.test/' }))
      .toBe('<img src="https://cdn.test/posts/my-post/a.png">');
  });

  test('links resolve against the page URL', () => {
    expect(run('<a href="../other/">x</a>')).toBe('<a href="https://site.test/series-x/other/">x</a>');
    expect(run('<a href="/tags/a/">x</a>')).toBe('<a href="https://site.test/tags/a/">x</a>');
  });

  test('co-located media and posters resolve against the asset base, as on the page', () => {
    expect(run('<video poster="p.jpg" src="./v.mp4"></video>'))
      .toBe('<video poster="https://site.test/posts/my-post/p.jpg" src="https://site.test/posts/my-post/v.mp4"></video>');
    expect(run('<audio><source src="a.ogg"><track src="./a.vtt"></audio>'))
      .toBe('<audio><source src="https://site.test/posts/my-post/a.ogg"><track src="https://site.test/posts/my-post/a.vtt"></audio>');
  });

  test('a co-located embedded page resolves against the asset base, without the CDN prefix', () => {
    expect(run('<iframe src="./demos/a.html"></iframe>', { ...base, cdnBaseUrl: 'https://cdn.test' }))
      .toBe('<iframe src="https://site.test/posts/my-post/demos/a.html"></iframe>');
  });

  test('the CDN prefix applies to posters but not to media files', () => {
    expect(run('<video poster="p.jpg" src="v.mp4"></video>', { ...base, cdnBaseUrl: 'https://cdn.test' }))
      .toBe('<video poster="https://cdn.test/posts/my-post/p.jpg" src="https://site.test/posts/my-post/v.mp4"></video>');
  });

  test('media keep their query or fragment as written', () => {
    expect(run('<video src="/media/clip.mp4?token=ab//cd"></video>')).toBe('<video src="https://site.test/media/clip.mp4?token=ab//cd"></video>');
    expect(run('<video src="./v.mp4?sig=a/../b#t=5"></video>')).toBe('<video src="https://site.test/posts/my-post/v.mp4?sig=a/../b#t=5"></video>');
  });

  test('media paths that escape the asset base fall back to the page URL', () => {
    expect(run('<video src="../other/v.mp4"></video>')).toBe('<video src="https://site.test/series-x/other/v.mp4"></video>');
  });

  test('a whitespace-only URL stays empty instead of pointing at the page', () => {
    expect(run('<iframe src="   "></iframe>')).toBe('<iframe src=""></iframe>');
    expect(run('<a href=" \n ">x</a>')).toBe('<a href="">x</a>');
    expect(run('<a href="">x</a>')).toBe('<a href="">x</a>');
  });

  test('padded URLs resolve as a browser reads them', () => {
    expect(run('<a href=" https://x.test/a ">x</a>')).toBe('<a href="https://x.test/a">x</a>');
    expect(run('<a href=" ../other/ ">x</a>')).toBe('<a href="https://site.test/series-x/other/">x</a>');
  });

  test('keeps external image URLs whatever the scheme case', () => {
    expect(run('<img src="HTTPS://example.test/a.png">')).toBe('<img src="HTTPS://example.test/a.png">');
  });

  test('leaves absolute, protocol-relative, scheme and fragment URLs alone', () => {
    const html = '<a href="https://x.test/">a</a><a href="mailto:a@b.test">b</a><a href="#top">c</a><img src="//cdn.test/a.png">';
    expect(run(html)).toBe(html);
  });

  test('image srcset candidates resolve against the asset base, keeping descriptors', () => {
    expect(run('<img src="a.png" srcset="a.png 1x, /b.png 2x">'))
      .toBe('<img src="https://site.test/posts/my-post/a.png" srcset="https://site.test/posts/my-post/a.png 1x, https://site.test/b.png 2x">');
    expect(run('<picture><source srcset="./a.webp 1x"></picture>'))
      .toBe('<picture><source srcset="https://site.test/posts/my-post/a.webp 1x"></picture>');
  });

  test('never touches text that only looks like an attribute', () => {
    expect(run('<pre><code>&lt;img src="x.png"&gt;</code></pre>')).toBe('<pre><code>&#x3C;img src="x.png"></code></pre>');
  });
});
