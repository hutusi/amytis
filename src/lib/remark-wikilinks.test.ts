import { describe, test, expect } from 'bun:test';
import remarkWikilinks from './remark-wikilinks';
import type { Root, Paragraph } from 'mdast';
import type { SlugRegistryEntry } from './content/discovery';

function makeTree(text: string): Root {
  return {
    type: 'root',
    children: [{
      type: 'paragraph',
      children: [{ type: 'text', value: text }],
    } as Paragraph],
  };
}

function getChildren(tree: Root) {
  return (tree.children[0] as Paragraph).children;
}

const registry = new Map<string, SlugRegistryEntry>([
  ['my-note',      { url: '/notes/my-note',           type: 'note', title: 'My Note' }],
  ['another-post', { url: '/posts/another-post',      type: 'post', title: 'Another Post' }],
]);

describe('remarkWikilinks', () => {
  test('resolved link uses registry title as display text', () => {
    const tree = makeTree('[[my-note]]');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const [node] = getChildren(tree);
    expect(node.type).toBe('html');
    expect((node as { type: string; value: string }).value).toContain('>My Note</a>');
    expect((node as { type: string; value: string }).value).toContain('href="/notes/my-note"');
    expect((node as { type: string; value: string }).value).toContain('wikilink--resolved');
    expect((node as { type: string; value: string }).value).toContain('wikilink--note');
  });

  test('explicit label overrides registry title', () => {
    const tree = makeTree('[[my-note|Custom Label]]');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const [node] = getChildren(tree);
    expect((node as { type: string; value: string }).value).toContain('>Custom Label</a>');
    expect((node as { type: string; value: string }).value).not.toContain('>My Note</a>');
  });

  test('broken link renders as span using slug as display text', () => {
    const tree = makeTree('[[missing-slug]]');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const [node] = getChildren(tree);
    expect(node.type).toBe('html');
    expect((node as { type: string; value: string }).value).toContain('wikilink--broken');
    expect((node as { type: string; value: string }).value).toContain('>missing-slug<');
  });

  test('preserves surrounding text nodes', () => {
    const tree = makeTree('Before [[my-note]] after.');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const children = getChildren(tree);
    expect(children[0]).toMatchObject({ type: 'text', value: 'Before ' });
    expect(children[2]).toMatchObject({ type: 'text', value: ' after.' });
  });

  test('resolves multiple wikilinks in one text node', () => {
    const tree = makeTree('[[my-note]] and [[another-post]]');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const htmlNodes = getChildren(tree).filter(n => n.type === 'html');
    expect(htmlNodes).toHaveLength(2);
    expect((htmlNodes[0] as { type: string; value: string }).value).toContain('>My Note</a>');
    expect((htmlNodes[1] as { type: string; value: string }).value).toContain('>Another Post</a>');
  });

  test('text without wikilinks is unchanged', () => {
    const tree = makeTree('No links here.');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const children = getChildren(tree);
    expect(children).toHaveLength(1);
    expect(children[0]).toMatchObject({ type: 'text', value: 'No links here.' });
  });

  test('post type wikilink gets wikilink--post class', () => {
    const tree = makeTree('[[another-post]]');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const [node] = getChildren(tree);
    expect((node as { type: string; value: string }).value).toContain('wikilink--post');
    expect((node as { type: string; value: string }).value).toContain('>Another Post</a>');
  });

  test('escapes HTML in display labels (raw html node, rehypeRaw downstream)', () => {
    const tree = makeTree('[[my-note|<img src=x onerror=alert(1)>]]');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const [node] = getChildren(tree);
    const value = (node as { type: string; value: string }).value;
    expect(value).not.toContain('<img');
    expect(value).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  test('escapes quotes in broken-link slug so the title attribute cannot be escaped', () => {
    const tree = makeTree('[[bad" onmouseover="alert(1)]]');
    remarkWikilinks({ slugRegistry: registry })(tree);
    const [node] = getChildren(tree);
    const value = (node as { type: string; value: string }).value;
    expect(value).not.toContain('onmouseover="alert');
    expect(value).toContain('&quot;');
  });

  describe('what the preview card shows', () => {
    const value = (options: Parameters<typeof remarkWikilinks>[0], text = '[[my-note]]') => {
      const tree = makeTree(text);
      remarkWikilinks(options)(tree);
      return (getChildren(tree)[0] as { type: string; value: string }).value;
    };
    const hostile = new Map<string, SlugRegistryEntry>([
      ['my-note', { url: '/notes/my-note', type: 'note', title: 'A "quoted" <b>title</b>', excerpt: ' Tags & "attributes" <img onerror=x> ' }],
    ]);

    test('is left out unless asked for: feeds have no card', () => {
      expect(value({ slugRegistry: hostile })).not.toContain('data-preview');
    });

    test('is written escaped, as the type, title and excerpt', () => {
      const html = value({ slugRegistry: hostile, previewLabel: type => `<${type}>` });
      expect(html).toContain(' data-preview-label="&lt;note&gt;"');
      expect(html).toContain(' data-preview-title="A &quot;quoted&quot; &lt;b&gt;title&lt;/b&gt;"');
      expect(html).toContain(' data-preview-excerpt="Tags &amp; &quot;attributes&quot; &lt;img onerror=x&gt;"');
    });

    test('has no excerpt when the page has none, and nothing for a broken link', () => {
      expect(value({ slugRegistry: registry, previewLabel: type => type })).not.toContain('data-preview-excerpt');
      expect(value({ slugRegistry: registry, previewLabel: type => type }, '[[gone]]')).not.toContain('data-preview');
    });
  });
});
