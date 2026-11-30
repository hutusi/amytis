import fs from 'node:fs';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { readCmap } from '@/lib/font-cmap';
import { resolveLocaleValue } from '@/lib/i18n';
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from '@/lib/metadata';
import type { OgCard } from '@/lib/og-images';
import { siteConfig } from '../../site.config';

/**
 * The light-theme `--accent` of each palette in globals.css (cards are always
 * light, like print). tests/tooling/og-card.test.ts keeps the two in sync.
 */
export const OG_ACCENTS: Record<typeof siteConfig.themeColor, string> = {
  default: '#047857',
  blue: '#1d4ed8',
  rose: '#be123c',
  amber: '#b45309',
};

const PAPER = '#fafaf9';
const HEADING = '#1c1917';
const MUTED = '#78716c';

// Latin glyphs come from the first family; Satori falls back through the
// rest, so Chinese titles and labels render in Noto Serif SC. The glyph check
// below reads the same stacks.
const FACES = {
  serif: ['Libre Baskerville', 'Noto Serif SC'],
  sans: ['Inter', 'Noto Serif SC'],
} as const;
type Face = keyof typeof FACES;
const cssFamilies = (face: Face) => FACES[face].map((name) => (name.includes(' ') ? `"${name}"` : name)).join(', ');
const SERIF = cssFamilies('serif');
const SANS = cssFamilies('sans');

type OgFont = { name: string; data: Buffer; weight: 400 | 700; style: 'normal' };

/** What a card draws; the placeholder site card has no image path. */
type CardText = Pick<OgCard, 'locale' | 'title' | 'kicker' | 'date' | 'authors'>;

let fonts: OgFont[] | undefined;

/** The fonts in src/fonts/og/, built by scripts/build-og-fonts.py. */
export function loadOgFonts(): OgFont[] {
  if (fonts) return fonts;
  const read = (file: string) =>
    fs.readFileSync(/* turbopackIgnore: true */ path.join(process.cwd(), 'src/fonts/og', file));
  fonts = [
    { name: 'Libre Baskerville', data: read('LibreBaskerville-Bold.ttf'), weight: 700, style: 'normal' },
    { name: 'Inter', data: read('Inter-Regular.ttf'), weight: 400, style: 'normal' },
    { name: 'Inter', data: read('Inter-Bold.ttf'), weight: 700, style: 'normal' },
    { name: 'Noto Serif SC', data: read('NotoSerifSC-Bold.otf'), weight: 700, style: 'normal' },
  ];
  return fonts;
}

const LOGO_TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

let logo: string | null | undefined;

/** The navbar logo, else the favicon, as a data URI; null when neither is a local svg/png/jpg. */
function loadLogo(): string | null {
  if (logo !== undefined) return logo;
  logo = null;
  for (const src of [siteConfig.logo.src, siteConfig.logo.favicon]) {
    const type = LOGO_TYPES[path.extname(src).toLowerCase()];
    if (!src.startsWith('/') || src.startsWith('//') || !type) continue;
    const file = path.join(process.cwd(), 'public', src.slice(1));
    if (!fs.existsSync(/* turbopackIgnore: true */ file)) continue;
    logo = `data:${type};base64,${fs.readFileSync(/* turbopackIgnore: true */ file).toString('base64')}`;
    break;
  }
  return logo;
}

/**
 * Title size by visual length: a CJK character is about one em wide, a Latin
 * one a little over half. Three lines at most; longer titles end in an ellipsis.
 */
export function titleFontSize(title: string): number {
  let ems = 0;
  for (const ch of title) ems += ch.codePointAt(0)! >= 0x2e80 ? 1 : 0.56;
  if (ems <= 28) return 72;
  if (ems <= 56) return 60;
  return 52;
}

function siteHost(): string {
  try {
    return new URL(siteConfig.baseUrl).host;
  } catch {
    return '';
  }
}

/**
 * The strings a card draws, NFC-normalized: a decomposed accent (e + U+0301)
 * then draws from the precomposed glyph the fonts have. Decomposed, Satori
 * takes the e from Inter, which has no combining marks, and downloads a font.
 */
function cardStrings(card: CardText) {
  const nfc = (text: string) => text.normalize('NFC');
  return {
    siteName: nfc(resolveLocaleValue(siteConfig.title, card.locale)),
    host: siteHost(),
    kicker: card.kicker ? nfc(card.kicker) : undefined,
    title: nfc(card.title),
    meta: nfc([card.date, card.authors.join(', ')].filter(Boolean).join(' · ')),
  };
}

