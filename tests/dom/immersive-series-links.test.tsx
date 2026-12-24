import { describe, expect, test } from 'bun:test';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PathnameContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ImmersiveReadingProvider, useImmersiveReading } from '@/components/ImmersiveReadingProvider';
import { LanguageProvider } from '@/components/LanguageProvider';
import PostReadingShell from '@/components/PostReadingShell';
import type { CollectionContext, PostNavItem } from '@/lib/content/types';
import { getPostUrl } from '@/lib/urls';

// The overlay is a second set of links to the same places as the normal
// page. In a translated series each must stay in that language's tree: the
// series may exist nowhere else.

const EnterButton = () => <button onClick={useImmersiveReading().enter}>enter</button>;

const postsIn = (locale: string): PostNavItem[] =>
  [1, 2, 3].map((n) => ({ slug: `part-${n}`, title: `Part ${n}`, date: `2026-01-0${n}`, series: 'demo', locale }));

function renderReader(locale: 'en' | 'zh', { query = '', collections = [] as CollectionContext[] } = {}) {
  const posts = postsIn(locale);
  render(
    <PathnameContext.Provider value={getPostUrl(posts[1])}>
      <SearchParamsContext.Provider value={new URLSearchParams(query)}>
        <LanguageProvider locale={locale}>
          <ImmersiveReadingProvider>
            <EnterButton />
            <PostReadingShell
              post={{ url: getPostUrl(posts[1]), title: 'Part 2', headings: [] }}
              seriesSlug="demo"
              seriesTitle="Demo Series"
              seriesPosts={posts}
              collectionContexts={collections}
              overlayArticle={<p>article</p>}
            >
              <p>normal page</p>
            </PostReadingShell>
          </ImmersiveReadingProvider>
        </LanguageProvider>
      </SearchParamsContext.Provider>
    </PathnameContext.Provider>,
  );
  fireEvent.click(screen.getByText('enter'));
  return screen.getAllByRole('link').map((a) => a.getAttribute('href'));
}

describe('links of the immersive series reader', () => {
  test('stay in the default tree for a default-language post', () => {
    expect(new Set(renderReader('en'))).toEqual(new Set([
      '/series/demo', '/series',
      '/demo/part-1?immersive=1', '/demo/part-2?immersive=1', '/demo/part-3?immersive=1',
    ]));
  });

  test('stay in the /zh tree for a Chinese post', () => {
    expect(new Set(renderReader('zh'))).toEqual(new Set([
      '/zh/series/demo', '/zh/series',
      '/zh/demo/part-1?immersive=1', '/zh/demo/part-2?immersive=1', '/zh/demo/part-3?immersive=1',
    ]));
  });

  test('follow the collection the post was opened from', () => {
    const picks = { slug: 'picks', title: 'Picks', posts: postsIn('zh').reverse() };
    const hrefs = renderReader('zh', { query: 'collection=picks', collections: [picks] });
    expect(hrefs).toContain('/zh/series/picks');
    expect(hrefs).not.toContain('/zh/series/demo');
    expect(hrefs).toContain('/zh/demo/part-3?collection=picks&immersive=1');
    const sidebar = screen.getAllByRole('complementary').at(-1)!; // inside the reader's own frame
    expect(within(sidebar).getByText('Picks')).toBeTruthy();
    expect(sidebar.textContent).toContain('2/3');
  });
});
