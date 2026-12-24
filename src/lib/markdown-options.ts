import { getTranslator } from './i18n';
import { normalizeVuepressBlockMath } from './normalize-vuepress-math';
import type { EmbedLabels } from './rehype-embeds';
import { normalizeVuepressContainerSyntax } from './remark-vuepress-containers';

/**
 * What the page renderer (`MarkdownRenderer`) and the feed renderer
 * (`markdownToHtml`) must do alike. Their plugin lists stay separate: the
 * order and the page-only plugins differ.
 */

/** Rewrites VuePress syntax that Markdown would misread. `math` follows the post's `latex` flag. */
export function normalizeMarkdownSource(source: string, math: boolean): string {
  const normalized = normalizeVuepressContainerSyntax(source);
  return math ? normalizeVuepressBlockMath(normalized) : normalized;
}

/**
 * Silences only KaTeX's `unicodeTextInMathMode` warnings — Chinese-language
 * books routinely write math like `$输入$` or `$h_{隐藏状态}$` and KaTeX
 * renders the CJK characters fine; the warning is pure noise (one log per
 * character per chapter view). A bare `strict: 'ignore'` would silence
 * *every* KaTeX strict check including genuinely broken math, so use a
 * predicate that targets just this transgression.
 */
export const KATEX_OPTIONS = {
  strict: (code: string) => (code === 'unicodeTextInMathMode' ? 'ignore' : 'warn'),
};

/** Generated text of an iframe embed, in the content's language. */
export function embedLabels(locale: string): EmbedLabels {
  const { t, tWith } = getTranslator(locale);
  return {
    open: t('embed_open'),
    printNote: (url) => tWith('embed_print_note', { url }),
    feedLink: (title) => tWith('embed_feed_link', { title }),
  };
}