/** Every string OgCardImage draws, with the face it is set in. */
export function ogCardText(card: CardText): Array<{ text: string; face: Face }> {
  const { siteName, host, kicker, title, meta } = cardStrings(card);
  return [
    { text: siteName, face: 'serif' },
    { text: host, face: 'sans' },
    { text: kicker ?? '', face: 'sans' },
    { text: title, face: 'serif' },
    { text: meta, face: 'sans' },
  ];
}

let coverage: Map<string, Set<number>> | undefined;

/** Code points each bundled family draws (Inter's two weights share one cmap). */
function ogFamilyCoverage(): Map<string, Set<number>> {
  if (coverage) return coverage;
  coverage = new Map();
  for (const font of loadOgFonts()) {
    const covered = coverage.get(font.name) ?? new Set<number>();
    for (const cp of readCmap(font.data)) covered.add(cp);
    coverage.set(font.name, covered);
  }
  return coverage;
}

/**
 * Whether Satori draws a grapheme from the bundled fonts. If not, `from` names
 * the family that has its first code point but not the rest; a font rebuild
 * can fix that only when it is Noto Serif SC. It tries the face's
 * stack, then every other loaded family in load order, and takes the first
 * that has the grapheme's first code point. That one family must then have
 * every code point in the grapheme. So e + U+0301 in a sans line fails:
 * Inter has the e but not the accent, even though Baskerville has it.
 */
