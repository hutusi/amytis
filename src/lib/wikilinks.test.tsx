import { describe, expect, test } from 'bun:test';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import RstRenderer from '@/components/RstRenderer';
import type { SlugRegistryEntry } from '@/lib/content/discovery';
import { renderAsync } from '@/test-utils/render';
import { findWikilinks, type WikilinkDocument } from './wikilinks';

const targets = (document: WikilinkDocument) => findWikilinks(document).links.map(link => link.target);

const registry = new Map<string, SlugRegistryEntry>(
  ['one', 'two', '__bold__'].map(slug => [slug, { url: `/notes/${slug}`, type: 'note', title: slug }]),
);

/** The targets the page really links to: resolved ones by URL, broken ones by their title. */
async function renderedTargets({ content, latex, sourceFormat, renderedHtml }: WikilinkDocument): Promise<string[]> {
  const html = await renderAsync(
    sourceFormat === 'rst'
      ? <RstRenderer content={content} html={renderedHtml} latex={latex} slugRegistry={registry} />
      : <MarkdownRenderer content={content} latex={latex} slugRegistry={registry} />,
  );
  return [...html.matchAll(/<(?:a|span)\b[^>]*\bwikilink--[^>]*>/g)]
    .map(([tag]) => (/href="\/notes\/([^"/]+)/.exec(tag) ?? /title="\[\[(.+?)\]\]/.exec(tag))![1]);
}

describe('findWikilinks agrees with the rendered page', () => {
  const cases: [name: string, expected: string[], document: string | WikilinkDocument][] = [
    ['plain, displayed and unknown targets', ['one', 'two', 'missing'], 'See [[one]], [[ two |the second]] and [[missing]].'],
    ['headings, emphasis, lists and quotes', ['one', 'two', 'one'], '## [[one]]\n\n- **[[two]]**\n\n> [[one]]'],
    ['inside a link', ['one'], '[a [[one]] b](https://example.com)'],
    ['next to an autolink', ['one', 'two'], 'See [[one]] or me@example.com or [[two]].'],
    ['a table, with an escaped pipe', ['one'], '| a |\n|---|\n| [[one\\|Name]] |'],
    ['a footnote and its continuation', ['one', 'two'], 'Text.[^1]\n\n[^1]: First [[one]].\n\n    Second [[two]].'],
    ['a container', ['one'], ':::tip\nSee [[one]].\n:::'],
    ['a GitHub alert', ['one'], '> [!NOTE]\n> See [[one]].'],
    ['after text with a colon', ['one'], 'At 16:9, see [[one]].'],
    ['after a stray backtick', ['one'], 'A lone ` here, then [[one]].\n\nAnd ` again.'],
    ['inline code', ['two'], '`[[one]]` and ``a ` [[one]]`` but [[two]]'],
    ['fences', ['two'], '```md\n[[one]]\n```\n\n~~~md\n```\n[[one]]\n```\n~~~\n\n- item\n\n  ```js\n  a[[one]]\n  ```\n\n[[two]]'],
    ['indented code', ['two'], 'Text:\n\n    [[one]]\n\n[[two]]'],
    ['indented code that opens a container', [], ':::tip\n    [[one]]\n:::'],
    ['an HTML comment and a raw HTML block', ['two'], '<!-- [[one]] -->\n\n<div>[[one]]</div>\n\n[[two]]'],
    ['a target that is really bold text', [], 'See [[__bold__]].'],
    ['a target that is really a reference', [], 'See [[one]].\n\n[one]: https://example.com'],
    // Which containers keep their title as text is up to the plugins.
    ['a :::tip title', ['two'], ':::tip See [[one]]\n[[two]]\n:::'],
    ['a :::tip [title]', [], ':::tip[See [[one]]]\nBody.\n:::'],
    ['a :::details title', ['one'], ':::details See [[one]]\nBody.\n:::'],
    ['nested container titles', ['one', 'one'], '::::tip[A [[one]]]\n:::warning B [[two]]\n[[one]]\n:::\n\n[[one]]\n::::'],
    ['a slide deck title', ['two'], ':::slides[Deck [[one]]]\n![a](./a.png)\n![b](https://example.com/b.png)\n:::\n\n[[two]]'],
    ['only an escaped link', ['one'], '\\[\\[one]]'],
    ['a footnote nothing refers to', ['two'], '[[two]]\n\n[^x]: See [[one]].'],
    ['a footnote only an unused one refers to', [], 'Text.\n\n[^x]: See.[^y]\n\n[^y]: See [[one]].'],
    ['footnotes that refer to each other', ['two', 'one'], 'Text.[^x]\n\n[^y]: See [[one]].[^x]\n\n[^x]: [[two]].[^y]'],
    ['a footnote defined twice', ['one'], 'Text.[^x]\n\n[^x]: [[one]].\n\n[^x]: [[two]].'],
    ['maths, only with latex on', ['two'], { content: 'Is $x[[one]]$ and [[two]].\n\n$$ [[one]] $$', latex: true }],
    ['the same without latex', ['one', 'two', 'one'], 'Is $x[[one]]$ and [[two]].\n\n$$ [[one]] $$'],
    ['rST through the fallback', ['one'], { content: 'See [[one]] and ``[[two]]``.', sourceFormat: 'rst' }],
    ['rST through docutils', [], { content: 'See [[one]].', sourceFormat: 'rst', renderedHtml: '<p>See [[one]].</p>' }],
  ];

  test.each(cases)('%s', async (_name, expected, input) => {
    const document = typeof input === 'string' ? { content: input } : input;
    expect(await renderedTargets(document)).toEqual(expected);
    expect(targets(document)).toEqual(expected);
  });
});

