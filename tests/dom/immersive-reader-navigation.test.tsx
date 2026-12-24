import { describe, expect, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { PathnameContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ImmersiveReadingProvider, useImmersiveReading } from '@/components/ImmersiveReadingProvider';
import { LanguageProvider } from '@/components/LanguageProvider';
import PostNavigation from '@/components/PostNavigation';
import PostReadingShell from '@/components/PostReadingShell';
import type { PostNavItem } from '@/lib/content/types';

// The provider sits in a layout and outlives the page in it: from a chapter
// to its book, or from a post under /zh/ to anything else under /zh/. While
// it hides the menu and locks scrolling, the reader must be there instead.

const posts: PostNavItem[] = [1, 2].map((n) => ({ slug: `part-${n}`, title: `Part ${n}`, date: `2026-01-0${n}`, series: 'demo', locale: 'en' }));
// The same posts in two collections, in opposite order.
const collectionContexts = [
  { slug: 'picks', title: 'Picks', posts },
  { slug: 'best', title: 'Best', posts: [...posts].reverse() },
];

const EnterButton = () => <button onClick={useImmersiveReading().enter}>enter</button>;

type Page = 'part-1' | 'part-2' | 'series index';

function Site({ page, collection, standalone = false }: { page: Page; collection?: string; standalone?: boolean }) {
  const url = `/demo/${page}`;
  const navigation = { prev: null, next: posts[1], currentUrl: url, collectionContexts };
  return (
    <PathnameContext.Provider value={url}>
      <SearchParamsContext.Provider value={new URLSearchParams(collection ? { collection } : {})}>
        <LanguageProvider locale="en">
          <ImmersiveReadingProvider>
            <EnterButton />
            {page === 'series index' ? <p>all posts</p> : (
              <PostReadingShell
                key={page} // Next mounts a new page for each URL
                post={{ url, title: page, headings: [] }}
                {...(!standalone && { seriesSlug: 'demo', seriesTitle: 'Demo', seriesPosts: posts })}
                collectionContexts={collectionContexts}
                overlayArticle={<PostNavigation {...navigation} />}
              >
                <PostNavigation {...navigation} />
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
    // As ?immersive=1 does there. Nor may it open the reader on a later page.
    const { rerender } = render(<Site page="series index" />);
    fireEvent.click(screen.getByText('enter'));
    expect(state()).toEqual(CLOSED);
    rerender(<Site page="part-1" />);
    expect(state()).toEqual(CLOSED);
  });
});

describe('the reader follows one list', () => {
  /** Where the reader's links lead: its top bar and sidebar title, and previous/next. */
  const openReader = (site: Parameters<typeof Site>[0]) => {
    render(<Site {...site} />);
    fireEvent.click(screen.getByText('enter'));
    if (!state().reader) return null;
    const hrefs = (root: ParentNode) => [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    return {
      label: screen.getByRole('dialog').getAttribute('aria-label'),
      series: new Set(hrefs(document.body).filter((href) => href!.startsWith('/series/'))),
      navigation: hrefs(screen.getByRole('navigation', { name: /post navigation/i })),
    };
  };

  test('the series of the post', () => {
    expect(openReader({ page: 'part-1' })).toEqual({
      label: 'Demo', series: new Set(['/series/demo']), navigation: ['/demo/part-2?immersive=1'],
    });
  });

  for (const standalone of [false, true]) {
    test(`the collection it was opened from, for a post ${standalone ? 'without a series' : 'of a series'}`, () => {
      expect(openReader({ page: 'part-1', collection: 'best', standalone })).toEqual({
        label: 'Best', series: new Set(['/series/best']), navigation: ['/demo/part-2?collection=best&immersive=1'],
      });
    });
  }

  test('none: a post without a series, opened from no collection, has no reader', () => {
    expect(openReader({ page: 'part-1', standalone: true })).toBeNull();
  });

  test('previous and next on the normal page don\'t open the reader', () => {
    render(<Site page="part-1" />);
    expect(screen.getByRole('navigation', { name: /post navigation/i }).querySelector('a')!.getAttribute('href')).toBe('/demo/part-2');
  });
});