function fitGrapheme(grapheme: string, face: Face): { drawn: true } | { drawn: false; from?: string } {
  const families = ogFamilyCoverage();
  const stack: readonly string[] = FACES[face];
  const order = [...stack, ...[...families.keys()].filter((name) => !stack.includes(name))];
  const first = grapheme.codePointAt(0)!;
  const from = order.find((name) => families.get(name)?.has(first));
  if (!from) return { drawn: false };
  const covered = families.get(from)!;
  for (const ch of grapheme) if (!covered.has(ch.codePointAt(0)!)) return { drawn: false, from };
  return { drawn: true };
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// Satori's emoji test, copied from next/og's bundled satori. A grapheme the
// fonts can't draw goes to the emoji CDN when this matches, else to Google Fonts.
const EMOJI_UNIT = String.raw`\p{Emoji}(?:\p{EMod}|[\u{E0020}-\u{E007E}]+\u{E007F}|\uFE0F?\u20E3?)`;
const EMOJI = new RegExp(String.raw`\p{RI}{2}|(?![#*\d](?!\uFE0F?\u20E3))${EMOJI_UNIT}(?:\u200D${EMOJI_UNIT})*`, 'u');

/** Whether next/og fetches a missing grapheme as an emoji image rather than a font. */
export function isOgEmoji(grapheme: string): boolean {
  return EMOJI.test(grapheme);
}

/**
 * The only text Satori skips before looking for a font: a tab, and a newline
 * it counts as drawn. Any other space, U+1680 or a form feed included, needs a
 * glyph. scripts/og-card-chars.ts skips the same.
 */
export const OG_SKIPPED_TEXT: ReadonlySet<string> = new Set(['\t', '\n']);

/** The one family scripts/build-og-fonts.py rebuilds; Inter and Baskerville stay as shipped. */
const REBUILT_FAMILY = 'Noto Serif SC';

/** Each grapheme on a card that next/og can't draw, with `fitGrapheme`'s `from`. */
function glyphGaps(card: CardText): Map<string, string | undefined> {
  const gaps = new Map<string, string | undefined>();
  for (const { text, face } of ogCardText(card)) {
    for (const { segment } of graphemes.segment(text)) {
      if (OG_SKIPPED_TEXT.has(segment) || gaps.has(segment)) continue;
      const fit = fitGrapheme(segment, face);
      if (!fit.drawn) gaps.set(segment, fit.from);
    }
  }
  return gaps;
}

/**
 * Graphemes on a card that next/og can't draw from the bundled fonts, judged
 * the way Satori does (`fitGrapheme`). So ❤️ counts: the fonts have the
 * heart but not the variation selector after it. next/og downloads each one
 * while rendering: emoji (`isOgEmoji`) as images from cdn.jsdelivr.net,
 * anything else as a font from Google Fonts.
 */
export function missingOgGlyphs(card: CardText): string[] {
  return [...glyphGaps(card).keys()];
}

const MAX_LISTED = 20;
const warnedGraphemes = new Set<string>();

type Gap = { paths: string[]; from?: string };

function listGraphemes(where: Array<[string, Gap]>): string {
  const lines = where.slice(0, MAX_LISTED).map(([grapheme, { paths, from }]) => {
    const codes = [...grapheme].map((ch) => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`);
    const more = paths.length > 2 ? ` and ${paths.length - 2} more` : '';
    // A rebuild can add a missing mark to Noto Serif SC, never to Inter or Baskerville.
    const stuck = from && from !== REBUILT_FAMILY;
    const split = stuck ? `; ${from} has ${[...grapheme][0]} but not the rest, which a font rebuild can't change` : '';
    return `  ${grapheme} (${codes.join(' ')}) on ${paths.slice(0, 2).join(', ')}${more}${split}`;
  });
  if (where.length > MAX_LISTED) lines.push(`  and ${where.length - MAX_LISTED} more`);
  return lines.join('\n');
}

/**
 * Warn once per grapheme about what the cards draw and the bundled fonts
 * lack, so an offline build says why it stalls on fonts.googleapis.com or
 * fails on an emoji. A warning, not a throw: like an unknown Shiki language,
 * it shouldn't fail a deploy that is online and draws everything fine.
 */
export function warnMissingOgGlyphs(cards: Iterable<CardText & Pick<OgCard, 'imagePath'>>): void {
  const where = new Map<string, Gap>();
  for (const card of cards) {
    for (const [grapheme, from] of glyphGaps(card)) {
      if (warnedGraphemes.has(grapheme)) continue;
      const gap = where.get(grapheme);
      if (gap) gap.paths.push(card.imagePath);
      else where.set(grapheme, { paths: [card.imagePath], from });
    }
  }
  for (const grapheme of where.keys()) warnedGraphemes.add(grapheme);

  const emoji = [...where].filter(([grapheme]) => isOgEmoji(grapheme));
  const glyphs = [...where].filter(([grapheme]) => !isOgEmoji(grapheme));
  if (glyphs.length > 0) {
    console.warn(
      `[og] The share-card fonts in src/fonts/og/ can't draw ${glyphs.length === 1 ? 'this character' : 'these characters'}:\n` +
        `${listGraphemes(glyphs)}\n` +
        'next/og downloads a font for each from Google Fonts during the build, and draws a box where it can\'t ' +
        '(offline, or where Google is blocked). Rerun scripts/build-og-fonts.py to bundle the ones Noto Serif SC ' +
        'has. A mark on a letter must come from the letter\'s font: where a line says a rebuild can\'t help, ' +
        'drop the mark. See "Share cards show boxes" in docs/TROUBLESHOOTING.md.',
    );
  }
  if (emoji.length > 0) {
    console.warn(
      `[og] Share cards draw ${emoji.length === 1 ? 'this emoji' : 'these emoji'}:\n` +
        `${listGraphemes(emoji)}\n` +
        'next/og downloads each emoji as an image from cdn.jsdelivr.net during the build. Where it can\'t ' +
        '(offline, or where the CDN is blocked), the card fails to render and the build fails with it. To build ' +
        'offline, take the emoji out of those titles, series names or authors; see "Share cards fail on emoji" in ' +
        'docs/TROUBLESHOOTING.md.',
    );
  }
}

export function OgCardImage({ card }: { card: CardText }) {
  const accent = OG_ACCENTS[siteConfig.themeColor] ?? OG_ACCENTS.default;
  const logoSrc = loadLogo();
  const { siteName, host, kicker, title, meta } = cardStrings(card);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        padding: '64px 80px',
        background: PAPER,
        color: MUTED,
        fontFamily: SANS,
        fontSize: 26,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          {logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- Satori markup, not a page
            <img src={logoSrc} width={44} height={44} alt="" style={{ marginRight: 16 }} />
          ) : null}
          <span style={{ color: HEADING, fontFamily: SERIF, fontSize: 30, fontWeight: 700 }}>
            {siteName}
          </span>
        </div>
        <span>{host}</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flexGrow: 1 }}>
        {kicker ? (
          <div style={{ display: 'flex', color: accent, fontSize: 28, fontWeight: 700, marginBottom: 20 }}>
            {kicker}
          </div>
        ) : null}
        <div
          style={{
            display: 'block',
            color: HEADING,
            fontFamily: SERIF,
            fontSize: titleFontSize(title),
            fontWeight: 700,
            lineHeight: 1.25,
            lineClamp: 3,
          }}
        >
          {title}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ width: 72, height: 4, background: accent, marginBottom: meta ? 24 : 0 }} />
        {meta ? <div style={{ display: 'flex' }}>{meta}</div> : null}
      </div>
    </div>
  );
}

export function renderOgCard(card: CardText): ImageResponse {
  return new ImageResponse(<OgCardImage card={card} />, {
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts: loadOgFonts(),
  });
}
