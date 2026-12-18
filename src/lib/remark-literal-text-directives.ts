import type { Nodes, Parent, Root, RootContent, Text } from 'mdast';

/**
 * remark-directive is on for `:::` containers (code groups, slide decks,
 * VuePress containers), but it also reads `:name` inside a line as a *text*
 * directive: the `:9` of "16:9", the `:30am` of "10:30am", the `:Thing` of
 * "[[Note:Thing]]". Nothing in Amytis handles text directives, so each one
 * rendered as an empty element and the text after the colon vanished, from
 * the page, the feed and the heading's TOC entry alike.
 *
 * Put every text directive back as the text it was written as, sliced from
 * the source so a `[label]` or `{attrs}` after it survives verbatim, and
 * merge it with the text around it so later plugins (wikilinks) see one
 * string. Container and leaf directives are left alone.
 */
export function restoreTextDirectives(tree: Root, source: string): void {
  restoreIn(tree, source);
}

function literal(node: Nodes, source: string): string {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start !== undefined && end !== undefined) return source.slice(start, end);
  // Built by a plugin, so there is no source to slice.
  return `:${'name' in node ? String(node.name) : ''}`;
}

function restoreIn(parent: Parent, source: string): void {
  let restored = false;
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.type === 'textDirective') {
      const text: Text = { type: 'text', value: literal(child, source), position: child.position };
      parent.children[i] = text;
      restored = true;
    } else if ('children' in child) {
      restoreIn(child, source);
    }
  }
  if (restored) mergeAdjacentText(parent);
}

function mergeAdjacentText(parent: Parent): void {
  const merged: RootContent[] = [];
  for (const child of parent.children) {
    const previous = merged[merged.length - 1];
    if (child.type === 'text' && previous?.type === 'text') {
      previous.value += child.value;
      if (previous.position && child.position) previous.position = { start: previous.position.start, end: child.position.end };
      continue;
    }
    merged.push(child);
  }
  parent.children = merged as Parent['children'];
}

/** The remark plugin form, for MarkdownRenderer and the feed pipeline. */
export default function remarkLiteralTextDirectives() {
  // The file's `value` is the Markdown source the positions point into.
  return (tree: Root, file: { value?: unknown }) => {
    restoreTextDirectives(tree, String(file.value));
  };
}
