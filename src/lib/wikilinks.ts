import type { FootnoteDefinition, Nodes, Root } from 'mdast';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import remarkMath from 'remark-math';
import { normalizeVuepressBlockMath } from './normalize-vuepress-math';
import remarkCodeGroup from './remark-code-group';
import remarkGithubAlerts from './remark-github-alerts';
import remarkLiteralTextDirectives from './remark-literal-text-directives';
import remarkSlideDeck from './remark-slide-deck';
import remarkVuepressContainers, { normalizeVuepressContainerSyntax } from './remark-vuepress-containers';
import { rstToMarkdown } from './rst';

/** `[[target]]` or `[[target|display]]`. A fresh RegExp per call: the `g` flag makes a shared one stateful. */
export function wikilinkPattern(): RegExp {
  return /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g;
}

/** What a wikilink reads as, on the page and in a quote: its display text, else the title of the page it opens, else its target. */
export function wikilinkLabel(target: string, display: string | undefined, title: string | undefined): string {
  return display?.trim() || title || target;
}

/** The fields of a post, note or flow that decide how its body is rendered. */
export interface WikilinkDocument {
  content: string;
  latex?: boolean;
  sourceFormat?: 'markdown' | 'rst';
  renderedHtml?: string;
}

export interface Wikilink {
  /** What stands before `|`: a slug or a note alias. */
  target: string;
  /** Where the link's label sits in `text`, for quoting what is around it. */
  start: number;
  end: number;
}

// MarkdownRenderer's remark plugins up to remark-wikilinks, in its order. They
// decide what is text by the time wikilinks are resolved: a container's title,
// say, has become an attribute. Heading ids don't matter here and are left out.
const pagePlugins = () =>
  unified()
    .use(remarkParse)
    .use(remarkLiteralTextDirectives)
    .use(remarkGfm)
    .use(remarkGithubAlerts)
    .use(remarkDirective)
    .use(remarkCodeGroup)
    .use(remarkSlideDeck)
    .use(remarkVuepressContainers);
const processor = pagePlugins();
const mathProcessor = pagePlugins().use(remarkMath);

/** The Markdown MarkdownRenderer parses for this document; '' when its page has no wikilinks at all. */
function renderedMarkdown({ content, latex, sourceFormat, renderedHtml }: WikilinkDocument): string {
  if (renderedHtml) return ''; // docutils HTML: shown as it is
  const source = normalizeVuepressContainerSyntax(sourceFormat === 'rst' ? rstToMarkdown(content) : content);
  return latex ? normalizeVuepressBlockMath(source) : source;
}

// Two opening brackets in a row, each written plainly, escaped or as some
// character reference. Without them the parsed text can't hold a wikilink.
const MAY_HOLD_WIKILINK = /(?:\\?\[|&[#\w]{1,32};){2}/;

// Where the text of one block ends and the next begins.
const TEXT_BLOCKS = new Set<Nodes['type']>(['paragraph', 'heading', 'tableCell', 'leafDirective']);

/**
 * The wikilinks a document's page links with, in the page's order (footnotes
 * last), and the text around them, to quote. Only text can hold a link, as
 * remark-wikilinks looks nowhere else, so a `[[target]]` in code, maths, raw
 * HTML, a comment or a container's title is no link, and so no backlink and no
 * graph edge either. wikilinks.test.tsx holds this against the rendered page.
 *
 * `text` is what the parsed page says, without Markdown marks. Don't quote from
 * the source instead: finding a parsed link there again means undoing every way
 * Markdown can write it. To quote `text`, pass the slug registry the page is
 * rendered with: a link without display text reads as its page's title. The
 * targets are the same without it.
 */
export function findWikilinks(
  document: WikilinkDocument,
  registry?: ReadonlyMap<string, { title: string }>,
): { text: string; links: Wikilink[] } {
  const source = renderedMarkdown(document);
  // Most documents have none: skip the parse.
  if (!MAY_HOLD_WIKILINK.test(source)) return { text: '', links: [] };

  let text = '';
  const links: Wikilink[] = [];
  visitRendered(pageTree(document.latex ? mathProcessor : processor, source), node => {
    if (TEXT_BLOCKS.has(node.type)) {
      text += '\n';
    } else if (node.type === 'inlineCode' || node.type === 'inlineMath') {
      text += node.value;
    } else if (node.type === 'break' || (node.type === 'html' && /^<br\b/i.test(node.value))) {
      text += ' ';
    } else if (node.type === 'text') {
      let read = 0;
      for (const match of node.value.matchAll(wikilinkPattern())) {
        const target = match[1].trim();
        text += node.value.slice(read, match.index);
        const start = text.length;
        text += wikilinkLabel(target, match[2], registry?.get(target)?.title);
        links.push({ target, start, end: text.length });
        read = match.index + match[0].length;
      }
      text += node.value.slice(read);
    }
  });
  return { text, links };
}

function pageTree(plugins: typeof processor, source: string): Root {
  try {
    return plugins.runSync(plugins.parse(source), source) as Root;
  } catch {
    // Content a plugin rejects, such as an invalid slide deck, fails the build
    // on its own page, with the reason. It must not fail every page that asks
    // who links to it.
    return { type: 'root', children: [] };
  }
}

/** Visits what the page shows. It drops a footnote nothing shown refers to, and puts the others last. */
function visitRendered(tree: Root, visitor: (node: Nodes) => void): void {
  const definitions = new Map<string, FootnoteDefinition>();
  const referenced = new Set<string>(); // a Set also visits what is added while iterating
  const walk = (node: Nodes) => {
    if (node.type === 'footnoteDefinition') {
      if (!definitions.has(node.identifier)) definitions.set(node.identifier, node);
      return;
    }
    if (node.type === 'footnoteReference') referenced.add(node.identifier);
    visitor(node);
    if ('children' in node) for (const child of node.children) walk(child);
  };
  walk(tree);
  for (const identifier of referenced) {
    for (const child of definitions.get(identifier)?.children ?? []) walk(child);
  }
}
