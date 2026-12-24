import { afterEach, describe, expect, test } from 'bun:test';
import { isValidElement, type ReactNode } from 'react';
import FlowPage from '../../src/app/flows/[year]/[month]/[day]/page';
import NoteDetailBody from '../../src/components/page-bodies/NoteDetailBody';
import PostLayout from '../../src/layouts/PostLayout';
import SimpleLayout from '../../src/layouts/SimpleLayout';
import { getAllFlows } from '../../src/lib/content/flows';
import { getAllNotes } from '../../src/lib/content/notes';
import { getPageBySlug, getPostBySlug } from '../../src/lib/content/posts';
import type { PostData } from '../../src/lib/content/types';
import { siteConfig } from '../../site.config';

/**
 * The absolute URL a page hands to its share buttons and comment widget. It is
 * built apart from the canonical link, so it can name another page unnoticed.
 */

const configuredBaseUrl = siteConfig.baseUrl;
const base = configuredBaseUrl.replace(/\/+$/, '');
afterEach(() => { siteConfig.baseUrl = configuredBaseUrl; });

/** Every URL passed as a URL prop anywhere in a rendered tree. A relative one is a mistake, so it counts too. */
function urlProps(node: ReactNode, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((child) => urlProps(child, found));
  if (!isValidElement<Record<string, unknown>>(node)) return found;
  for (const [name, value] of Object.entries(node.props)) {
    if (['url', 'postUrl', 'shareUrl'].includes(name) && typeof value === 'string') found.add(value);
    else if (isValidElement(value) || Array.isArray(value)) urlProps(value as ReactNode, found);
  }
  return found;
}

const commentable = (post: PostData | null): PostData => {
  if (!post) throw new Error('missing fixture');
  return { ...post, commentable: true };
};

describe('share and comment URLs name the page they are on', () => {
  for (const [locale, path] of [['en', '/about'], ['zh', '/zh/about']] as const) {
    test(`static page, ${locale}`, () => {
      const page = commentable(getPageBySlug('about', locale));
      expect([...urlProps(SimpleLayout({ post: page }))]).toEqual([`${base}${path}`]);
      expect([...urlProps(PostLayout({ post: page, locale, commentCategory: 'staticPages' }))]).toEqual([`${base}${path}`]);
    });
  }

  // The identifier is what Disqus goes by. Giscus uses the browser's path
  // (mapping="pathname"), so its threads are per language, whatever we pass.
  test('the Disqus identifier of a static page is the same in every language', () => {
    const slugs = (['en', 'zh'] as const).map((locale) => {
      const tree = JSON.stringify(SimpleLayout({ post: commentable(getPageBySlug('about', locale)) }));
      return tree.match(/"slug":"(pages\/[^"]*)"/)?.[1];
    });
    expect(slugs).toEqual(['pages/about', 'pages/about']);
  });

  test('a post with the simple layout uses its post URL', async () => {
    const { default: RenderPostPage } = await import('../../src/components/RenderPostPage');
    const post = { ...commentable(getPostBySlug('i18n-routing-considerations', 'zh')), layout: 'simple' };
    const tree = RenderPostPage({ post, locale: 'zh' });
    const layout = [tree.props.children].flat().find((c: ReactNode) => isValidElement(c) && c.type === SimpleLayout);
    expect([...urlProps(SimpleLayout(layout.props))]).toEqual([`${base}/zh/posts/i18n-routing-considerations`]);
  });
});

describe('a baseUrl written with a trailing slash', () => {
  test('adds no double slash to note and flow URLs', async () => {
    siteConfig.baseUrl = `${base}/`;
    const note = getAllNotes()[0];
    const flow = getAllFlows()[0];
    const [year, month, day] = flow.slug.split('/');
    const urls = [
      ...urlProps(NoteDetailBody({ locale: 'en', noteSlug: note.slug })),
      ...urlProps(await FlowPage({ params: Promise.resolve({ year, month, day }) })),
    ];
    expect(urls).toEqual([`${base}/notes/${note.slug}`, `${base}/flows/${flow.slug}`]);
  });
});
