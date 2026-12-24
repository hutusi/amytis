import { describe, expect, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { PathnameContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ImmersiveReadingProvider, useImmersiveReading } from '@/components/ImmersiveReadingProvider';
import { LanguageProvider } from '@/components/LanguageProvider';
import PostReadingShell from '@/components/PostReadingShell';
import type { PostNavItem } from '@/lib/content/types';

// The provider sits in a layout and outlives the page in it: from a chapter
// to its book, or from a post under /zh/ to anything else under /zh/. While
// it hides the menu and locks scrolling, the reader must be there instead.

const posts: PostNavItem[] = [1, 2].map((n) => ({ slug: `part-${n}`, title: `Part ${n}`, date: `2026-01-0${n}`, series: 'demo', locale: 'en' }));
const picks = { slug: 'picks', title: 'Picks', posts };

const EnterButton = () => <button onClick={useImmersiveReading().enter}>enter</button>;

type Page = 'part-1' | 'part-2' | 'series index' | 'post in a collection';

function Site({ page }: { page: Page }) {
  const url = `/demo/${page}`;
  return (
    <PathnameContext.Provider value={url}>
      <SearchParamsContext.Provider value={new URLSearchParams(page === 'post in a collection' ? 'collection=picks' : '')}>
        <LanguageProvider locale="en">
          <ImmersiveReadingProvider>
            <EnterButton />
            {page === 'series index' ? <p>all posts</p> : (
              <PostReadingShell
                key={page} // Next mounts a new page for each URL
                post={{ url, title: page, headings: [] }}
                {...(page === 'post in a collection' ? { collectionContexts: [picks] } : { seriesSlug: 'demo', seriesPosts: posts })}
                overlayArticle={<p>in the reader</p>}
              >
                <p>normal page</p>
              </PostReadingShell>
            )}
          </ImmersiveReadingProvider>
        </LanguageProvider>
      </SearchParamsContext.Provider>
    </PathnameContext.Provider>
  );
}

const state = () => ({
  reader: screen.queryByRole('dialog') !== null,
  chromeHidden: document.documentElement.dataset.immersive === 'true',
  scrollLocked: document.body.style.overflow === 'hidden',
});
const OPEN = { reader: true, chromeHidden: true, scrollLocked: true };
const CLOSED = { reader: false, chromeHidden: false, scrollLocked: false };

describe('leaving the page while the immersive reader is open', () => {
  test('to another post of the series keeps the reader open', () => {
    const { rerender } = render(<Site page="part-1" />);
    expect(state()).toEqual(CLOSED);
    fireEvent.click(screen.getByText('enter'));
    expect(state()).toEqual(OPEN);
    rerender(<Site page="part-2" />);
    expect(state()).toEqual(OPEN);
  });

  test('to a page without a reader gives the menu and scrolling back', () => {
    const { rerender } = render(<Site page="part-1" />);
    fireEvent.click(screen.getByText('enter'));
    rerender(<Site page="series index" />);
    expect(state()).toEqual(CLOSED);
    // The visitor left the reader, so the next post opens as a normal page.
    rerender(<Site page="part-2" />);
    expect(state()).toEqual(CLOSED);
  });

  test('entering on a page without a reader changes nothing', () => {
    render(<Site page="series index" />);
    fireEvent.click(screen.getByText('enter'));
    expect(state()).toEqual(CLOSED);
  });
});

test('a post without a series opens in the reader with the collection it was opened from', () => {
  render(<Site page="post in a collection" />);
  fireEvent.click(screen.getByText('enter'));
  expect(state()).toEqual(OPEN);
  expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Picks');
  const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
  expect(hrefs).toContain('/series/picks');
  expect(hrefs).toContain('/demo/part-1?collection=picks&immersive=1');
});
