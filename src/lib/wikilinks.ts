import type { Root } from 'mdast';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import remarkMath from 'remark-math';
import { visit } from 'unist-util-visit';
import { normalizeVuepressBlockMath } from './normalize-vuepress-math';
import { restoreTextDirectives } from './remark-literal-text-directives';
import { normalizeVuepressContainerSyntax } from './remark-vuepress-containers';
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

// The syntax extensions of MarkdownRenderer: they decide what is text and what
// is code, a footnote or maths.
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkDirective);
const mathParser = unified().use(remarkParse).use(remarkGfm).use(remarkDirective).use(remarkMath);

/** The Markdown MarkdownRenderer parses for this document; '' when its page has no wikilinks at all. */
function renderedMarkdown({ content, latex, sourceFormat, renderedHtml }: WikilinkDocument): string {
  if (renderedHtml) return ''; // docutils HTML: shown as it is
  const source = normalizeVuepressContainerSyntax(sourceFormat === 'rst' ? rstToMarkdown(content) : content);
  return latex ? normalizeVuepressBlockMath(source) : source;
}

/**
 * The wikilinks a document's page links with, in reading order. Only text can
 * hold one (remark-wikilinks looks nowhere else), so a `[[target]]` in code,
 * maths, raw HTML or a comment is no link, and so no backlink and no graph
 * edge either. wikilinks.test.tsx holds this against the rendered page.
 */
export function findWikilinks(document: WikilinkDocument): { source: string; links: Wikilink[] } {
  // Most documents have none: skip the parse.
  if (!wikilinkPattern().test(document.content)) return { source: document.content, links: [] };

  const source = renderedMarkdown(document);
  const tree: Root = (document.latex ? mathParser : parser).parse(source);
  restoreTextDirectives(tree, source);

  const links: Wikilink[] = [];
  let searchFrom = 0;
  visit(tree, 'text', (node, _index, parent) => {
    // A text node split by an autolink has no position of its own.
    const position = node.position ?? parent?.position;
    const from = position?.start.offset ?? 0;
    const to = position?.end.offset ?? source.length;
    for (const match of node.value.matchAll(wikilinkPattern())) {
      const target = match[1].trim();
      const link = { target, ...locate(source, target, Math.max(searchFrom, from), to) };
      searchFrom = link.end;
      links.push(link);
    }
  });
  return { source, links };
}

/** The link as written: its source can differ from its text, e.g. `[[a\|b]]` in a table. */
function locate(source: string, target: string, from: number, to: number): { start: number; end: number } {
  for (const match of source.slice(from, to).matchAll(wikilinkPattern())) {
    if (match[1].replace(/\\$/, '').trim() === target) {
      return { start: from + match.index, end: from + match.index + match[0].length };
    }
  }
  return { start: from, end: from }; // e.g. a target written with character references
}
