import { describe, expect, test } from 'bun:test';
import { getAllPosts, toPostListItems } from '../../src/lib/content/posts';
import { getAllNotes, toNoteListItems } from '../../src/lib/content/notes';
import type { ClientSafe, PostData, PostListItem } from '../../src/lib/content/types';
import { getPostUrl } from '../../src/lib/urls';

// Whatever a client component receives is serialized into the page, used or
// not. These projections keep article sources out of it.
const BODY_FIELDS = ['content', 'renderedHtml', 'plainText', 'headings'];

describe('client payload projections', () => {
  test('toPostListItems keeps what a card shows and drops the bodies', () => {
    const posts = getAllPosts();
    expect(posts.length).toBeGreaterThan(0);
    const items = toPostListItems(posts);
    expect(items.length).toBe(posts.length);
    items.forEach((item, i) => {
      for (const field of BODY_FIELDS) expect(field in item).toBe(false);
      expect(item.title).toBe(posts[i].title);
      // slug + series + locale survive, so cards still link to the post.
      expect(getPostUrl(item)).toBe(getPostUrl(posts[i]));
    });
  });

  test('toNoteListItems keeps what a timeline entry shows and drops the bodies', () => {
    const notes = getAllNotes();
    expect(notes.length).toBeGreaterThan(0);
    for (const item of toNoteListItems(notes)) {
      expect(Object.keys(item).sort()).toEqual(['date', 'excerpt', 'locale', 'slug', 'tags', 'title']);
    }
  });

  test('ClientSafe props reject a full post at compile time', () => {
    // Checked by `bun run typecheck`: an unused @ts-expect-error is an error,
    // so this fails if ClientSafe ever starts accepting article bodies.
    const accept = (items: ClientSafe<PostListItem>[]) => items.length;
    const full: PostData[] = getAllPosts();
    // @ts-expect-error a PostData carries `content`
    accept(full);
    expect(accept(toPostListItems(full))).toBe(full.length);
  });
});
