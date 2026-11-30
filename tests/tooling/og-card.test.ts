import fs from 'node:fs';
import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { isOgEmoji, missingOgGlyphs, OG_ACCENTS, renderOgCard, titleFontSize, warnMissingOgGlyphs } from '@/lib/og-card';

/** PNG signature plus the IHDR width and height. */
async function pngInfo(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const view = new DataView(bytes.buffer);
  return {
    signature: Buffer.from(bytes.subarray(0, 8)).toString('hex'),
    width: view.getUint32(16),
    height: view.getUint32(20),
  };
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('share card rendering', () => {
  test.each([
    ['an English card', { locale: 'en', title: 'Code Block Features Showcase', date: '2026-05-25', authors: ['Amytis Team'] }],
    ['a Chinese card', { locale: 'zh', title: '中文原创示例文章', kicker: '数字花园', authors: ['John Hu'] }],
  ])('renders %s as a 1200×630 PNG', async (_label, card) => {
    const response = renderOgCard(card);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(await pngInfo(response)).toEqual({ signature: '89504e470d0a1a0a', width: 1200, height: 630 });
  });

  test('bundled fonts cover Latin and common Chinese, so rendering never downloads a font', async () => {
    // next/og fetches any glyph its fonts lack from Google Fonts. Its own
    // wasm loads through fetch() of a data: URL, which passes through.
    const fetched: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('data:')) return realFetch(input, init);
      fetched.push(url);
      throw new Error('no network in tests');
    }) as typeof fetch;
    await renderOgCard({
      locale: 'zh',
      title: 'Mixed 中英文标题：从 Pages Router 迁移到 App Router，“引号”与《书名》',
      kicker: '笔记 · Notes',
      date: '2026-10-21',
      authors: ['胡同', 'Alice'],
    }).arrayBuffer();
    expect(fetched).toEqual([]);
  });
});

