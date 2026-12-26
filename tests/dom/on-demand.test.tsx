import { describe, expect, mock, test } from 'bun:test';
import { act, render, screen } from '@testing-library/react';
import OnDemand from '@/components/OnDemand';

const Part = ({ text }: { text: string }) => <p>{text}</p>;
const isShown = (text = 'here') => screen.queryByText(text) !== null;

describe('OnDemand', () => {
  test('downloads at the first request, and once', async () => {
    const load = mock(async () => ({ default: Part }));
    const page = (request: object | null, text = 'here') => <OnDemand load={load} request={request} props={{ text }} />;
    const { rerender } = render(page(null));
    expect(load).not.toHaveBeenCalled();
    await act(async () => rerender(page({})));
    expect(isShown()).toBe(true);
    rerender(page(null));
    expect(isShown()).toBe(false);
    rerender(page({}, 'again'));
    expect(isShown('again')).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  test('shows nothing after a failed download, and the next request tries again', async () => {
    let online = false;
    const load = mock(async () => {
      if (!online) throw new Error('offline');
      return { default: Part };
    });
    const page = (request: object | null) => <OnDemand load={load} request={request} props={{ text: 'here' }} />;
    const request = {};
    const { rerender } = render(page(request));
    await act(async () => rerender(page(request))); // the same one doesn't try again
    expect(isShown()).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);

    online = true;
    await act(async () => rerender(page({})));
    expect(isShown()).toBe(true);
  });
});
