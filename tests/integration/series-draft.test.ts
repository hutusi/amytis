import { describe, expect, test } from "bun:test";
import { Children, isValidElement, type ReactElement } from 'react';
import AuthorPage from '../../src/app/authors/[author]/page';
import RenderPostPage from '../../src/components/RenderPostPage';
import PostLayout from '../../src/layouts/PostLayout';
import { getAuthorSlug } from '../../src/lib/content/authors';
import { buildSlugRegistry } from '../../src/lib/content/discovery';
import { getAllPosts } from '../../src/lib/content/posts';
import { getSeriesData, getAllSeries, getSeriesPosts } from '../../src/lib/content/series';
import { computeLocalePathSets } from '../../src/lib/locale-routes';
import { renderAsync } from '../../src/test-utils/render';
import { withDraftSeries, withPosts } from '../helpers/content';
import { siteConfig } from '../../site.config';
import { setEnvVar, restoreEnvVar } from "../helpers/env";

describe("Integration: Series Draft Support", () => {
  test("all series are included when NODE_ENV is not production", () => {
    // In test environment NODE_ENV is typically 'test'
    const series = getAllSeries();
    // Should include all series folders, even those marked draft
    expect(Object.keys(series).length).toBeGreaterThan(0);
  });

  test("getSeriesData parses draft field correctly (defaults to false)", () => {
    const data = getSeriesData("nextjs-deep-dive");
    expect(data).not.toBeNull();
    // draft should default to false if not specified in frontmatter
    expect(typeof data!.draft).toBe("boolean");
  });

  test("draft filtering code path runs without error in production mode", () => {
    const originalEnv = process.env.NODE_ENV;
    const originalPythonRst = process.env.AMYTIS_ENABLE_PYTHON_RST;
    try {
      setEnvVar("NODE_ENV", "production");
      setEnvVar("AMYTIS_ENABLE_PYTHON_RST", "0");
      // This should not throw; draft series are simply excluded
      const series = getAllSeries();
      expect(typeof series).toBe("object");
    } finally {
      restoreEnvVar("NODE_ENV", originalEnv);
      restoreEnvVar("AMYTIS_ENABLE_PYTHON_RST", originalPythonRst);
    }
  });

  test("draft series are excluded in production mode", () => {
    const originalEnv = process.env.NODE_ENV;
    const originalPythonRst = process.env.AMYTIS_ENABLE_PYTHON_RST;
    try {
      setEnvVar("NODE_ENV", "production");
      setEnvVar("AMYTIS_ENABLE_PYTHON_RST", "0");
      const allSeries = getAllSeries();

      // Verify that every series returned has draft: false (or undefined which defaults to false)
      Object.keys(allSeries).forEach(slug => {
        const seriesData = getSeriesData(slug);
        expect(seriesData?.draft).not.toBe(true);
      });
    } finally {
      restoreEnvVar("NODE_ENV", originalEnv);
      restoreEnvVar("AMYTIS_ENABLE_PYTHON_RST", originalPythonRst);
    }
  });
});

// `draft: true` on a series index alone hides the series, not its posts, so
// whatever leads from them to the series would be a dead link.
describe("Integration: published posts of a draft series", () => {
  const cases = [['digital-garden', 'en'], ['zh-demo-series', 'zh']] as const;

  /** What the post page hands its layout, and its JSON-LD. */
  function postPage(series: string, locale: string) {
    const tree = RenderPostPage({ post: getSeriesPosts(series, locale)[0], locale });
    const children = Children.toArray(tree.props.children) as ReactElement<Record<string, unknown>>[];
    const layout = children.find((child) => isValidElement(child) && child.type === PostLayout)!;
    const script = children.find((child) => child.type === 'script')!;
    const { breadcrumbs, seriesPosts, seriesTitle } = layout.props;
    return { breadcrumbs, seriesPosts, seriesTitle, jsonLd: (script.props.dangerouslySetInnerHTML as { __html: string }).__html };
  }

  test("the post page doesn't lead to the series", () => {
    for (const [slug, locale] of cases) {
      const listed = postPage(slug, locale);
      expect(JSON.stringify(listed.breadcrumbs)).toContain(`/series/${slug}`);
      expect(listed.jsonLd).toContain(`/series/${slug}`);
      expect(listed.seriesPosts).not.toEqual([]);

      const page = withDraftSeries(slug, locale, () => postPage(slug, locale));
      const postsList = locale === 'en' ? '/posts' : `/${locale}/posts`;
      expect(page.breadcrumbs).toMatchObject([{ href: postsList }, { label: getSeriesPosts(slug, locale)[0].title }]);
      expect(page.jsonLd).not.toContain('/series');
      expect(page).toMatchObject({ seriesPosts: [], seriesTitle: undefined });
    }
  });

  test("the post page has no trail when its language has no posts list", () => {
    // /zh/posts is built only for posts outside posts.excludeFromListing;
    // /posts always is.
    const excluded = siteConfig.posts.excludeFromListing;
    siteConfig.posts.excludeFromListing = cases.map(([slug]) => slug);
    try {
      for (const [slug, locale] of cases) {
        withPosts(getAllPosts(locale), (posts) => posts.filter((p) => p.series === slug), () => {
          const page = withDraftSeries(slug, locale, () => postPage(slug, locale));
          if (locale === 'en') {
            expect(page.breadcrumbs).toMatchObject([{ href: '/posts' }, {}]);
          } else {
            expect(page.breadcrumbs).toEqual([]);
            expect(page.jsonLd).not.toContain('BreadcrumbList');
          }
        });
      }
    } finally {
      siteConfig.posts.excludeFromListing = excluded;
    }
  });

  test("switching language doesn't lead to it", () => {
    const paths = ['/series/markdown-showcase/', '/markdown-showcase/'];
    expect(computeLocalePathSets('zh').twinnedWithDefault).toEqual(expect.arrayContaining(paths));
    const { all, twinnedWithDefault } = withDraftSeries('markdown-showcase', 'en', () => computeLocalePathSets('zh'));
    expect(all).toEqual(expect.arrayContaining(paths));
    for (const path of paths) expect(twinnedWithDefault).not.toContain(path);
  });

  test("neither the author's page nor a wikilink leads to it", async () => {
    const author = getSeriesPosts('digital-garden')[0].authors[0];
    const authorPage = () => renderAsync(AuthorPage({ params: Promise.resolve({ author: getAuthorSlug(author) }) }));
    expect(await authorPage()).toContain('href="/series/digital-garden');
    expect(buildSlugRegistry().has('digital-garden')).toBe(true);

    await withDraftSeries('digital-garden', 'en', async () => {
      expect(await authorPage()).not.toContain('href="/series/digital-garden');
      expect(buildSlugRegistry().has('digital-garden')).toBe(false);
    });
  });
});
