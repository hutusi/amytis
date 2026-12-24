import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import { buildSlugRegistry } from '../../src/lib/content/discovery';
import { getAllSeries } from '../../src/lib/content/series';
import {
  collectSingleSegmentAliases,
  findSeriesByRedirectFrom,
  postsAcrossTrees,
  resolvePrefixedPost,
  resolveSeriesParam,
  resolveTopLevelSlug,
  seriesSlugParams,
  topLevelSlugParams,
} from '../../src/lib/route-aliases';
import { getReservedRouteSegments } from '../../src/lib/urls';
import { restoreEnvVar, setEnvVar } from '../helpers/env';

// Migration aliases: content that moved into a locale tree keeps its old
// unprefixed URLs alive as redirect pages targeting the /zh/ URL. Fixtures:
// - zh-original-demo declares redirectFrom "/old-zh-demo-path" (1-segment)
// - zh-demo-series index declares "/series/zh-demo-series-old"
// - di-yi-pian declares "/old-series/di-yi-pian" (2-segment)

describe('cross-tree migration aliases', () => {
  test('1-segment alias resolves to the /zh/ target and is generated', () => {
    const resolution = resolveTopLevelSlug('old-zh-demo-path');
    expect(resolution).toMatchObject({ kind: 'redirect', to: '/zh/posts/zh-original-demo' });
    expect(topLevelSlugParams().map(p => p.slug)).toContain('old-zh-demo-path');
  });

  test('2-segment alias resolves through the default-tree route to the /zh/ target', () => {
    const resolution = resolvePrefixedPost('old-series', 'di-yi-pian');
    expect(resolution).toMatchObject({ kind: 'redirect', to: '/zh/zh-demo-series/di-yi-pian' });
  });

  test('series alias redirects into the locale tree', () => {
    const found = findSeriesByRedirectFrom('/series/zh-demo-series-old');
    expect(found?.slug).toBe('zh-demo-series');
    expect(found?.data.locale).toBe('zh');

    const resolution = resolveSeriesParam('zh-demo-series-old');
    expect(resolution.kind).toBe('alias');
    if (resolution.kind === 'alias') {
      expect(resolution.canonicalSlug).toBe('zh-demo-series');
      expect(resolution.data.locale).toBe('zh');
    }

    expect(seriesSlugParams().map(p => p.slug)).toContain('zh-demo-series-old');
  });

  test('a folder left behind by the move is no series, and blocks nothing', () => {
    /** Run with a series folder on disk. The content memos start over when read under another NODE_ENV. */
    const withFolder = (slug: string, files: Record<string, string>, run: () => void) => {
      const folder = path.join(process.cwd(), 'content', 'series', slug);
      const env = { NODE_ENV: process.env.NODE_ENV, AMYTIS_ENABLE_PYTHON_RST: process.env.AMYTIS_ENABLE_PYTHON_RST };
      fs.mkdirSync(folder); // throws rather than touch a folder that exists
      try {
        for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text);
        setEnvVar('NODE_ENV', 'development');
        setEnvVar('AMYTIS_ENABLE_PYTHON_RST', '0');
        run();
      } finally {
        fs.rmSync(folder, { recursive: true, force: true });
        restoreEnvVar('NODE_ENV', env.NODE_ENV);
        restoreEnvVar('AMYTIS_ENABLE_PYTHON_RST', env.AMYTIS_ENABLE_PYTHON_RST);
        getAllSeries(); // read once more, or they would keep this folder
      }
    };

    withFolder('zh-demo-series-old', { 'cover.svg': '<svg/>' }, () => {
      expect(getAllSeries()).not.toHaveProperty('zh-demo-series-old');
      expect(seriesSlugParams()).toContainEqual({ slug: 'zh-demo-series-old' });
      expect(resolveSeriesParam('zh-demo-series-old').kind).toBe('alias');
    });
    // Nor does it claim a slug for wikilinks.
    withFolder('the-art-of-algorithms', {}, () => {
      expect(buildSlugRegistry().get('the-art-of-algorithms')?.type).toBe('post');
    });
    // With an index file it is a series, posts or not.
    withFolder('zh-demo-series-old', { 'index.mdx': '---\ntitle: Old\n---\n' }, () => {
      expect(getAllSeries()['zh-demo-series-old']).toEqual([]);
      expect(() => seriesSlugParams()).toThrow(/conflicts with an existing series/);
    });
  });

  test('alias scan domain spans every tree', () => {
    const slugs = postsAcrossTrees().map(p => `${p.locale}:${p.slug}`);
    expect(slugs).toContain('en:the-art-of-algorithms');
    expect(slugs).toContain('zh:zh-original-demo');
  });

  test('cross-tree alias collisions throw (strict build)', () => {
    const reserved = new Set(['claimed-alias']);
    const posts = [
      { slug: 'zh-post', series: undefined, redirectFrom: ['/claimed-alias'], locale: 'zh' },
    ];
    expect(() => collectSingleSegmentAliases(posts, reserved)).toThrow(/conflicts with an existing/);
  });

  test('locale-prefixed alias sources are rejected via reserved segments', () => {
    const posts = [{ slug: 'p', series: undefined, redirectFrom: ['/zh'] }];
    expect(() => collectSingleSegmentAliases(posts, new Set(getReservedRouteSegments()))).toThrow();
  });

  test('aliases never resolve under a locale prefix', () => {
    // /zh/old-zh-demo-path must 404 — the alias page lives unprefixed only.
    expect(resolvePrefixedPost('zh', 'old-zh-demo-path', 'zh')).toBeNull();
  });
});
