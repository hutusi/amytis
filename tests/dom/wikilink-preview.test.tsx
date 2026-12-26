import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import WikilinkPreview from '@/components/WikilinkPreview';
import { placeCard } from '@/components/WikilinkCard';
import type { SlugRegistryEntry } from '@/lib/content/discovery';

// The card of a wiki link opens for a mouse and for the keyboard, never for a
// finger, and closes without taking the immersive reader along.

const preview = { label: 'Note', title: 'Zettelkasten', excerpt: 'A slip box of <linked> notes.' };
const card = () => screen.queryByRole('tooltip');
// To wait on, instead of the card itself: a failed expect prints its element, which takes seconds.
const isOpen = () => card() !== null;
// The card's code loads on first use, which can take a while on a busy machine.
const until = (check: () => void) => waitFor(check, { timeout: 4000 });
const settle = (ms = 220) => act(() => new Promise<void>(resolve => { setTimeout(resolve, ms); }));

function renderLink(props: Partial<React.ComponentProps<typeof WikilinkPreview>> = {}) {
  render(
    <>
      <p>See <WikilinkPreview href="/notes/zettelkasten" className="wikilink" preview={preview} {...props}>Zettelkasten</WikilinkPreview>.</p>
      <button type="button">elsewhere</button>
    </>,
  );
  return screen.getByRole('link');
}
const hover = (link: Element, pointerType = 'mouse') => fireEvent.pointerEnter(link, { pointerType });
const unhover = (link: Element, pointerType = 'mouse') => fireEvent.pointerLeave(link, { pointerType });

// happy-dom doesn't track what kind of input moved the focus.
let focusVisible = true;
const matches = Element.prototype.matches;
beforeEach(() => {
  focusVisible = true;
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ':focus-visible' ? focusVisible && document.activeElement === this : matches.call(this, selector);
  } as typeof matches;
});
afterEach(() => {
  Element.prototype.matches = matches;
});

describe('wiki link preview', () => {
  test('is a plain link until it is used', () => {
    const link = renderLink();
    expect(link.getAttribute('href')).toBe('/notes/zettelkasten');
    expect(link.className).toBe('wikilink');
    expect(link.hasAttribute('aria-describedby')).toBe(false);
    expect(card()).toBeNull();
  });

  test('a mouse over the link opens the card, and leaving closes it', async () => {
    const link = renderLink();
    hover(link);
    expect(card()).toBeNull(); // not while the mouse only crosses the link
    await until(() => expect(isOpen()).toBe(true));
    expect(card()!.textContent).toBe('NoteZettelkastenA slip box of <linked> notes.');
    expect(link.getAttribute('aria-describedby')).toBe(card()!.id);
    // Outside the paragraph, which could clip it.
    expect(card()!.parentElement).toBe(document.body);
    unhover(link);
    await until(() => expect(isOpen()).toBe(false));
  });

  test('a mouse that only crosses the link opens nothing', async () => {
    const link = renderLink();
    hover(link);
    unhover(link);
    await settle(350);
    expect(card()).toBeNull();
  });

  test('stays open while the mouse is on the card', async () => {
    const link = renderLink();
    hover(link);
    await until(() => expect(isOpen()).toBe(true));
    unhover(link);
    hover(card()!);
    await settle();
    expect(card()).not.toBeNull();
    unhover(card()!);
    await until(() => expect(isOpen()).toBe(false));
  });

  test('keyboard focus opens the card, and moving on closes it', async () => {
    const link = renderLink();
    act(() => link.focus());
    await until(() => expect(isOpen()).toBe(true));
    // A mouse that comes and goes doesn't close what the keyboard opened.
    hover(link);
    unhover(link);
    await settle();
    expect(card()).not.toBeNull();
    act(() => screen.getByRole('button').focus());
    await until(() => expect(isOpen()).toBe(false));
  });

  test('focus that a click leaves behind opens nothing', async () => {
    focusVisible = false;
    const link = renderLink();
    act(() => link.focus());
    await settle();
    expect(card()).toBeNull();
  });

  test('touch opens nothing, and the tap still reaches the link', async () => {
    const link = renderLink();
    hover(link, 'touch');
    await settle(350);
    expect(card()).toBeNull();
    unhover(link, 'touch');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.addEventListener('click', event => { expect(event.defaultPrevented).toBe(false); event.preventDefault(); });
    fireEvent(link, click);
    expect(card()).toBeNull();
  });

  test('Escape closes the card only: the reader around it hears nothing', async () => {
    const reader = mock(() => {});
    window.addEventListener('keydown', reader);
    try {
      const link = renderLink();
      hover(link);
      await until(() => expect(isOpen()).toBe(true));
      fireEvent.keyDown(link, { key: 'a' });
      expect(reader).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(link, { key: 'Escape' });
      expect(card()).toBeNull();
      expect(reader).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(link, { key: 'Escape' }); // the next one is the reader's
      expect(reader).toHaveBeenCalledTimes(2);
    } finally {
      window.removeEventListener('keydown', reader);
    }
  });

  test('closes when the focus goes somewhere else, such as the search dialog', async () => {
    const link = renderLink();
    hover(link);
    await until(() => expect(isOpen()).toBe(true));
    act(() => screen.getByRole('button').focus());
    expect(card()).toBeNull();
  });

  test('one card at a time', async () => {
    render(
      <>
        <WikilinkPreview href="/a" preview={{ ...preview, title: 'A' }}>a</WikilinkPreview>
        <WikilinkPreview href="/b" preview={{ ...preview, title: 'B' }}>b</WikilinkPreview>
      </>,
    );
    const [a, b] = screen.getAllByRole('link');
    act(() => a.focus());
    await until(() => expect(card()?.textContent).toContain('A'));
    hover(b);
    await until(() => expect(screen.getAllByRole('tooltip').map(c => c.textContent)).toEqual(['NoteBA slip box of <linked> notes.']));
  });

  test('takes the theme of the immersive reader it is opened in', async () => {
    render(<div data-reader-overlay="true" data-testid="reader"><WikilinkPreview href="/a" preview={preview}>a</WikilinkPreview></div>);
    hover(screen.getByRole('link'));
    await until(() => expect(card()?.parentElement).toBe(screen.getByTestId('reader')));
  });

  test('a page without an excerpt shows its type and title', async () => {
    const link = renderLink({ preview: { label: '笔记', title: '卡片盒笔记法' } });
    hover(link);
    await until(() => expect(card()?.textContent).toBe('笔记卡片盒笔记法'));
  });

  test('is placed by the line of a wrapped link the mouse is on', async () => {
    const link = renderLink();
    const line = (left: number, top: number) => ({ left, top, bottom: top + 20, right: left + 50, width: 50, height: 20 }) as DOMRect;
    const rects = spyOn(link, 'getClientRects').mockReturnValue([line(600, 100), line(40, 130)] as unknown as DOMRectList);
    const page = document.documentElement as { clientWidth?: number };
    Object.defineProperty(page, 'clientWidth', { configurable: true, value: 1280 }); // happy-dom has no layout
    fireEvent.pointerEnter(link, { pointerType: 'mouse', clientY: 140 });
    await until(() => expect(isOpen()).toBe(true));
    expect([card()!.style.left, card()!.style.top]).toEqual(['40px', '160px']);
    delete page.clientWidth;
    const opened = card()!;
    rects.mockReturnValue([line(600, -200), line(40, -170)] as unknown as DOMRectList);
    fireEvent.scroll(window);
    expect(opened.style.visibility).toBe('hidden'); // scrolled away
  });
});

