import { visit } from 'unist-util-visit';
import type { Root, Text, Parent } from 'mdast';
import type { SlugRegistryEntry } from './content/discovery';
import { wikilinkLabel, wikilinkPattern } from './wikilinks';

interface WikilinksOptions {
  slugRegistry: Map<string, SlugRegistryEntry>;
  /**
   * Names a page's type for the preview card. With it, each link carries what
   * its card shows, as `data-preview-*` for the `a` override to take off again.
   * Feeds leave it out: a reader app has no use for the attributes.
   */
  previewLabel?: (type: SlugRegistryEntry['type']) => string;
}

// The nodes below are emitted as raw `html` and pass through rehypeRaw
// unescaped, so author-controlled text (slug, display) must be entity-escaped
// or `[[x|<img onerror=…>]]` injects markup into the rendered page.
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function remarkWikilinks({ slugRegistry, previewLabel }: WikilinksOptions) {
  const previewAttributes = ({ type, title, excerpt }: SlugRegistryEntry): string => {
    if (!previewLabel) return '';
    const attributes = { label: previewLabel(type), title, excerpt: excerpt?.trim() };
    return Object.entries(attributes).map(([name, value]) => value ? ` data-preview-${name}="${escapeHtml(value)}"` : '').join('');
  };

  return (tree: Root) => {
    visit(tree, 'text', (node: Text, index: number | undefined, parent: Parent | undefined) => {
      if (!parent || index === undefined) return;
      if (!node.value.includes('[[')) return;

      const WIKILINK = wikilinkPattern();
      if (!WIKILINK.test(node.value)) return;
      WIKILINK.lastIndex = 0;

      const newNodes: (Text | { type: 'html'; value: string })[] = [];
      let last = 0;
      let match: RegExpExecArray | null;

      while ((match = WIKILINK.exec(node.value)) !== null) {
        if (match.index > last) {
          newNodes.push({ type: 'text', value: node.value.slice(last, match.index) });
        }

        const slug = match[1].trim();
        const entry = slugRegistry.get(slug);
        const display = wikilinkLabel(slug, match[2], entry?.title);

        if (entry) {
          newNodes.push({
            type: 'html',
            value: `<a href="${escapeHtml(entry.url)}" class="wikilink wikilink--resolved wikilink--${entry.type}"${previewAttributes(entry)}>${escapeHtml(display)}</a>`,
          });
        } else {
          newNodes.push({
            type: 'html',
            value: `<span class="wikilink wikilink--broken" title="[[${escapeHtml(slug)}]] not found">${escapeHtml(display)}</span>`,
          });
        }

        last = match.index + match[0].length;
      }

      if (last < node.value.length) {
        newNodes.push({ type: 'text', value: node.value.slice(last) });
      }

      if (newNodes.length > 1 || (newNodes.length === 1 && newNodes[0].type !== 'text')) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (parent.children as any[]).splice(index, 1, ...newNodes);
        return index + newNodes.length; // skip inserted nodes
      }
    });
  };
}
