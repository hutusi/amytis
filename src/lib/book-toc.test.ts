import { describe, expect, test } from 'bun:test';
import { indexBookToc, tocGroupKey } from './book-toc';
import type { BookTocItem } from './content/books';

const toc: BookTocItem[] = [
  { title: 'Preface', id: 'preface' },
  { part: 'Algebra', chapters: [{ title: 'Numbers', id: 'numbers' }] },
  { section: 'Algebra', items: [
    { title: '群', id: 'algebra/群' },
    { section: 'Geometry', items: [{ title: 'Lines', id: 'algebra/lines' }] },
    { title: 'Rings', id: 'algebra/rings' },
  ] },
  { section: 'Geometry', items: [{ title: 'Points', id: 'points' }] },
];
const { order, groupKeys, groupsOf } = indexBookToc(toc);

describe('indexBookToc', () => {
  test('numbers chapters in reading order, across every kind of item', () => {
    expect([...order.keys()]).toEqual(['preface', 'numbers', 'algebra/群', 'algebra/lines', 'algebra/rings', 'points']);
    expect([...order.values()]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test('gives groups of the same title keys of their own', () => {
    expect(groupKeys).toHaveLength(4); // a part and a section "Algebra", and two sections "Geometry"
    expect(new Set(groupKeys).size).toBe(groupKeys.length);
  });

  test('lists the groups around a chapter, outermost first', () => {
    const algebra = tocGroupKey({ section: 'Algebra' });
    expect(groupsOf.get('preface')).toEqual([[]]);
    expect(groupsOf.get('numbers')).toEqual([[tocGroupKey({ part: 'Algebra' })]]);
    expect(groupsOf.get('algebra/lines')).toEqual([[algebra, tocGroupKey({ section: 'Geometry' }, algebra)]]);
    expect(groupsOf.get('algebra/rings')).toEqual([[algebra]]);
    expect(groupsOf.get('nowhere')).toBeUndefined();
  });

  test('a chapter listed twice keeps its first position and the groups of both places', () => {
    const [x, y] = [{ title: 'X', id: 'x' }, { title: 'Y', id: 'y' }];
    const twice = indexBookToc([{ section: 'A', items: [x] }, y, { section: 'B', items: [x, { title: 'Z', id: 'z' }] }]);
    expect([...twice.order]).toEqual([['x', 0], ['y', 1], ['z', 3]]);
    expect(twice.groupsOf.get('x')).toEqual([[tocGroupKey({ section: 'A' })], [tocGroupKey({ section: 'B' })]]);
  });

  test('an empty table of contents has nothing', () => {
    expect(indexBookToc([])).toEqual({ order: new Map(), groupKeys: [], groupsOf: new Map() });
  });
});
