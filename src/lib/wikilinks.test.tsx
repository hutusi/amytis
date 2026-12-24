import { describe, expect, test } from 'bun:test';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import RstRenderer from '@/components/RstRenderer';
import type { SlugRegistryEntry } from '@/lib/content/discovery';
import { renderAsync } from '@/test-utils/render';
import { findWikilinks, type WikilinkDocument } from './wikilinks';

const targets = (document: WikilinkDocument) => findWikilinks(document).links.map(link => link.target);

const registry = new Map<string, SlugRegistryEntry>(
  ['one', 'two', '__bold__'].map(slug => [slug, { url: `/notes/${slug}`, type: 'note', title: `The "${slug}" & co.` }]),
);

/**
 * The links the page really has, each with its label as HTML. The target of a
 * resolved one is read from its URL, of a broken one from its title.
 */
async function renderedLinks({ content, latex, sourceFormat, renderedHtml }: WikilinkDocument) {
  const html = await renderAsync(
    sourceFormat === 'rst'
      ? <RstRenderer content={content} html={renderedHtml} latex={latex} slugRegistry={registry} />
      : <MarkdownRenderer content={content} latex={latex} slugRegistry={registry} />,
  );
  return [...html.matchAll(/(<(a|span)\b[^>]*\bwikilink--[^>]*>)(.*?)<\/\2>/g)].map(([, tag, , label]) => ({
    target: (/href="\/notes\/([^"/]+)/.exec(tag) ?? /title="\[\[(.+?)\]\]/.exec(tag))![1],
    label,
  }));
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
    ['an escaped reference in the label', ['one'], '[[one|a\\&#93;b]]'],
    ['escaped opening brackets without an end', [], '\\[\\['.repeat(3)],
    ['a footnote nothing refers to', ['two'], '[[two]]\n\n[^x]: See [[one]].'],
    ['a footnote only an unused one refers to', [], 'Text.\n\n[^x]: See.[^y]\n\n[^y]: See [[one]].'],
    ['footnotes that refer to each other', ['two', 'one'], 'Text.[^x]\n\n[^y]: See [[one]].[^x]\n\n[^x]: [[two]].[^y]'],
    ['a footnote defined twice', ['one'], 'Text.[^x]\n\n[^x]: [[one]].\n\n[^x]: [[two]].'],
    ['maths, only with latex on', ['two'], { content: 'Is $x[[one]]$ and [[two]].\n\n$$ [[one]] $$', latex: true }],
    ['the same without latex', ['one', 'two', 'one'], 'Is $x[[one]]$ and [[two]].\n\n$$ [[one]] $$'],
    ['rST through the fallback', ['one'], { content: 'See [[one]] and ``[[two]]``.', sourceFormat: 'rst' }],
    ['an rST :doc: target with brackets', ['one'], { content: 'See :doc:`[one]]`.', sourceFormat: 'rst' }],
    ['rST through docutils', [], { content: 'See [[one]].', sourceFormat: 'rst', renderedHtml: '<p>See [[one]].</p>' }],
  ];

  test.each(cases)('%s', async (_name, expected, input) => {
    const document = typeof input === 'string' ? { content: input } : input;
    const rendered = await renderedLinks(document);
    expect(rendered.map(link => link.target)).toEqual(expected);
    const { text, links } = findWikilinks(document, registry);
    expect(links.map(({ target, start, end }) => ({ target, label: Bun.escapeHTML(text.slice(start, end)) }))).toEqual(rendered);
  });
});

test('the text to quote reads like the page, with each link in its place', () => {
  const quoted = (content: string, document: Partial<WikilinkDocument> = {}) => {
    const { text, links } = findWikilinks({ content, ...document });
    return links.reduceRight((all, { start, end }) => `${all.slice(0, start)}<${all.slice(start, end)}>${all.slice(end)}`, text).trim();
  };
  expect(quoted('## A *title*\n\n- **[[one]]** and `code`\n- [[two| the second ]],\\\n  a [site](https://example.com)'))
    .toBe('A title\n<one> and code\n<the second>, a site');
  expect(quoted('| a | b |\n|---|---|\n| [[one\\|Name]] | x<br>y |')).toBe('a\nb\n<Name>\nx y');
  expect(quoted('[^x]: Note [[one]].\n\nText [[two]].[^x]')).toBe('Text <two>.\nNote <one>.');
  expect(quoted('Mass $E=mc^2$ [[one]]', { latex: true })).toBe('Mass E=mc^2 <one>');
  // However a target or its brackets are written, and beside a code sample that
  // reads the same.
  expect(quoted('[[a&amp;b]] [[c]] [[a&b]]')).toBe('<a&b> <c> <a&b>');
  expect(quoted('\\[\\[a]] &#91;&lbrack;b&#x5D;] [[c]]')).toBe('<a> <b> <c>');
  expect(quoted('\\&lbrack;&lbrack;ghost]] then [[one]]')).toBe('&lbrack;[ghost]] then <one>');
  expect(quoted('`[[a]]` x/me@example.com [[a]] [[a&lt;b]]')).toBe('[[a]] x/me@example.com <a> <a<b>');
});

test('content a plugin rejects has no links, instead of failing the pages that ask', async () => {
  const content = ':::slides\nNot an image: [[one]]\n:::';
  await expect(renderedLinks({ content })).rejects.toThrow(/only images can go inside a deck/);
  expect(targets({ content })).toEqual([]);
});
