import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { findConnections, getBacklinks, getConnections, indexBacklinks, type ConnectedPage } from '../../src/lib/content/discovery';
import { getAllNotes } from '../../src/lib/content/notes';
import { getNoteUrl } from '../../src/lib/urls';
import { getTranslator } from '../../src/lib/i18n';
import Connections, { layoutConnections, MAX_CONNECTIONS } from '../../src/components/Connections';
import { LanguageProvider } from '../../src/components/LanguageProvider';
import NoteDetailBody from '../../src/components/page-bodies/NoteDetailBody';
import { renderAsync } from '../../src/test-utils/render';

const note = (slug: string, content = ''): ConnectedPage & { slug: string; content: string } =>
  ({ slug, title: slug.toUpperCase(), type: 'note', url: `/notes/${slug}`, content });

function connect(documents: ReturnType<typeof note>[], incoming?: boolean, aliases: Record<string, string> = {}) {
  const registry = new Map<string, ConnectedPage>(documents.map(d => [d.slug, d]));
  for (const [alias, slug] of Object.entries(aliases)) registry.set(alias, registry.get(slug)!);
  const { pages, links } = findConnections('/notes/me', indexBacklinks(documents, registry), registry, incoming);
  return { pages: pages.map(p => p.title), links: links.map(([a, b]) => `${pages[a].title}–${pages[b].title}`) };
}

describe('findConnections', () => {
  test('a note without links has none', () => {
    expect(connect([note('me', 'Text.'), note('a', '[[b]]'), note('b')])).toEqual({ pages: [], links: [] });
  });

  test('links in both directions count, once each, and pages two links away do not', () => {
    const documents = [note('me', '[[out]] [[both]] [[both]]'), note('out', '[[far]]'), note('both', '[[me]]'), note('in', '[[me]]'), note('far')];
    expect(connect(documents)).toEqual({ pages: ['BOTH', 'OUT', 'IN'], links: [] });
  });

  test('the links among them come along, whichever way they point', () => {
    const documents = [note('me', '[[a]] [[b]] [[c]]'), note('a', '[[b]]'), note('b', '[[a]]'), note('c', '[[a]] [[far]]'), note('far', '[[b]]')];
    expect(connect(documents)).toEqual({ pages: ['A', 'B', 'C'], links: ['A–B', 'A–C'] });
  });

  test('an alias reaches its note, a link to itself or to nowhere does not count', () => {
    const documents = [note('me', '[[me]] [[self]] [[gone]] [[other name]] [[a]]'), note('a')];
    expect(connect(documents, true, { 'other name': 'a', self: 'me' })).toEqual({ pages: ['A'], links: [] });
  });

  test('without incoming links, those pages stay unknown', () => {
    const documents = [note('me', '[[out]] [[both]]'), note('out'), note('both', '[[me]]'), note('in', '[[me]] [[out]]')];
    expect(connect(documents, false)).toEqual({ pages: ['OUT', 'BOTH'], links: [] });
  });
});

describe('layoutConnections', () => {
  const LABEL = 16;
  test.each(Array.from({ length: MAX_CONNECTIONS }, (_, i) => i + 1))('%i: labels and dots keep clear of each other', count => {
    const { height, center, spots } = layoutConnections(count);
    expect(spots).toHaveLength(count);
    const labels = [
      { left: center.x + 16, right: 264, top: center.y - LABEL / 2 }, // "This note"
      ...spots.map(({ from, to, y, above }) => ({ left: from, right: to, top: above ? y - 27 : y + 11 })),
    ];
    labels.forEach((a, i) => {
      expect(a.top).toBeGreaterThanOrEqual(0);
      expect(a.top + LABEL).toBeLessThanOrEqual(height);
      for (const b of labels.slice(i + 1)) {
        const overlap = a.left < b.right && b.left < a.right && a.top < b.top + LABEL && b.top < a.top + LABEL;
        expect(overlap).toBe(false);
      }
      for (const dot of [center, ...spots]) {
        const covered = dot.x > a.left && dot.x < a.right && dot.y + 7 > a.top && dot.y - 7 < a.top + LABEL;
        expect(covered).toBe(false);
      }
    });
  });
});

