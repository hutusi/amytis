import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, mock, test } from 'bun:test';
import { getAllTags, buildSlugRegistry, getBacklinks, indexBacklinks } from '../../src/lib/content/discovery';
import { getAggregatedPostsByTag, getAllPosts, getPostsByTag } from '../../src/lib/content/posts';
import { getAggregatedNotesByTag, getAllNotes, getNotesByTag } from '../../src/lib/content/notes';
import { getAllFlows, getFlowsByTag } from '../../src/lib/content/flows';
import { getPostUrl } from '../../src/lib/urls';
import { buildKnowledgeGraph } from '../../scripts/generate-knowledge-graph';

describe('Integration: discovery (slug registry, backlinks, tags)', () => {
  describe('buildSlugRegistry', () => {
    test('registers every post under its slug with a canonical post URL', () => {
      // The registry is keyed by BARE slug. Two posts in different series can
      // share one (e.g. "second-post" in rst-toctree and rst-toctree-precedence);
      // last write wins. So the entry for a post slug must be the canonical URL
      // of SOME post carrying that slug — not necessarily this one.
      const registry = buildSlugRegistry();
      const allPosts = getAllPosts();
      for (const post of allPosts) {
        const entry = registry.get(post.slug);
        expect(entry).toBeDefined();
        expect(['post', 'note', 'flow', 'series']).toContain(entry!.type);
        if (entry!.type === 'post') {
          const candidateUrls = allPosts
            .filter(p => p.slug === post.slug)
            .map(p => getPostUrl(p));
          expect(candidateUrls).toContain(entry!.url);
        }
      }
    });

    test('registers notes and their aliases pointing at the note URL', () => {
      const registry = buildSlugRegistry();
      for (const note of getAllNotes()) {
        const entry = registry.get(note.slug);
        expect(entry).toBeDefined();
        for (const alias of note.aliases) {
          const aliasEntry = registry.get(alias);
          expect(aliasEntry).toBeDefined();
          // Alias resolves to SOME entry; when the alias is unclaimed it
          // points at this note's URL.
          if (aliasEntry!.type === 'note' && aliasEntry!.url === `/notes/${note.slug}`) {
            expect(aliasEntry!.title).toBe(note.title);
          }
        }
      }
    });

    test('registers flows under their date slug', () => {
      const registry = buildSlugRegistry();
      for (const flow of getAllFlows()) {
        const entry = registry.get(flow.slug);
        expect(entry).toBeDefined();
        expect(entry!.url).toBe(`/flows/${flow.slug}`);
        expect(entry!.type).toBe('flow');
      }
    });

    test('series folders register with type series', () => {
      const registry = buildSlugRegistry();
      const seriesEntries = [...registry.values()].filter(e => e.type === 'series');
      expect(seriesEntries.length).toBeGreaterThan(0);
      for (const entry of seriesEntries) {
        expect(entry.url).toMatch(/^\/series\//);
        expect(entry.title.length).toBeGreaterThan(0);
      }
    });

    test('throws on a slug/alias collision instead of silently overwriting', () => {
      // Strict-build invariant: wikilink targets must be unambiguous. Two notes
      // where one's alias equals the other's slug is a collision and must throw
      // regardless of filesystem read order (slug-vs-alias collide either way).
      const notesDir = path.join(process.cwd(), 'content', 'notes');
      fs.mkdirSync(notesDir, { recursive: true });
      const noteA = path.join(notesDir, '__test-confl-a__.md');
      const noteB = path.join(notesDir, '__test-confl-b__.md');
      fs.writeFileSync(noteA, ['---', 'title: Conflict A', '---', '', 'A', ''].join('\n'), 'utf8');
      fs.writeFileSync(
        noteB,
        ['---', 'title: Conflict B', 'aliases: ["__test-confl-a__"]', '---', '', 'B', ''].join('\n'),
        'utf8',
      );

      try {
        expect(() => buildSlugRegistry()).toThrow(/collides/);
      } finally {
        fs.rmSync(noteA, { force: true });
        fs.rmSync(noteB, { force: true });
      }
    });

    test('throws on a duplicate flow slug (DD.md next to DD/index.md)', () => {
      // Both forms of the same day resolve to one YYYY/MM/DD slug; the walk
      // yields two flows and the registry must refuse the ambiguity instead
      // of silently keeping the last one.
      const dayDir = path.join(process.cwd(), 'content', 'flows', '1999', '01');
      fs.mkdirSync(path.join(dayDir, '01'), { recursive: true });
      const flowFile = path.join(dayDir, '01.md');
      const flowIndex = path.join(dayDir, '01', 'index.md');
      const body = ['---', 'title: Dup Flow', '---', '', 'x', ''].join('\n');
      fs.writeFileSync(flowFile, body, 'utf8');
      fs.writeFileSync(flowIndex, body, 'utf8');

      try {
        expect(() => buildSlugRegistry()).toThrow(/Flow slug "1999\/01\/01" collides/);
      } finally {
        fs.rmSync(path.join(process.cwd(), 'content', 'flows', '1999'), { recursive: true, force: true });
      }
    });
  });

  describe('getBacklinks', () => {
    test('every backlink source really contains a wikilink to the target', () => {
      const registry = buildSlugRegistry();
      const contentBySlug = new Map<string, string>();
      getAllPosts().forEach(p => contentBySlug.set(`post:${p.slug}`, p.content));
      getAllNotes().forEach(n => contentBySlug.set(`note:${n.slug}`, n.content));
      getAllFlows().forEach(f => contentBySlug.set(`flow:${f.slug}`, f.content));

      let checked = 0;
      for (const slug of registry.keys()) {
        for (const source of getBacklinks(slug)) {
          const sourceContent = contentBySlug.get(`${source.type}:${source.slug}`);
          expect(sourceContent).toBeDefined();
          const names = [slug, ...(getAllNotes().find(n => n.slug === slug)?.aliases ?? [])];
          expect(names.some(name => sourceContent!.includes(`[[${name}`))).toBe(true);
          expect(source.context.length).toBeGreaterThan(0);
          expect(source.context.length).toBeLessThanOrEqual(200);
          checked++;
        }
      }
      // The repo content includes wikilinks (notes feature) — if this drops
      // to zero the index is silently broken, not "clean".
      expect(checked).toBeGreaterThan(0);
    });

    test('a document never backlinks itself', () => {
      for (const note of getAllNotes()) {
        const sources = getBacklinks(note.slug);
        expect(sources.some(s => s.slug === note.slug && s.type === 'note')).toBe(false);
      }
    });

    test('a link by alias counts, one in a code sample does not, and the graph agrees', () => {
      const dir = path.join(process.cwd(), 'content', 'notes');
      const note = (name: string, frontmatter: string, body: string) => {
        const file = path.join(dir, `${name}.md`);
        fs.writeFileSync(file, `---\ntitle: "${name}"\n${frontmatter}---\n\n${body}\n`, 'utf8');
        return file;
      };
      const files = [
        note('zz-test-target', 'aliases: ["zz test alias"]\n', 'Itself: [[zz test alias]].'),
        note('zz-test-by-slug', '', 'See [[zz-test-target]].'),
        note('zz-test-by-alias', '', 'See [[zz test alias|that note]].'),
        note('zz-test-in-code', '', 'Write `[[zz-test-target]]`:\n\n```md\n[[zz test alias]]\n```'),
      ];
      try {
        const expected = ['zz-test-by-alias', 'zz-test-by-slug'];
        expect(getBacklinks('zz-test-target').map(b => b.slug).sort()).toEqual(expected);
        const { edges } = buildKnowledgeGraph();
        expect(edges.filter(e => e.target === '/notes/zz-test-target').map(e => e.source.replace('/notes/', '')).sort()).toEqual(expected);
      } finally {
        files.forEach(file => fs.rmSync(file, { force: true }));
      }
    });

    test('two posts that share a slug are two backlinks', () => {
      // Legal across series: their URLs differ.
      const post = (series: string, content: string) => ({ slug: 'intro', title: series, type: 'post' as const, url: `/${series}/intro`, content });
      const index = indexBacklinks(
        [post('alpha', 'See [[target]].'), post('beta', 'See [[alias]], and [[target]] again.')],
        new Map([['alias', 'target']]),
      );
      expect(index.get('target')!.map(b => b.url)).toEqual(['/alpha/intro', '/beta/intro']);
    });

    test('unknown slugs return an empty list', () => {
      expect(getBacklinks('definitely-not-a-real-slug-xyz')).toEqual([]);
    });
  });

  describe('getAllTags', () => {
    test('deduplicates tag casing — no two keys differ only by case', () => {
      const tags = Object.keys(getAllTags());
      const lowered = tags.map(t => t.toLowerCase());
      expect(new Set(lowered).size).toBe(lowered.length);
    });

    test('counts cover posts, flows, and notes', () => {
      const tags = getAllTags();
      const lower = new Set(Object.keys(tags).map(t => t.toLowerCase()));
      const sampleSources = [
        getAllPosts().flatMap(p => p.tags),
        getAllFlows().flatMap(f => f.tags),
        getAllNotes().flatMap(n => n.tags),
      ];
      for (const sourceTags of sampleSources) {
        for (const tag of sourceTags) {
          expect(lower.has(tag.toLowerCase())).toBe(true);
        }
      }
    });

    test('every generated tag resolves to content across posts, flows, and notes', () => {
      // The tag route generates a static param for every getAllTags() key with
      // dynamicParams=false, so any tag whose resolver finds nothing exports as
      // a 404. Note-only tags used to fail this because resolution ignored notes.
      // Mirrors tags/[tag]/page.tsx: post resolution runs over the aggregated
      // (default ∪ locale-original) domain, matching getAllTags' own domain.
      for (const tag of Object.keys(getAllTags())) {
        const total =
          getAggregatedPostsByTag(tag).length + getFlowsByTag(tag).length + getAggregatedNotesByTag(tag).length;
        expect(total).toBeGreaterThan(0);
      }
    });

    test('note-only tags resolve via notes, not posts or flows', () => {
      // These four tags exist solely on notes in the fixture content; before the
      // fix they returned zero posts+flows and 404'd.
      const noteOnlyTags = ['knowledge-management', 'zettelkasten', 'computer-science', 'fundamentals'];
      const present = noteOnlyTags.filter(
        tag => getPostsByTag(tag).length === 0 && getFlowsByTag(tag).length === 0,
      );
      expect(present.length).toBeGreaterThan(0); // guard against the fixtures drifting away
      for (const tag of present) {
        expect(getNotesByTag(tag).length).toBeGreaterThan(0);
      }
    });
  });
});

describe('Integration: discovery — disabled features', () => {
  // Notes and flows aren't built when `flow` is off, so nothing may link to
  // them: not a wikilink, not a "linked from" backlink on a post. The registry
  // and backlink index rebuild per call outside production (no memo to reset).
  test('notes and flows leave the wikilink registry and the backlinks', async () => {
    const features = await import('@/lib/features');
    const realFeatures = { ...features };
    // Non-vacuous: with the feature on, some post is backlinked from a note.
    const postSlugs = getAllPosts().map(p => p.slug);
    expect(postSlugs.some(slug => getBacklinks(slug).some(b => b.type === 'note'))).toBe(true);

    mock.module('@/lib/features', () => ({
      ...realFeatures,
      isFeatureEnabled: (feature: string) => feature !== 'flow' && realFeatures.isFeatureEnabled(feature as never),
    }));
    try {
      const types = new Set([...buildSlugRegistry().values()].map(e => e.type));
      expect(types.has('note')).toBe(false);
      expect(types.has('flow')).toBe(false);
      expect(types.has('post')).toBe(true);

      for (const slug of postSlugs) {
        expect(getBacklinks(slug).filter(b => b.type !== 'post')).toEqual([]);
      }
    } finally {
      mock.module('@/lib/features', () => realFeatures);
    }
  });

  test('series leave the wikilink registry of every tree when the series feature is off', async () => {
    const features = await import('@/lib/features');
    const realFeatures = { ...features };
    const seriesEntries = (locale?: string) => [...buildSlugRegistry(locale).values()].filter(e => e.type === 'series');
    // Non-vacuous: both the default tree and the zh overlay register series.
    expect(seriesEntries().length).toBeGreaterThan(0);
    expect(seriesEntries('zh').some(e => e.url.startsWith('/zh/series/'))).toBe(true);

    mock.module('@/lib/features', () => ({
      ...realFeatures,
      isFeatureEnabled: (feature: string) => feature !== 'series' && realFeatures.isFeatureEnabled(feature as never),
    }));
    try {
      expect(seriesEntries()).toEqual([]);
      expect(seriesEntries('zh')).toEqual([]);
      // Posts in a series still resolve.
      const seriesPost = getAllPosts().find(p => p.series);
      expect(buildSlugRegistry().get(seriesPost!.slug)?.type).toBe('post');
    } finally {
      mock.module('@/lib/features', () => realFeatures);
    }
  });
});
