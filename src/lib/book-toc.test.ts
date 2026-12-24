import { describe, expect, test } from 'bun:test';
import { indexBookToc } from './book-toc';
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
const { order, groupKeys, placesOf } = indexBookToc(toc);

describe('indexBookToc', () => {
  test('numbers chapters in reading order, across every kind of item', () => {
    expect([...order.keys()]).toEqual(['preface', 'numbers', 'algebra/群', 'algebra/lines', 'algebra/rings', 'points']);
    expect([...order.values()]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test('gives groups of the same title keys of their own', () => {
    // A part and a section "Algebra", and two sections "Geometry".
    expect(groupKeys).toEqual(['1', '2', '2.1', '3']);
    expect(indexBookToc([{ section: 'A', items: [] }, { section: 'A', items: [] }]).groupKeys).toEqual(['0', '1']);
  });

  test('lists the groups around a chapter, outermost first', () => {
    expect(placesOf.get('preface')).toEqual([{ key: '0', groups: [] }]);
    expect(placesOf.get('numbers')).toEqual([{ key: '1.0', groups: ['1'] }]);
    expect(placesOf.get('algebra/lines')).toEqual([{ key: '2.1.0', groups: ['2', '2.1'] }]);
    expect(placesOf.get('algebra/rings')).toEqual([{ key: '2.2', groups: ['2'] }]);
    expect(placesOf.get('nowhere')).toBeUndefined();
  });

  test('a section that always stays open cannot be collapsed, one inside it can', () => {
    const { groupKeys } = indexBookToc([{ section: 'A', collapsible: false, items: [{ section: 'B', collapsible: true, items: [] }] }]);
    expect(groupKeys).toEqual(['0.0']);
  });

  test('a chapter listed twice keeps its first position and both places', () => {
    const [x, y] = [{ title: 'X', id: 'x' }, { title: 'Y', id: 'y' }];
    const twice = indexBookToc([{ section: 'A', items: [x] }, y, { section: 'B', items: [x, { title: 'Z', id: 'z' }] }]);
    expect([...twice.order]).toEqual([['x', 0], ['y', 1], ['z', 3]]);
    expect(twice.placesOf.get('x')).toEqual([{ key: '0.0', groups: ['0'] }, { key: '2.0', groups: ['2'] }]);
  });

  test('an empty table of contents has nothing', () => {
    expect(indexBookToc([])).toEqual({ order: new Map(), groupKeys: [], placesOf: new Map() });
  });
});
