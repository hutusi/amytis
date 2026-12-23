import { describe, expect, test } from 'bun:test';
import { findWikilinks } from './wikilinks';

const targets = (content: string) => findWikilinks(content).map((link) => link.target);

describe('findWikilinks', () => {
  test('finds targets with and without display text', () => {
    expect(targets('See [[one]], [[two|the second]] and [[ three ]].')).toEqual(['one', 'two', 'three']);
  });

  test.each([
    ['inline code', 'Write `[[no]]` to link. [[yes]]'],
    ['double backticks', 'Write ``a ` [[no]]`` to link. [[yes]]'],
    ['a backtick fence', '```md\n[[no]]\n```\n\n[[yes]]'],
    ['a tilde fence holding backticks', '~~~md\n```\n[[no]]\n```\n~~~\n\n[[yes]]'],
    ['a longer fence holding a shorter one', '````md\n```\n[[no]]\n```\n````\n\n[[yes]]'],
    ['a fence inside a list', '- item\n\n  ```js\n  a[[no]]\n  ```\n\n[[yes]]'],
    ['an indented block', 'Text:\n\n    [[no]]\n\n[[yes]]'],
  ])('skips %s', (_name, content) => {
    expect(targets(content)).toEqual(['yes']);
  });

  test('a stray backtick does not hide the links after it', () => {
    expect(targets('A lone ` here, then [[yes]].\n\nAnd ` again.')).toEqual(['yes']);
  });

  test('offsets point into the original source', () => {
    const content = '`code` 中文 [[slug|Name]] end';
    const [link] = findWikilinks(content);
    expect(content.slice(link.start, link.end)).toBe('[[slug|Name]]');
  });
});