describe('placeCard', () => {
  const view = { width: 1000, height: 800 };
  const size = { width: 340, height: 150 };
  test('goes below the link, aligned with it', () => {
    expect(placeCard({ left: 200, top: 300, bottom: 320 }, size, view)).toEqual({ left: 200, top: 330, room: 458 });
  });
  test('goes above when there is no room below', () => {
    expect(placeCard({ left: 200, top: 700, bottom: 720 }, size, view)).toEqual({ left: 200, top: 540, room: 678 });
  });
  test('takes the side with more room when it fits neither way', () => {
    const small = { width: 1000, height: 200 };
    expect(placeCard({ left: 200, top: 60, bottom: 80 }, size, small)).toEqual({ left: 200, top: 90, room: 98 });
    // Shortened to its room, it ends at the window's edge.
    expect(placeCard({ left: 200, top: 100, bottom: 120 }, size, small).room).toBe(78);
    expect(placeCard({ left: 200, top: 100, bottom: 120 }, { width: 340, height: 78 }, small).top).toBe(12);
  });
  test('never passes the edges of the window', () => {
    expect(placeCard({ left: 900, top: 300, bottom: 320 }, size, view).left).toBe(648);
    expect(placeCard({ left: -30, top: 300, bottom: 320 }, size, view).left).toBe(12);
  });
});

describe('a rendered wiki link', () => {
  const registry = new Map<string, SlugRegistryEntry>([
    ['slip-box', { url: '/notes/slip-box/', type: 'note', title: 'Slips & "quotes" <b>', excerpt: 'Uses `<video>` & more' }],
    ['day', { url: '/flows/2026/02/10/', type: 'flow', title: '2026-02-10' }],
  ]);

  test.each([['en', 'Note', 'Flow'], ['zh', '笔记', '随笔']])('%s: opens a card with its page', async (locale, note, flow) => {
    render(<MarkdownRenderer content={'[[slip-box]] and [[day|that day]] and [[missing]]'} slugRegistry={registry} locale={locale} />);
    const [slips, day] = screen.getAllByRole('link');
    expect(slips.getAttributeNames().some(name => name.startsWith('data-preview'))).toBe(false);
    act(() => slips.focus());
    await until(() => expect(card()?.textContent).toBe(`${note}Slips & "quotes" <b>Uses \`<video>\` & more`));
    act(() => day.focus());
    await until(() => expect(card()?.textContent).toBe(`${flow}2026-02-10`));
    // A link to nowhere stays the span it was.
    expect(screen.getByText('missing').tagName).toBe('SPAN');
  });
});
