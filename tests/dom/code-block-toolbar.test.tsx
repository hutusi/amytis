import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, fireEvent, render, screen } from '@testing-library/react';
import CodeBlockToolbar from '@/components/CodeBlockToolbar';
import { LanguageProvider } from '@/components/LanguageProvider';

// Shiki's WASM can't load under happy-dom, so the block is written out here.
// CodeBlock.test.tsx covers the other half: that the real highlighted block's
// text is the source without its [!code] markers.

const written: string[] = [];
const writeText = mock((text: string) => {
  written.push(text);
  return Promise.resolve();
});
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

beforeEach(() => {
  written.length = 0;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
});

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else delete (navigator as unknown as Record<string, unknown>).clipboard;
});

function Block({ name, html }: { name: string; html: string }) {
  return (
    <div data-cb-root="" data-testid={name}>
      <span className="cb-lang">TypeScript</span>
      <CodeBlockToolbar />
      <div dangerouslySetInnerHTML={{ __html: `<pre class="shiki"><code>${html}</code></pre>` }} />
    </div>
  );
}

const line = (html: string) => `<span class="line">${html}</span>`;

async function clickCopy(index: number) {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy code' })[index]);
  });
}

describe('CodeBlockToolbar', () => {
  test("copies its own block's code, and nothing around it", async () => {
    render(
      <LanguageProvider>
        <Block name="first" html={line('first')} />
        <Block
          name="second"
          html={[line('<span>if</span> (a &lt; b) {'), line(''), line('\treturn 1'), line('}')].join('\n')}
        />
      </LanguageProvider>,
    );

    await clickCopy(1);
    expect(written).toEqual(['if (a < b) {\n\n\treturn 1\n}']);
    expect(screen.getAllByText('Copied').length).toBe(1);

    await clickCopy(0);
    expect(written.at(-1)).toBe('first');
  });

  test('word wrap toggles on its own block only', () => {
    render(
      <LanguageProvider>
        <Block name="first" html={line('a')} />
        <Block name="second" html={line('b')} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getAllByRole('button', { pressed: false })[1]);
    expect(screen.getByTestId('second').getAttribute('data-wrap')).toBe('true');
    expect(screen.getByTestId('first').hasAttribute('data-wrap')).toBe(false);
  });
});
