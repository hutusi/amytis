import { describe, expect, test } from 'bun:test';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { getPostBySlug } from '@/lib/content/posts';
import { markdownToHtml } from '@/lib/markdown-to-html';
import { getHeadings } from '@/lib/text-metrics';
import { renderAsync } from '@/test-utils/render';

// remark-directive reads `:9` in "16:9" as a text directive; nothing handles
// those, so the text after the colon used to vanish everywhere.
const CONTENT = [
  '## Video at 16:9',
  '',
  'A 4:3 photo, a talk at 10:30am, and [[Note:Thing]] text.',
].join('\n');

describe('Integration: colons in prose are text, not directives', () => {
  test('the page keeps the text after each colon', async () => {
    const html = await renderAsync(MarkdownRenderer({ content: CONTENT }));
    expect(html).toContain('A 4:3 photo, a talk at 10:30am, and [[Note:Thing]] text.');
    expect(html).toMatch(/<h2 id="video-at-169"[^>]*>Video at 16:9/);
  });

  test('the TOC entry has the same text and id as the rendered heading', () => {
    expect(getHeadings(CONTENT)).toEqual([{ id: 'video-at-169', text: 'Video at 16:9', level: 2 }]);
  });

  test('feeds keep the text too', () => {
    const html = markdownToHtml(CONTENT);
    expect(html).toContain('<h2>Video at 16:9</h2>');
    expect(html).toContain('A 4:3 photo, a talk at 10:30am');
  });

  test('the showcase post\'s "16:9" lines render in full', async () => {
    const post = getPostBySlug('multimedia-showcase');
    const html = await renderAsync(MarkdownRenderer({ content: post!.content, slug: post!.imageBaseSlug }));
    expect(html).toContain('Responsive 16:9 YouTube embed');
    expect(html).toContain('Vimeo also supports responsive 16:9 embedding');
  });
});
