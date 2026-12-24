import { describe, expect, spyOn, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import BookMobileNav from '@/components/BookMobileNav';
import BookSidebar from '@/components/BookSidebar';
import { LanguageProvider } from '@/components/LanguageProvider';
import { flattenBookChapters, type BookTocItem } from '@/lib/content/books';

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

describe('sections of a book', () => {
  const book = (toc: BookTocItem[], currentChapter: string) => (
    <LanguageProvider locale="en">
      <BookSidebar bookSlug="maths" bookTitle="Maths" toc={toc} chapters={flattenBookChapters(toc)} currentChapter={currentChapter} />
    </LanguageProvider>
  );
  const chapter = (id: string) => ({ title: id, id });
  const links = () => screen.getAllByRole('link').map((a) => a.textContent).filter((text) => /^[a-z]$/.test(text!));

  test('one that always stays open has a title, not a button', () => {
    render(book([
      { section: 'Fixed', collapsible: false, items: [chapter('a'), { section: 'Inner', collapsible: false, items: [chapter('b')] }] },
      { section: 'Loose', items: [chapter('c')] },
    ], 'c'));
    expect(links()).toEqual(['a', 'b', 'c']);
    expect(screen.getByText('Fixed')).toBeTruthy();
    expect(screen.getByText('Inner')).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Loose']);
  });

  test('a closed one opens when an edit makes it always stay open', () => {
    // In `bun dev` the page is rendered again with the new table of contents, and keeps its state.
    const toc = (collapsible: boolean) => [{ section: 'A', collapsible, items: [chapter('a')] }, { section: 'B', collapsible, items: [chapter('b')] }];
    const { rerender } = render(book(toc(true), 'a'));
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    expect(links()).toEqual([]);
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    rerender(book(toc(false), 'a'));
    expect(links()).toEqual(['a', 'b']);
    expect(scroll).toHaveBeenCalledTimes(1); // the current chapter is back in view
    scroll.mockRestore();
    rerender(book(toc(true), 'a'));
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'false']);
  });

  test('two of the same title next to each other open separately', () => {
    render(book([
      { section: 'Exercises', items: [chapter('a')] }, { section: 'Exercises', items: [chapter('b')] },
      { part: 'Notes', chapters: [chapter('c')] }, { part: 'Notes', chapters: [chapter('d')] },
    ], 'b'));
    expect(links()).toEqual(['b']);
    fireEvent.click(screen.getAllByRole('button', { name: 'Notes' })[0]);
    expect(links()).toEqual(['b', 'c']);
    fireEvent.click(screen.getAllByRole('button', { name: 'Exercises' })[1]);
    expect(links()).toEqual(['c']);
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

  test('the sidebar scrolls to its first place, the one its number is for', () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    render(<LanguageProvider locale="en"><BookSidebar {...book} currentChapter="numbers" /></LanguageProvider>);
    expect(screen.getByText('1/3')).toBeTruthy();
    const [first, second] = screen.getAllByRole('link', { name: 'Numbers' });
    const target = scroll.mock.contexts.at(-1) as unknown as Element;
    expect([target.contains(first), target.contains(second)]).toEqual([true, false]);
    scroll.mockRestore();
  });

  test('in the same group, each place is a row of its own', () => {
    const error = spyOn(console, 'error').mockImplementation(() => {});
    const toc = [numbers, sets, numbers, { part: 'Review', chapters: [sets, numbers, sets] }] as BookTocItem[];
    const props = { ...book, toc, chapters: flattenBookChapters(toc), currentChapter: 'numbers' };
    render(<LanguageProvider locale="en"><BookSidebar {...props} /><BookMobileNav {...props} /></LanguageProvider>);
    fireEvent.click(screen.getByRole('button', { name: /chapters/i }));
    expect(error.mock.calls.map((call) => String(call[0]).slice(0, 60))).toEqual([]);
    error.mockRestore();
  });

  test('the mobile list reads it as past once its first place is', () => {
    render(<LanguageProvider locale="en"><BookMobileNav {...book} currentChapter="sets" /></LanguageProvider>);
    fireEvent.click(screen.getByRole('button'));
    const rows = screen.getAllByRole('link', { name: 'Numbers' });
    expect(rows.map((row) => row.className.includes('text-foreground/70'))).toEqual([true, true]);
  });
});
