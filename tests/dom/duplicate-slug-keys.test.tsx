import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { render, screen } from '@testing-library/react';
import { LanguageProvider } from '@/components/LanguageProvider';
import PostList from '@/components/PostList';
import SeriesCatalog from '@/components/SeriesCatalog';
import Backlinks from '@/components/Backlinks';
import NoteSidebar from '@/components/NoteSidebar';
import type { PostData, PostListItem } from '@/lib/content/types';

// Two series may each have an `intro` post: legal, since their URLs differ.
// A list that mixes them must not key by bare slug, or React warns, and may
// drop or duplicate a card when the list changes.
const item = (series: string): PostListItem => ({
  slug: 'intro', title: `Intro to ${series}`, date: '2026-01-01', excerpt: '', category: 'Tech', tags: [], series, readingMinutes: 1, locale: 'en',
});
const posts = [item('alpha'), item('beta')];
const backlinks = posts.map(({ slug, title, series }) => ({ slug, title, type: 'post' as const, url: `/${series}/${slug}`, context: '' }));

let errors: ReturnType<typeof spyOn<Console, 'error'>>;
beforeEach(() => { errors = spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { errors.mockRestore(); });

describe('lists that mix series', () => {
  test.each([
    ['PostList', <PostList key="l" posts={posts} locale="en" />],
    ['SeriesCatalog', <SeriesCatalog key="c" posts={posts as PostData[]} locale="en" />],
    ['Backlinks', <Backlinks key="b" backlinks={backlinks} locale="en" />],
    ['NoteSidebar', <NoteSidebar key="n" backlinks={backlinks} headings={[]} showToc={false} />],
  ])('%s shows both posts that share a slug, without a key warning', (_name, list) => {
    render(<LanguageProvider>{list}</LanguageProvider>);
    expect(screen.getByText('Intro to alpha')).toBeTruthy();
    expect(screen.getByText('Intro to beta')).toBeTruthy();
    expect(errors.mock.calls.map(args => String(args[0])).filter(message => message.includes('same key'))).toEqual([]);
  });
});