describe('the graph', () => {
  const pages = (count: number): ConnectedPage[] =>
    Array.from({ length: count }, (_, i) => ({ url: `/posts/p${i}`, type: i % 2 ? 'post' : 'series', title: `Page ${i} <b>` }));
  const draw = (connected: ConnectedPage[], locale = 'en', links: [number, number][] = []) =>
    renderAsync(createElement(Connections, { connections: { pages: connected, links }, locale }), { locale });
  const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1]);

  test.each([1, 3, MAX_CONNECTIONS])('%i connections are all links', async count => {
    const html = await draw(pages(count));
    expect(hrefs(html)).toEqual(['/graph', ...pages(count).map(p => p.url)]);
    expect(html).toContain('Page 0 &lt;b&gt;');
    expect(html.match(/<path /g)).toHaveLength(count);
    expect(html).not.toContain('more');
    // Each has a size, or keyboard focus wouldn't scroll to it (tests/e2e/desktop/connections.spec.ts).
    expect(html.match(/<a [^>]*style="[^"]*width:[^"]*height:/g)).toHaveLength(count);
  });

  test('20 connections show the first ones and link to the rest', async () => {
    // Links to pages that aren't shown are left out too.
    const html = await draw(pages(20), 'en', [[0, 1], [0, 19]]);
    expect(hrefs(html)).toEqual(['/graph', ...pages(MAX_CONNECTIONS).map(p => p.url), '/graph']);
    expect(html).toContain('+12 more');
    expect(html.match(/<path /g)).toHaveLength(MAX_CONNECTIONS + 1);
  });

  test.each([
    { locale: 'en', texts: ['Connections', 'Full graph', 'This note', '+1 more', 'Flow, 2026-02-10', 'Flow: 2026-02-10'] },
    { locale: 'zh', texts: ['关联', '完整图谱', '本笔记', '还有 1 个', '随笔 2026-02-10', '随笔: 2026-02-10'] },
  ])('$locale: speaks the language of the page', async ({ locale, texts }) => {
    const flow: ConnectedPage = { url: '/flows/2026/02/10', type: 'flow', title: '2026-02-10' };
    const html = await draw([flow, ...pages(MAX_CONNECTIONS)], locale);
    for (const text of texts) expect(html).toContain(text);
  });

  test('a flow with a title of its own goes by it', async () => {
    const html = await draw([{ url: '/flows/2026/02/10', type: 'flow', title: 'Reading day' }]);
    expect(html).toContain('>Reading day<');
  });
});

describe('note pages', () => {
  const page = async (slug: string, locale: 'en' | 'zh' = 'en') =>
    (await renderAsync(createElement(LanguageProvider, { locale, children: await NoteDetailBody({ locale, noteSlug: slug }) }))).replace(/<!-- -->/g, '');
  const count = (html: string, text: string) => html.split(text).length - 1;

  // A small Chinese garden, as the site has no Chinese notes of its own.
  const dir = path.join(process.cwd(), 'content', 'zh', 'notes');
  const existed = fs.existsSync(dir);
  const created: string[] = [];
  const write = (name: string, text: string) => {
    const file = path.join(dir, `${name}.md`);
    fs.writeFileSync(file, text, { flag: 'wx' }); // fails if there is one: it isn't ours
    created.push(file);
  };
  beforeAll(() => {
    fs.mkdirSync(dir, { recursive: true });
    write('zz-conn-hub', '---\ntitle: 索引\n---\n\n见 [[zz-conn-hidden]] 与 [[welcome-to-amytis]]。\n');
    write('zz-conn-hidden', '---\ntitle: 不显示反链\nbacklinks: false\n---\n\n没有链接。\n');
    write('zz-conn-alone', '---\ntitle: 独自一篇\n---\n\n没有链接。\n');
  });
  afterAll(() => {
    for (const file of created) fs.rmSync(file, { force: true });
    if (!existed) fs.rmdirSync(dir);
  });

  test('show their connections in the sidebar and below the note, above the backlinks', async () => {
    const url = getNoteUrl('digital-garden-philosophy');
    const connected = getConnections(url).pages.map(p => p.url);
    for (const backlink of getBacklinks(url)) expect(connected).toContain(backlink.url);

    const html = await page('digital-garden-philosophy');
    expect(count(html, 'aria-label="Connections"')).toBe(2);
    const order = [...html.matchAll(/aria-label="Connections"|>Backlinks</g)].map(m => m[0]);
    expect(order).toEqual(['aria-label="Connections"', '>Backlinks<', 'aria-label="Connections"', '>Backlinks<']);
  });

  test('zh: in Chinese, with the pages of the Chinese tree', async () => {
    const { pages: connected } = getConnections('/zh/notes/zz-conn-hub', 'zh');
    expect(connected.map(p => p.title).sort()).toEqual(['不显示反链', '欢迎来到 Amytis'].sort());
    const html = await page('zz-conn-hub', 'zh');
    expect(count(html, `aria-label="${getTranslator('zh').t('connections')}"`)).toBe(2);
    expect(html).toContain('/zh/posts/welcome-to-amytis');
  });

  test('have no graph when there is nothing to show', async () => {
    expect(await page('zz-conn-alone', 'zh')).not.toContain('关联');
  });

  test('that hide their backlinks do not give them away', async () => {
    expect(getBacklinks('/zh/notes/zz-conn-hidden', 'zh')).toHaveLength(1);
    expect(getConnections('/zh/notes/zz-conn-hidden', 'zh').pages).toHaveLength(1);
    expect(await page('zz-conn-hidden', 'zh')).not.toContain('关联');
  });

  test('every note of the site can be drawn', () => {
    for (const { slug } of getAllNotes()) {
      const { pages: connected, links } = getConnections(getNoteUrl(slug));
      expect(new Set(connected.map(p => p.url)).size).toBe(connected.length);
      expect(connected.map(p => p.url)).not.toContain(getNoteUrl(slug));
      for (const [a, b] of links) expect(a).toBeLessThan(b);
    }
  });
});