describe('missing glyphs', () => {
  test('none on a mixed Chinese and English card', () => {
    const card = {
      locale: 'zh',
      title: 'Mixed 中英文标题：从 Pages Router 迁移到 App Router，“引号”与《书名》',
      kicker: '笔记 · Notes',
      date: '2026-10-21',
      authors: ['胡同', 'Alice'],
    };
    expect(missingOgGlyphs(card)).toEqual([]);
  });

  // Tests that expect a character to be missing use scripts the upstream Noto
  // Serif SC lacks (Georgian, Armenian, Hebrew, Thai), so no rebuild of the
  // fonts from a site's own content can make them pass by accident or fail.

  test('names what no bundled font draws, wherever the card draws it, once each', () => {
    const card = { locale: 'en', title: 'ქუდი ქ 🙂', kicker: 'Series', authors: ['א'] };
    expect(missingOgGlyphs(card)).toEqual(['ქ', 'უ', 'დ', 'ი', '🙂', 'א']);
  });

  test('skips only the whitespace Satori skips: a tab and a newline', () => {
    expect(missingOgGlyphs({ locale: 'en', title: 'Card', authors: ['A\tB\nC', 'D\u1680E\fF'] })).toEqual([
      '\u1680',
      '\f',
    ]);
  });

  test('judges whole graphemes, as Satori does: a covered heart plus a variation selector is missing', () => {
    expect(missingOgGlyphs({ locale: 'en', title: 'I ❤️ it, 1️⃣ 👍🏽', authors: [] })).toEqual(['❤️', '1️⃣', '👍🏽']);
    expect(missingOgGlyphs({ locale: 'en', title: 'I ❤ it, 1 ™', authors: [] })).toEqual([]);
  });

  test('takes a grapheme from one family, as Satori does, not from the union of them', () => {
    // Inter has no combining marks; Baskerville has U+0301. q́ has no precomposed form.
    expect(missingOgGlyphs({ locale: 'en', title: 'Card', authors: ['q\u0301'] })).toEqual(['q\u0301']);
    expect(missingOgGlyphs({ locale: 'en', title: 'q\u0301', authors: [] })).toEqual([]);
  });

  test('checks NFC text, which is what the card draws: a decomposed é is the precomposed glyph', () => {
    expect(missingOgGlyphs({ locale: 'en', title: 'Card', authors: ['Jose\u0301'] })).toEqual([]);
  });

  test.each([
    ['plain text', { title: 'Plain English · 2026' }, false],
    ['common and rare hanzi', { title: '中文标题 昇腾' }, false],
    ['a heart with a variation selector', { title: 'I ❤️ it' }, true],
    ['a keycap', { title: 'Keycap 3️⃣' }, true],
    ['a plain emoji', { title: 'Party 🎉' }, true],
    ['a flag', { title: 'Flag 🇯🇵' }, true],
    ['Thai', { title: 'ภาษาไทย' }, true],
    ['Armenian', { title: 'Հայերեն' }, true],
    ['an Ogham space mark in an author', { authors: ['A\u1680B'] }, true],
    ['a form feed in an author', { authors: ['A\fB'] }, true],
    ['a tab in an author', { authors: ['A\tB'] }, false],
    ['a decomposed accent in an author', { authors: ['Jose\u0301'] }, false],
    ['a mark Inter lacks, on a letter in an author', { authors: ['q\u0303'] }, true],
    ['the same mark in a title, where Baskerville has both', { title: 'q\u0303' }, false],
  ])('agrees with what next/og downloads: %s', async (_label, fields, downloads) => {
    // Each sample uses its own emoji: next/og caches an emoji it fetched.
    const fetched: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('data:')) return realFetch(input, init);
      fetched.push(url);
      // An emoji gets a blank image; a font gets no stylesheet, which next/og logs and skips.
      return new Response(url.includes('jsdelivr') ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>' : '');
    }) as typeof fetch;
    const error = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const card = { locale: 'en', title: 'Card', authors: [] as string[], ...fields };
      await renderOgCard(card).arrayBuffer();
      expect(fetched.length > 0).toBe(downloads);
      // The check predicts both whether and where next/og goes.
      const predicted = missingOgGlyphs(card).map((g) => (isOgEmoji(g) ? 'cdn.jsdelivr.net' : 'fonts.googleapis.com'));
      expect(new Set(fetched.map((url) => new URL(url).host))).toEqual(new Set(predicted));
    } finally {
      error.mockRestore();
    }
  });

  test('warns once per character, naming the cards that need it', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const cards = ['a', 'b', 'c', 'd'].map((slug) => ({
        imagePath: `/og/posts/${slug}.png`,
        locale: 'en',
        title: `ჭ ${slug}`,
        authors: [],
      }));
      warnMissingOgGlyphs(cards);
      warnMissingOgGlyphs(cards);
      expect(warn).toHaveBeenCalledTimes(1);
      const message = String(warn.mock.calls[0][0]);
      expect(message).toContain('ჭ (U+10ED) on /og/posts/a.png, /og/posts/b.png and 2 more');
      expect(message).toContain('scripts/build-og-fonts.py');
    } finally {
      warn.mockRestore();
    }
  });

  test('warns about emoji apart, because offline they fail the build rather than draw a box', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      warnMissingOgGlyphs([{ imagePath: '/og/posts/love.png', locale: 'en', title: 'Ձ and 💖\uFE0F', authors: [] }]);
      expect(warn).toHaveBeenCalledTimes(2);
      const [glyphs, emoji] = warn.mock.calls.map(([message]) => String(message));
      expect(glyphs).toContain('Ձ (U+0541) on /og/posts/love.png');
      expect(glyphs).toContain('draws a box');
      expect(emoji).toContain('💖️ (U+1F496 U+FE0F) on /og/posts/love.png');
      expect(emoji).toContain('the build fails');
      expect(emoji).not.toContain('box');
    } finally {
      warn.mockRestore();
    }
  });

  test("says when a rebuild can't help: a mark on a letter from a font without marks", () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      warnMissingOgGlyphs([{ imagePath: '/og/posts/q.png', locale: 'en', title: 'Card', authors: ['q\u0306'] }]);
      expect(String(warn.mock.calls[0][0])).toContain(
        "q\u0306 (U+0071 U+0306) on /og/posts/q.png; Inter has q but not the rest, which a font rebuild can't change",
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('leaves a mark on a Noto Serif SC letter to the rebuild, which can add it there', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // U+0303 isn't in the upstream font either, so it stays missing after any rebuild.
      warnMissingOgGlyphs([{ imagePath: '/og/posts/zh.png', locale: 'en', title: '中\u0303', authors: [] }]);
      const message = String(warn.mock.calls[0][0]);
      expect(message).toContain('中\u0303 (U+4E2D U+0303) on /og/posts/zh.png');
      expect(message).not.toContain("can't change");
    } finally {
      warn.mockRestore();
    }
  });

  test('stays quiet when every glyph is bundled', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      warnMissingOgGlyphs([{ imagePath: '/og/posts/x.png', locale: 'zh', title: '中文标题', authors: ['Alice'] }]);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('titleFontSize', () => {
  test('shrinks with visual length, counting CJK characters as full width', () => {
    expect(titleFontSize('Short title')).toBe(72);
    expect(titleFontSize('A'.repeat(60))).toBe(60);
    expect(titleFontSize('A'.repeat(120))).toBe(52);
    expect(titleFontSize('中'.repeat(20))).toBe(72);
    expect(titleFontSize('中'.repeat(40))).toBe(60);
    expect(titleFontSize('中'.repeat(60))).toBe(52);
  });
});

describe('palette accents', () => {
  test('match the light-theme --accent of each palette in globals.css', () => {
    const css = fs.readFileSync('src/app/globals.css', 'utf8');
    const accentIn = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      expect(start).toBeGreaterThanOrEqual(0);
      return css.slice(start).match(/--accent:\s*(#[0-9a-f]{6})/i)?.[1];
    };
    expect(OG_ACCENTS.default).toBe(accentIn(':root') as string);
    for (const palette of ['blue', 'rose', 'amber'] as const) {
      expect(OG_ACCENTS[palette]).toBe(accentIn(`[data-palette="${palette}"]`) as string);
    }
  });
});
