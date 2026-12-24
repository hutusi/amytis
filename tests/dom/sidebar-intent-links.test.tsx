import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { resolveSeriesScope } from '@/lib/collections';
import type { PostNavItem } from '@/lib/content/types';

// Next only prefetches in production builds, so what is checked here is what
// these lists ask of <Link>: `false` is off, `null` is Next's default.
function FakeLink({ prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean | null }) {
  return <a data-prefetch={String(prefetch)} {...props} />;
}

const realLink = { ...(await import('next/link')) };
const realNavigation = { ...(await import('next/navigation')) };

let LanguageProvider: typeof import('@/components/LanguageProvider').LanguageProvider;
let BookSidebar: typeof import('@/components/BookSidebar').default;
let BookMobileNav: typeof import('@/components/BookMobileNav').default;
let PostSidebarView: typeof import('@/components/PostSidebar').PostSidebarView;
let ImmersiveSeriesSidebar: typeof import('@/components/ImmersiveSeriesSidebar').default;
let ImmersiveReadingProvider: typeof import('@/components/ImmersiveReadingProvider').ImmersiveReadingProvider;
let SeriesListView: typeof import('@/components/SeriesList').SeriesListView;

beforeAll(async () => {
  mock.module('next/link', () => ({ ...realLink, default: FakeLink }));
  mock.module('next/navigation', () => ({
    ...realNavigation,
    usePathname: () => '/posts/part-1/',
    useSearchParams: () => new URLSearchParams(),
  }));
  LanguageProvider = (await import('@/components/LanguageProvider')).LanguageProvider;
  BookSidebar = (await import('@/components/BookSidebar')).default;
  BookMobileNav = (await import('@/components/BookMobileNav')).default;
  PostSidebarView = (await import('@/components/PostSidebar')).PostSidebarView;
  ImmersiveSeriesSidebar = (await import('@/components/ImmersiveSeriesSidebar')).default;
  ImmersiveReadingProvider = (await import('@/components/ImmersiveReadingProvider')).ImmersiveReadingProvider;
  SeriesListView = (await import('@/components/SeriesList')).SeriesListView;
});

afterAll(() => {
  mock.module('next/link', () => realLink);
  mock.module('next/navigation', () => realNavigation);
});

const posts: PostNavItem[] = [
  { slug: 'part-1', title: 'Part One', date: '2026-01-01', series: 'demo' },
  { slug: 'part-2', title: 'Part Two', date: '2026-01-02', series: 'demo' },
  { slug: 'part-3', title: 'Part Three', date: '2026-01-03', series: 'demo' },
];

function expectIntentPrefetch(link: HTMLElement) {
  expect(link.getAttribute('data-prefetch')).toBe('false');
  fireEvent.mouseEnter(link);
  expect(link.getAttribute('data-prefetch')).toBe('null');
}

describe('sidebar and series list links prefetch on intent only', () => {
  beforeAll(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }
  });

  test('BookSidebar chapter links wait for hover', () => {
    render(
      <LanguageProvider>
        <BookSidebar
          bookSlug="demo"
          bookTitle="Demo Book"
          toc={[
            { title: 'Chapter One', id: 'ch-1' },
            { title: 'Chapter Two', id: 'ch-2' },
          ]}
          chapters={[
            { title: 'Chapter One', id: 'ch-1' },
            { title: 'Chapter Two', id: 'ch-2' },
          ]}
          currentChapter="ch-1"
        />
      </LanguageProvider>,
    );
    expectIntentPrefetch(screen.getByRole('link', { name: 'Chapter Two' }));
  });

  test('BookMobileNav rows wait for hover or touch once expanded; previous and next do not', () => {
    const chapters = [1, 2, 3, 4].map((n) => ({ title: `Chapter ${n}`, id: `ch-${n}` }));
    render(
      <LanguageProvider>
        <BookMobileNav bookSlug="demo" bookTitle="Demo Book" toc={chapters} chapters={chapters} currentChapter="ch-2" />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button'));
    expectIntentPrefetch(screen.getByRole('link', { name: 'Chapter 4' }));
    const row = screen.getAllByRole('link', { name: /Chapter 3/ }).at(-1)!;
    expect(row.getAttribute('data-prefetch')).toBe('false');
    fireEvent.touchStart(row);
    expect(row.getAttribute('data-prefetch')).toBe('null');
    expect(screen.getAllByRole('link', { name: /Chapter 3/ })[0].getAttribute('data-prefetch')).toBe('undefined');
  });

  test('PostSidebarView series links wait for hover', () => {
    render(
      <LanguageProvider>
        <PostSidebarView
          seriesSlug="demo"
          seriesTitle="Demo Series"
          posts={posts}
          currentUrl="/demo/part-2/"
          headings={[]}
          collectionParam={null}
        />
      </LanguageProvider>,
    );
    expectIntentPrefetch(screen.getByRole('link', { name: /Part Three/ }));
  });

  test('ImmersiveSeriesSidebar links wait for hover', () => {
    render(
      <LanguageProvider>
        <ImmersiveReadingProvider>
          <ImmersiveSeriesSidebar
            scope={resolveSeriesScope({ seriesSlug: 'demo', seriesTitle: 'Demo Series', posts, collectionParam: null, currentUrl: '/demo/part-2/', locale: 'en' })!}
            currentUrl="/demo/part-2/"
          />
        </ImmersiveReadingProvider>
      </LanguageProvider>,
    );
    expectIntentPrefetch(screen.getByRole('link', { name: 'Part Three' }));
  });

  test('SeriesListView links wait for hover once expanded', () => {
    render(
      <LanguageProvider>
        <SeriesListView
          seriesSlug="demo"
          seriesTitle="Demo Series"
          posts={posts}
          currentUrl="/demo/part-2/"
          collectionParam={null}
        />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /All Articles/ }));
    expectIntentPrefetch(screen.getByRole('link', { name: /Part Three/ }));
  });
});