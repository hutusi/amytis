import { describe, expect, test } from 'bun:test';
import { getResultType, getDateFromUrl, cleanTitle } from './search-utils';

// ─── getResultType ────────────────────────────────────────────────────────────

describe('getResultType', () => {
  test('returns Flow for flow URLs', () => {
    expect(getResultType('/flows/2026/01/15/')).toBe('Flow');
  });

  test('returns Flow for any path containing /flows/', () => {
    expect(getResultType('/flows/2024/12/31/')).toBe('Flow');
  });

  test('returns Book for book chapter URLs', () => {
    expect(getResultType('/books/my-book/chapter-1/')).toBe('Book');
  });

  test('returns Book for book index URLs', () => {
    expect(getResultType('/books/my-book/')).toBe('Book');
  });

  test('returns Post for post URLs', () => {
    expect(getResultType('/posts/my-post/')).toBe('Post');
  });

  test('returns Post for root static pages', () => {
    expect(getResultType('/about/')).toBe('Post');
  });

  test('returns Post for paginated post pages', () => {
    expect(getResultType('/posts/page/2/')).toBe('Post');
  });
});

// ─── getDateFromUrl ───────────────────────────────────────────────────────────

describe('getDateFromUrl', () => {
  test('extracts YYYY-MM-DD from a flow URL', () => {
    expect(getDateFromUrl('/flows/2026/01/15/')).toBe('2026-01-15');
  });

  test('pads single-digit month and day correctly', () => {
    expect(getDateFromUrl('/flows/2024/03/07/')).toBe('2024-03-07');
  });

  test('returns empty string for post URLs', () => {
    expect(getDateFromUrl('/posts/my-post/')).toBe('');
  });

  test('returns empty string for book URLs', () => {
    expect(getDateFromUrl('/books/my-book/chapter/')).toBe('');
  });

  test('returns empty string when flow URL has no trailing slash', () => {
    // Pagefind always returns URLs with trailing slash; guard against edge case
    expect(getDateFromUrl('/flows/2024/12/31')).toBe('');
  });

  test('returns empty string for the root path', () => {
    expect(getDateFromUrl('/')).toBe('');
  });
});

// ─── cleanTitle ───────────────────────────────────────────────────────────────

describe('cleanTitle', () => {
  test('strips " | Site Name" suffix', () => {
    expect(cleanTitle('My Post | My Site')).toBe('My Post');
  });

  test('returns the title unchanged when there is no suffix', () => {
    expect(cleanTitle('My Post')).toBe('My Post');
  });

  test('strips only the last " | " occurrence (keeps earlier pipes)', () => {
    expect(cleanTitle('Part A | Part B | Site')).toBe('Part A | Part B');
  });

  test('handles an empty string', () => {
    expect(cleanTitle('')).toBe('');
  });

  test('handles a title that is only a site suffix', () => {
    expect(cleanTitle(' | Site')).toBe('');
  });
});