describe('findWikilinks positions', () => {
  test.each([
    ['`code` 中文 [[slug|Name]] end', ['[[slug|Name]]']],
    ['`[[slug]]` first, then [[slug]]', ['[[slug]]']],
    ['| a |\n|---|\n| [[slug\\|Name]] |', ['[[slug\\|Name]]']],
    ['[[a]] me@example.com [[b]] [[a]]', ['[[a]]', '[[b]]', '[[a]]']],
    ['[^x]: Note [[a]].\n\nText [[b]].[^x]', ['[[b]]', '[[a]]']],
    ['First paragraph.\n\nThen [[a&amp;b]] and [[c]].', ['[[a&amp;b]]', '[[c]]']],
    ['One [[a&amp;b]], two [[c]], three [[a&b]].', ['[[a&amp;b]]', '[[c]]', '[[a&b]]']],
    ['[[a]] `[[b]]` me@example.com [[b]] [[a]]', ['[[a]]', '[[b]]', '[[a]]']],
    ['`[[b]]` [[a&amp;b]] me@example.com [[b]]', ['[[a&amp;b]]', '[[b]]']],
    // The page makes a link of these too, so the next one must keep its place.
    ['\\[\\[a]] then [[b]]', ['\\[\\[a]]', '[[b]]']],
    ['[[a]] \\[[b\\]] [[c]] [[d]]', ['[[a]]', '\\[[b\\]]', '[[c]]', '[[d]]']],
    ['&#91;&lbrack;a&#x5D;] then [[b&#124;B]] [[c]]', ['&#91;&lbrack;a&#x5D;]', '[[b&#124;B]]', '[[c]]']],
  ])('%s', (content, written) => {
    const { source, links } = findWikilinks({ content });
    expect(links.map(({ start, end }) => source.slice(start, end))).toEqual(written);
    // Never the code sample, which is spelled the same.
    expect(links.filter(({ start }) => source[start - 1] === '`')).toEqual([]);
  });
});

test('content a plugin rejects has no links, instead of failing the pages that ask', async () => {
  const content = ':::slides\nNot an image: [[one]]\n:::';
  await expect(renderedTargets({ content })).rejects.toThrow(/only images can go inside a deck/);
  expect(targets({ content })).toEqual([]);
});
