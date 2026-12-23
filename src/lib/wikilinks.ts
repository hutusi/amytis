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
  /** Where the link sits in `source`, for quoting the text around it. */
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

/**
 * The wikilinks a document's page links with, in the page's order (footnotes
 * last). Only text can hold one, as remark-wikilinks looks nowhere else, so a
 * `[[target]]` in code, maths, raw HTML, a comment or a container's title is no
 * link, and so no backlink and no graph edge either. wikilinks.test.tsx holds
 * this against the rendered page.
 */
export function findWikilinks(document: WikilinkDocument): { source: string; links: Wikilink[] } {
  // Most documents have none: skip the parse.
  if (!wikilinkPattern().test(document.content)) return { source: document.content, links: [] };

  const source = renderedMarkdown(document);
  const tree = pageTree(document.latex ? mathProcessor : processor, source);
  const links: Wikilink[] = [];
  // How far each stretch of source has been searched, by the node it belongs to.
  const searched = new Map<Nodes, number>();

  visitRendered(tree, (node, parent) => {
    if (node.type !== 'text') return;
    // Text split by an autolink has no position of its own: use its parent's,
    // which may also hold code.
    const placed = node.position ? node : parent;
    const to = placed.position?.end.offset ?? source.length;
    for (const match of node.value.matchAll(wikilinkPattern())) {
      const target = match[1].trim();
      const from = searched.get(placed) ?? placed.position?.start.offset ?? 0;
      const link = { target, ...locate(source, from, to, node.position ? undefined : target) };
      searched.set(placed, link.end);
      links.push(link);
    }
  });
  return { source, links };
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
function visitRendered(tree: Root, visitor: (node: Nodes, parent: Nodes) => void): void {
  const definitions = new Map<string, FootnoteDefinition>();
  const referenced = new Set<string>(); // a Set also visits what is added while iterating
  const walk = (node: Nodes, parent: Nodes) => {
    if (node.type === 'footnoteDefinition') {
      if (!definitions.has(node.identifier)) definitions.set(node.identifier, node);
      return;
    }
    if (node.type === 'footnoteReference') referenced.add(node.identifier);
    visitor(node, parent);
    if ('children' in node) for (const child of node.children) walk(child, node);
  };
  walk(tree, tree);
  for (const identifier of referenced) {
    const definition = definitions.get(identifier);
    for (const child of definition?.children ?? []) walk(child, definition!);
  }
}

/**
 * Where a link found in the text stands in the source: it is the next one
 * written in the range. Don't look for the same spelling, which can differ:
 * `[[a\|b]]` in a table, or `[[a&amp;b]]`. Only a range that also holds code
 * needs the `target`, to pass over a `[[link]]` that is a code sample.
 */
function locate(source: string, from: number, to: number, target?: string): { start: number; end: number } {
  const written = [...source.slice(from, to).matchAll(wikilinkPattern())];
  const sameTarget = target === undefined
    ? undefined
    : written.find(candidate => candidate[1].replace(/\\$/, '').trim() === target);
  const match = sameTarget ?? written[0];
  if (!match) return { start: from, end: from };
  return { start: from + match.index, end: from + match.index + match[0].length };
}
