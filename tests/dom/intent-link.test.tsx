import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';

// Next only prefetches in production builds, so what is checked here is what
// IntentLink asks of <Link>: `false` is off, `null` is Next's default.
function FakeLink({ prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean | null }) {
  return <a data-prefetch={String(prefetch)} {...props} />;
}

const realLink = { ...(await import('next/link')) };
let IntentLink: typeof import('@/components/IntentLink').default;

beforeAll(async () => {
  mock.module('next/link', () => ({ ...realLink, default: FakeLink }));
  IntentLink = (await import('@/components/IntentLink')).default;
});
afterAll(() => {
  mock.module('next/link', () => realLink);
});

const prefetch = () => screen.getByRole('link').getAttribute('data-prefetch');

describe('IntentLink', () => {
  test.each([
    ['hover', fireEvent.mouseEnter],
    ['keyboard focus', fireEvent.focus],
    ['touch', fireEvent.touchStart],
  ] as const)('prefetches on %s, not before', (_name, showIntent) => {
    render(<IntentLink href="/posts/a">A post</IntentLink>);
    expect(prefetch()).toBe('false');
    showIntent(screen.getByRole('link'));
    expect(prefetch()).toBe('null');
  });

  test('interest in one page does not carry over to the next one it links to', () => {
    const { rerender } = render(<IntentLink href="/posts/a">A post</IntentLink>);
    fireEvent.mouseEnter(screen.getByRole('link'));
    rerender(<IntentLink href="/posts/b">B post</IntentLink>);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/posts/b');
    expect(prefetch()).toBe('false');
    fireEvent.mouseEnter(screen.getByRole('link'));
    expect(prefetch()).toBe('null');
  });

  test('keeps the props and handlers it is given', () => {
    const onMouseEnter = mock(() => {});
    render(<IntentLink href="/posts/a" className="card" tabIndex={-1} onMouseEnter={onMouseEnter}>A post</IntentLink>);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/posts/a');
    expect(link.className).toBe('card');
    expect(link.tabIndex).toBe(-1);
    fireEvent.mouseEnter(link);
    expect(onMouseEnter).toHaveBeenCalledTimes(1);
  });
});
