import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

// Next only prefetches in production builds, so what is checked here is what
// the page's navigation asks of <Link>: `false` is off, `null` and unset are
// Next's default (prefetch as soon as the link is in view).
function FakeLink({ prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean | null }) {
  return <a data-prefetch={String(prefetch)} {...props} />;
}

const realLink = { ...(await import('next/link')) };

let LanguageProvider: typeof import('@/components/LanguageProvider').LanguageProvider;
let Navbar: typeof import('@/components/Navbar').default;
let Footer: typeof import('@/components/Footer').default;
let NotFound: typeof import('@/app/not-found').default;
let RecentNotesSection: typeof import('@/components/RecentNotesSection').default;
let LatestWritingSection: typeof import('@/components/LatestWritingSection').default;
let CuratedSeriesSection: typeof import('@/components/CuratedSeriesSection').default;
let SelectedBooksSection: typeof import('@/components/SelectedBooksSection').default;

beforeAll(async () => {
  mock.module('next/link', () => ({ ...realLink, default: FakeLink }));
  LanguageProvider = (await import('@/components/LanguageProvider')).LanguageProvider;
  Navbar = (await import('@/components/Navbar')).default;
  Footer = (await import('@/components/Footer')).default;
  NotFound = (await import('@/app/not-found')).default;
  RecentNotesSection = (await import('@/components/RecentNotesSection')).default;
  LatestWritingSection = (await import('@/components/LatestWritingSection')).default;
  CuratedSeriesSection = (await import('@/components/CuratedSeriesSection')).default;
  SelectedBooksSection = (await import('@/components/SelectedBooksSection')).default;
});
afterAll(() => {
  mock.module('next/link', () => realLink);
});

const TWINS = { zh: ['/', '/posts/', '/series/'] };
const stubRouter: AppRouterInstance = {
  push: () => {}, replace: () => {}, prefetch: () => Promise.resolve(), back: () => {}, forward: () => {}, refresh: () => {},
  bfcacheId: 'test',
};
const show = (node: ReactNode, pathname = '/') =>
  render(
    <AppRouterContext.Provider value={stubRouter}>
      <PathnameContext.Provider value={pathname}>
        <LanguageProvider twinnedPaths={TWINS}>{node}</LanguageProvider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
const NAV = { seriesList: [{ name: 'Digital Garden', slug: 'digital-garden' }], booksList: [{ name: 'Sample Book', slug: 'sample-book' }] };

/** Every link that next/link would fetch ahead of a click. */
const eager = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('a[data-prefetch]')].filter((a) => a.dataset.prefetch !== 'false').map((a) => a.getAttribute('href'));

describe('navigation that is on every page fetches a page on intent only', () => {
  test.each(['/', '/zh/'])('the desktop menu on %s, closed dropdowns included', (at) => {
    show(<Navbar {...NAV} />, at);
    const menu = screen.getByTestId('desktop-nav');
    const links = [...menu.querySelectorAll<HTMLElement>('a[data-prefetch]')];
    const hrefs = links.map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining([at === '/' ? '/posts' : '/zh/posts', '/series/digital-garden', '/books/sample-book']));
    expect(eager(menu)).toEqual([]);

    for (const link of links) {
      fireEvent.mouseEnter(link);
      expect(link.dataset.prefetch).toBe('null');
    }
  });

  test('opening a dropdown fetches none of its pages', () => {
    show(<Navbar {...NAV} />);
    const menu = screen.getByTestId('desktop-nav');
    for (const toggle of within(menu).getAllByRole('button')) fireEvent.click(toggle);
    expect(eager(menu)).toEqual([]);
  });

  test('the phone menu keeps fetching the pages it shows once it is open', () => {
    show(<Navbar {...NAV} />);
    fireEvent.click(screen.getByRole('button', { name: /open menu/i }));
    const links = [...screen.getByTestId('mobile-nav-panel').querySelectorAll<HTMLElement>('a[data-prefetch]')];
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((a) => a.dataset.prefetch === 'undefined')).toBe(true);
  });

  test('the footer', () => {
    const { container } = show(<Footer />);
    expect(container.querySelectorAll('a[data-prefetch]').length).toBeGreaterThan(3);
    expect(eager(container)).toEqual([]);
    const about = container.querySelector<HTMLElement>('a[data-prefetch][href="/about"]')!;
    fireEvent.focus(about);
    expect(about.dataset.prefetch).toBe('null');
  });
});

test('the buttons of the 404 page have their pages ready', () => {
  const { container } = show(<NotFound />, '/missing/');
  expect(eager(container)).toEqual(['/archive', '/tags', '/']);
});

describe('home sections fetch their "all" page on intent only', () => {
  test('recent flows', () => {
    const { container } = show(<RecentNotesSection notes={[{ slug: '2026/01/01', date: '2026-01-01', excerpt: 'Text' }]} />);
    expect(container.querySelectorAll('a[data-prefetch]').length).toBe(2);
    expect(eager(container)).toEqual([]);
  });

  test('latest writing', () => {
    const post = { slug: 'a', title: 'A', date: '2026-01-01', excerpt: 'Text', category: 'Uncategorized', tags: [], authors: [], readingMinutes: 1, content: '', locale: 'en' };
    const { container } = show(<LatestWritingSection posts={[post] as unknown as ComponentProps<typeof LatestWritingSection>['posts']} locale="en" allPostsUrl="/posts" />);
    expect(container.querySelector('a[href="/posts"]')).not.toBeNull();
    expect(eager(container)).toEqual([]);
  });

  test('series and books', () => {
    const { container } = show(
      <>
        <CuratedSeriesSection allSeries={[{ name: 'demo', title: 'Demo', excerpt: '', url: '/series/demo', postCount: 1, topPosts: [], date: '2026-01-01' }]} maxItems={1} locale="en" />
        <SelectedBooksSection books={[{ slug: 'demo', title: 'Demo', authors: [], chapterCount: 1, date: '2026-01-01' }]} maxItems={1} locale="en" />
      </>,
    );
    expect(container.querySelector('a[href="/series"]')).not.toBeNull();
    expect(container.querySelector('a[href="/books"]')).not.toBeNull();
    expect(eager(container)).toEqual([]);
  });
});
