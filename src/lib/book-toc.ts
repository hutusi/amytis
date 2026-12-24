import type { BookTocItem } from '@/lib/content/books';

/** Separates titles in a group's key. No title contains it, while `/` could be in one. */
const SEPARATOR = '\u0000';

export interface BookTocIndex {
  /** Chapter id → its position in reading order, the first one if it is listed twice. */
  order: Map<string, number>;
  /** Key of every group that can be collapsed: parts, and sections at any depth. */
  groupKeys: string[];
  /** Chapter id → for each place it is listed, the keys of the groups around it, outermost first. */
  groupsOf: Map<string, string[][]>;
}

/**
 * Key of a part or section. A section's includes those it sits in, so two
 * sections may share a title. `parentKey` is undefined at the top level.
 */
export function tocGroupKey(item: { part: string } | { section: string }, parentKey?: string): string {
  if ('part' in item) return `${SEPARATOR}${item.part}`; // apart from a section of the same title
  return parentKey === undefined ? item.section : `${parentKey}${SEPARATOR}${item.section}`;
}

/** Walk a book's table of contents once, for everything its navigation needs to know. */
export function indexBookToc(toc: BookTocItem[]): BookTocIndex {
  const index: BookTocIndex = { order: new Map(), groupKeys: [], groupsOf: new Map() };
  let position = 0;

  const visit = (item: BookTocItem, groups: string[]) => {
    if ('part' in item || 'section' in item) {
      const key = tocGroupKey(item, groups.at(-1));
      index.groupKeys.push(key);
      for (const child of 'part' in item ? item.chapters : item.items) visit(child, [...groups, key]);
      return;
    }
    if (!index.order.has(item.id)) index.order.set(item.id, position);
    position++;
    index.groupsOf.set(item.id, [...(index.groupsOf.get(item.id) ?? []), groups]);
  };
  for (const item of toc) visit(item, []);
  return index;
}
