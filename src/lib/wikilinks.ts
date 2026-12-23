import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';

export interface Wikilink {
  /** What stands before `|`: a slug or a note alias. */
  target: string;
  /** Where the link sits in the source, for quoting the text around it. */
  start: number;
  end: number;
}

/** `[[target]]` or `[[target|display]]`. A fresh RegExp per call: the `g` flag makes a shared one stateful. */
export function wikilinkPattern(): RegExp {
  return /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g;
}

const parser = unified().use(remarkParse);

/** Code blanked out, length kept, so offsets still point into the original. */
function blankCode(content: string): string {
  let result = content;
  visit(parser.parse(content), ['code', 'inlineCode'], (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    result = result.slice(0, start) + ' '.repeat(end - start) + result.slice(end);
  });
  return result;
}

/**
 * The wikilinks a page links with. A `[[target]]` in a code sample is shown
 * as written, not linked (remark-wikilinks only visits text), so it is no
 * backlink and no graph edge either.
 */
export function findWikilinks(content: string): Wikilink[] {
  // Most documents have none: skip the parse.
  if (!wikilinkPattern().test(content)) return [];
  return [...blankCode(content).matchAll(wikilinkPattern())].map((match) => ({
    target: match[1].trim(),
    start: match.index,
    end: match.index + match[0].length,
  }));
}
