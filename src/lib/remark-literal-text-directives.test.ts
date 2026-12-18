import { describe, expect, test } from 'bun:test';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkDirective from 'remark-directive';
import type { Root } from 'mdast';
import remarkLiteralTextDirectives from './remark-literal-text-directives';

function tree(markdown: string): Root {
  const processor = unified().use(remarkParse).use(remarkDirective).use(remarkLiteralTextDirectives);
  return processor.runSync(processor.parse(markdown), markdown) as Root;
}

/** The first paragraph's children, without positions. */
function phrasing(markdown: string) {
  const root = tree(markdown);
  const paragraph = root.children.find((node) => node.type === 'paragraph');
  return JSON.parse(JSON.stringify(paragraph && 'children' in paragraph ? paragraph.children : [], (key, value) => (key === 'position' ? undefined : value)));
}

describe('remarkLiteralTextDirectives', () => {
  test('ratios and times stay text, merged into one string', () => {
    expect(phrasing('Responsive 16:9 video, a 4:3 photo, at 10:30am.')).toEqual([
      { type: 'text', value: 'Responsive 16:9 video, a 4:3 photo, at 10:30am.' },
    ]);
  });

  test('a label and attributes come back exactly as written', () => {
    expect(phrasing('See :abbr[HTML]{title="HyperText"} and a:b[c] here.')).toEqual([
      { type: 'text', value: 'See :abbr[HTML]{title="HyperText"} and a:b[c] here.' },
    ]);
  });

  test('text inside emphasis, links and headings is restored too', () => {
    expect(phrasing('*ratio 16:9* and [at 10:30](/x/)')).toEqual([
      { type: 'emphasis', children: [{ type: 'text', value: 'ratio 16:9' }] },
      { type: 'text', value: ' and ' },
      { type: 'link', url: '/x/', title: null, children: [{ type: 'text', value: 'at 10:30' }] },
    ]);
    const heading = tree('## Video at 16:9').children[0];
    expect(heading.type === 'heading' && heading.children).toEqual([
      expect.objectContaining({ type: 'text', value: 'Video at 16:9' }),
    ]);
  });

  test('inline code and container directives are untouched', () => {
    expect(phrasing('Use `a:b` here.')).toEqual([
      { type: 'text', value: 'Use ' },
      { type: 'inlineCode', value: 'a:b' },
      { type: 'text', value: ' here.' },
    ]);
    const container = tree(':::tip\nA 16:9 frame.\n:::').children[0];
    expect(container.type).toBe('containerDirective');
    const paragraph = 'children' in container ? container.children[0] : undefined;
    expect(paragraph && 'children' in paragraph ? paragraph.children : []).toEqual([
      expect.objectContaining({ type: 'text', value: 'A 16:9 frame.' }),
    ]);
  });
});
