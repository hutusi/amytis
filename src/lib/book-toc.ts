import type { BookTocItem } from '@/lib/content/books';

/** One listing of a chapter in the table of contents. */
export interface BookTocPlace {
  key: string;
  /** Keys of the groups around it, outermost first. */
  groups: string[];
}

export interface BookTocIndex {
  /** Chapter id → its position in reading order, the first one if it is listed twice. */
  order: Map<string, number>;
  /** Key of every group that can be collapsed: parts, and sections at any depth. */
  groupKeys: string[];
  /** Chapter id → its places in reading order: one, or more if the book lists it again. */
  placesOf: Map<string, BookTocPlace[]>;
}

/**
 * Key of a chapter, part or section: where it stands, such as `2.0.1`, as
 * titles and even chapters may repeat. `parentKey` is undefined at the top level.
 */
export function tocItemKey(index: number, parentKey?: string): string {
  return parentKey === undefined ? `${index}` : `${parentKey}.${index}`;
}

/** Walk a book's table of contents once, for everything its navigation needs to know. */
export function indexBookToc(toc: BookTocItem[]): BookTocIndex {
  const index: BookTocIndex = { order: new Map(), groupKeys: [], placesOf: new Map() };
  let position = 0;

  const visit = (items: BookTocItem[], groups: string[]) => items.forEach((item, i) => {
    const key = tocItemKey(i, groups.at(-1));
    if ('part' in item || 'section' in item) {
      const alwaysOpen = 'section' in item && item.collapsible === false;
      if (!alwaysOpen) index.groupKeys.push(key);
      visit('part' in item ? item.chapters : item.items, [...groups, key]);
      return;
    }
    if (!index.order.has(item.id)) index.order.set(item.id, position);
    position++;
    index.placesOf.set(item.id, [...(index.placesOf.get(item.id) ?? []), { key, groups }]);
  });
  visit(toc, []);
  return index;
}
