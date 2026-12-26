import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, mock, test } from 'bun:test';
import { getAllTags, buildSlugRegistry, getBacklinks, indexBacklinks } from '../../src/lib/content/discovery';
import { getAggregatedPostsByTag, getAllPosts, getPostsByTag } from '../../src/lib/content/posts';
import { getAggregatedNotesByTag, getAllNotes, getNotesByTag } from '../../src/lib/content/notes';
import { getAllFlows, getFlowsByTag } from '../../src/lib/content/flows';
import { getFlowUrl, getNoteUrl, getPostUrl } from '../../src/lib/urls';
import { buildKnowledgeGraph } from '../../scripts/generate-knowledge-graph';
import RenderPostPage from '../../src/components/RenderPostPage';
import { renderAsync } from '../../src/test-utils/render';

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

    test('every kind of page brings the excerpt its preview shows', () => {
      const registry = buildSlugRegistry();
      const note = getAllNotes().find(n => n.aliases.length > 0 && n.excerpt)!;
      expect(registry.get(note.slug)!.excerpt).toBe(note.excerpt);
      expect(registry.get(note.aliases[0])!.excerpt).toBe(note.excerpt);
      const flow = getAllFlows().find(f => f.excerpt)!;
      expect(registry.get(flow.slug)!.excerpt).toBe(flow.excerpt);
      const post = getAllPosts().find(p => p.excerpt && registry.get(p.slug)!.url === getPostUrl(p))!;
      expect(registry.get(post.slug)!.excerpt).toBe(post.excerpt);
      expect([...registry.values()].some(e => e.type === 'series' && e.excerpt)).toBe(true);
      // A Chinese page's link shows the Chinese page it opens.
      const zh = buildSlugRegistry('zh');
      const twin = getAllPosts('zh').find(p => p.slug === 'welcome-to-amytis')!;
      expect(zh.get('welcome-to-amytis')).toMatchObject({ title: twin.title, excerpt: twin.excerpt });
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
    test('every backlink source really contains a wikilink that opens the page', () => {
      const registry = buildSlugRegistry();
      const contentByUrl = new Map<string, string>();
      getAllPosts().forEach(p => contentByUrl.set(getPostUrl(p), p.content));
      getAllNotes().forEach(n => contentByUrl.set(getNoteUrl(n.slug), n.content));
      getAllFlows().forEach(f => contentByUrl.set(getFlowUrl(f.slug), f.content));
      // Every name a page can be linked by: its slug and a note's aliases.
      const namesByUrl = new Map<string, string[]>();
      registry.forEach(({ url }, name) => namesByUrl.set(url, [...(namesByUrl.get(url) ?? []), name]));

      let checked = 0;
      for (const [url, names] of namesByUrl) {
        for (const source of getBacklinks(url)) {
          const sourceContent = contentByUrl.get(source.url);
          expect(sourceContent).toBeDefined();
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

    test('the backlinks and the knowledge graph hold the same links', () => {
      const pages = [
        ...getAllPosts().map(p => getPostUrl(p)),
        ...getAllNotes().map(n => getNoteUrl(n.slug)),
        ...getAllFlows().map(f => getFlowUrl(f.slug)),
      ];
      const inPanels = pages.flatMap(url => getBacklinks(url).map(b => `${b.url} → ${url}`));
      // The graph also has the originals of other locale trees as sources.
      const inGraph = buildKnowledgeGraph().edges
        .filter(e => e.type === 'wikilink' && pages.includes(e.source))
        .map(e => `${e.source} → ${e.target}`);
      expect(inPanels.length).toBeGreaterThan(0);
      expect(inPanels.sort()).toEqual(inGraph.sort());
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
        expect(getBacklinks('/notes/zz-test-target').map(b => b.slug).sort()).toEqual(expected);
        const { edges } = buildKnowledgeGraph();
        expect(edges.filter(e => e.target === '/notes/zz-test-target').map(e => e.source.replace('/notes/', '')).sort()).toEqual(expected);
      } finally {
        files.forEach(file => fs.rmSync(file, { force: true }));
      }
    });

    test.each(['markdown', 'rst'] as const)('a simple-layout %s post links what it counts as a backlink', async sourceFormat => {
      const note = getAllNotes()[0];
      const post = {
        ...getAllPosts()[0],
        layout: 'simple',
        headings: [],
        sourceFormat,
        renderedHtml: undefined,
        content: `See [[${note.slug}]].`,
      };
      const html = await renderAsync(RenderPostPage({ post, locale: post.locale }));
      expect(html).toMatch(new RegExp(`<a href="${getNoteUrl(note.slug)}/?" class="wikilink wikilink--resolved[^"]*">`));
      expect(html).not.toContain('[[');
    });

    describe('posts that share a slug', () => {
      // Legal across series: their URLs differ. [[intro]] can only open one of
      // them, here alpha's.
      const post = (series: string, content: string) => ({ slug: 'intro', title: series, type: 'post' as const, url: `/${series}/intro`, content });
      const registry = new Map([
        ['intro', { url: '/alpha/intro', title: 'Intro' }],
        ['target', { url: '/notes/target', title: 'Target' }],
        ['alias', { url: '/notes/target', title: 'Target' }],
      ]);
      const sources = (index: ReturnType<typeof indexBacklinks>, url: string) => (index.get(url) ?? []).map(b => b.url);

      test('are two backlinks of a page they both link to', () => {
        const index = indexBacklinks([post('alpha', 'See [[target]].'), post('beta', 'See [[alias]], and [[target]] again.')], registry);
        expect(sources(index, '/notes/target')).toEqual(['/alpha/intro', '/beta/intro']);
      });

      test('can link to each other, and only the one the link opens gets the backlink', () => {
        const index = indexBacklinks([post('alpha', 'Itself: [[intro]].'), post('beta', 'See [[intro]].')], registry);
        expect(sources(index, '/alpha/intro')).toEqual(['/beta/intro']);
        expect(sources(index, '/beta/intro')).toEqual([]);
      });
    });

    test('the quoted context surrounds the link and reads like the page: its title, no Markdown marks', () => {
      const content = `Unrelated opening.\n\n${'Filler words. '.repeat(20)}\n\n## Close by\n\n**The link** is [[q&amp;a]] in \`code\`.`;
      const index = indexBacklinks([{ slug: 's', title: 's', type: 'note', url: '/notes/s', content }], new Map([['q&a', { url: '/notes/qa', title: 'Questions & Answers' }]]));
      const [{ context }] = index.get('/notes/qa')!;
      expect(context).toEndWith('Close by\nThe link is Questions & Answers in code.');
      expect(context).not.toContain('Unrelated');
    });

    // The two lines of the note sidebar hold some 90 letters, or half as many
    // Chinese characters.
    test.each([
      ['English, cut inside a word', 'many filler words '.repeat(20), 'Its Title', 'many filler words '.repeat(2)],
      ['Chinese', '前面还有很多文字，'.repeat(20), '它的标题', '字，前面还有很多文字，前面还有很多文字，'],
      ['a little Chinese, then an English title', '字'.repeat(39), 'Its Title', '字'.repeat(20)],
      ['a little Chinese, then a Chinese title', '字'.repeat(39), '它的标题', '字'.repeat(20)],
      ['Chinese, cut inside an English word', `我们用Tailwind${'字'.repeat(18)}`, 'Its Title', '字'.repeat(18)],
      ['Chinese characters outside the BMP', '𠮷'.repeat(39), '它的标题', '𠮷'.repeat(20)],
    ])('a quote keeps a short lead-in, so the note sidebar shows the link: %s', (_name, before, title, lead) => {
      for (const after of [' and more of them'.repeat(20), '后面也有很多文字，'.repeat(20)]) {
        const content = `${before}[[target]]${after}`;
        const index = indexBacklinks([{ slug: 's', title: 's', type: 'note', url: '/notes/s', content }], new Map([['target', { url: '/notes/target', title }]]));
        const [{ context }] = index.get('/notes/target')!;
        expect(context).toStartWith(`${lead}${title}${after.slice(0, 80)}`);
      }
    });

    test('a page nothing links to has an empty list', () => {
      expect(getBacklinks('/posts/definitely-not-a-real-post-xyz')).toEqual([]);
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
    const postUrls = getAllPosts().map(p => getPostUrl(p));
    expect(postUrls.some(url => getBacklinks(url).some(b => b.type === 'note'))).toBe(true);

    mock.module('@/lib/features', () => ({
      ...realFeatures,
      isFeatureEnabled: (feature: string) => feature !== 'flow' && realFeatures.isFeatureEnabled(feature as never),
    }));
    try {
      const types = new Set([...buildSlugRegistry().values()].map(e => e.type));
      expect(types.has('note')).toBe(false);
      expect(types.has('flow')).toBe(false);
      expect(types.has('post')).toBe(true);

      for (const url of postUrls) {
        expect(getBacklinks(url).filter(b => b.type !== 'post')).toEqual([]);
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
