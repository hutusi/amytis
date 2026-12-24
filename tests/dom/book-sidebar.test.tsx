import { describe, expect, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import BookMobileNav from '@/components/BookMobileNav';
import BookSidebar from '@/components/BookSidebar';
import { LanguageProvider } from '@/components/LanguageProvider';
import type { BookTocItem } from '@/lib/content/books';

const toc: BookTocItem[] = [
  { title: 'Preface', id: 'preface' },
  { part: 'Basics', chapters: [{ title: 'Numbers', id: 'numbers' }, { title: 'Sets', id: 'sets' }] },
  {
    section: 'Algebra',
    items: [
      { title: 'Groups', id: 'algebra/groups' },
      // Same title as a top-level section: they must open separately.
      { section: 'Geometry', items: [{ title: 'Lines', id: 'algebra/geometry/lines' }] },
    ],
  },
  { section: 'Geometry', items: [{ title: 'Points', id: 'geometry/points' }] },
];
const chapters = [
  ['Preface', 'preface'], ['Numbers', 'numbers'], ['Sets', 'sets'], ['Groups', 'algebra/groups'],
  ['Lines', 'algebra/geometry/lines'], ['Points', 'geometry/points'],
].map(([title, id]) => ({ title, id }));

const sidebar = (current: string) => (
  <LanguageProvider locale="en">
    <BookSidebar bookSlug="maths" bookTitle="Maths" toc={toc} chapters={chapters} currentChapter={current} />
  </LanguageProvider>
);
const visible = () => chapters.map((ch) => ch.title).filter((title) => screen.queryByRole('link', { name: title }));
const open = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-expanded') === 'true').map((b) => b.textContent);

describe('BookSidebar', () => {
  test('opens only the groups around the current chapter', () => {
    render(sidebar('algebra/geometry/lines'));
    expect(visible()).toEqual(['Preface', 'Groups', 'Lines']);
    expect(open()).toEqual(['Algebra', 'Geometry']);
    expect(screen.getByRole('link', { name: 'Lines' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('5/6')).toBeTruthy();
  });

  test('moving to another chapter opens its groups and leaves the others open', () => {
    const { rerender } = render(sidebar('algebra/geometry/lines'));
    rerender(sidebar('sets'));
    expect(visible()).toEqual(['Preface', 'Numbers', 'Sets', 'Groups', 'Lines']);
    expect(open()).toEqual(['Basics', 'Algebra', 'Geometry']);
  });

  test('a group opens and closes by its button, on its own', () => {
    render(sidebar('preface'));
    expect(visible()).toEqual(['Preface']);
    fireEvent.click(screen.getByRole('button', { name: 'Geometry' }));
    expect(visible()).toEqual(['Preface', 'Points']);
    fireEvent.click(screen.getByRole('button', { name: 'Algebra' }));
    expect(visible()).toEqual(['Preface', 'Groups', 'Points']);
    fireEvent.click(screen.getByRole('button', { name: 'Algebra' }));
    expect(visible()).toEqual(['Preface', 'Points']);
  });

  test('chapters before the current one read as past', () => {
    render(sidebar('algebra/groups'));
    fireEvent.click(screen.getByRole('button', { name: 'Basics' }));
    const past = (title: string) => screen.getByRole('link', { name: title }).className.includes('text-foreground/70');
    expect(['Preface', 'Numbers', 'Sets'].every(past)).toBe(true);
    expect(past('Groups')).toBe(false);
  });
});

describe('a chapter listed twice', () => {
  const numbers = { title: 'Numbers', id: 'numbers' };
  const sets = { title: 'Sets', id: 'sets' };
  const book = {
    bookSlug: 'maths', bookTitle: 'Maths',
    toc: [{ section: 'Basics', items: [numbers, sets] }, { section: 'Review', items: [numbers] }] as BookTocItem[],
    chapters: [numbers, sets, numbers],
  };

  test('the sidebar opens every section that has it', () => {
    const page = (current: string) => <LanguageProvider locale="en"><BookSidebar {...book} currentChapter={current} /></LanguageProvider>;
    const { rerender, unmount } = render(page('sets'));
    expect(open()).toEqual(['Basics']);
    rerender(page('numbers'));
    expect(open()).toEqual(['Basics', 'Review']);
    unmount();
    render(page('numbers'));
    expect(open()).toEqual(['Basics', 'Review']);
  });

  test('the mobile list reads it as past once its first place is', () => {
    render(<LanguageProvider locale="en"><BookMobileNav {...book} currentChapter="sets" /></LanguageProvider>);
    fireEvent.click(screen.getByRole('button'));
    const rows = screen.getAllByRole('link', { name: 'Numbers' });
    expect(rows.map((row) => row.className.includes('text-foreground/70'))).toEqual([true, true]);
  });
});
