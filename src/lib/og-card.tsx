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
// rest, so Chinese titles and labels render in Noto Serif SC.
const SERIF = '"Libre Baskerville", "Noto Serif SC"';
const SANS = 'Inter, "Noto Serif SC"';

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

function cardMeta(card: CardText): string {
  return [card.date, card.authors.join(', ')].filter(Boolean).join(' · ');
}

/** Every string OgCardImage draws. Keep the two in step. */
export function ogCardText(card: CardText): string[] {
  return [resolveLocaleValue(siteConfig.title, card.locale), siteHost(), card.kicker ?? '', card.title, cardMeta(card)];
}

let coverage: Set<number> | undefined;

/** Code points some bundled font draws. Satori falls back through every font it has, so this is their union. */
function ogFontCoverage(): Set<number> {
  if (coverage) return coverage;
  coverage = new Set();
  for (const font of loadOgFonts()) for (const cp of readCmap(font.data)) coverage.add(cp);
  return coverage;
}

// Spaces, controls, joiners and variation selectors draw nothing of their own.
const INVISIBLE = /[\s\p{Cc}\p{Cf}\uFE00-\uFE0F]/u;

/**
 * Characters on a card that no bundled font draws. next/og downloads a font
 * from Google Fonts (or an emoji image) for each while rendering, and draws a
 * box when it can't.
 */
export function missingOgGlyphs(card: CardText): string[] {
  const covered = ogFontCoverage();
  const missing = new Set<string>();
  for (const text of ogCardText(card)) {
    for (const ch of text) if (!INVISIBLE.test(ch) && !covered.has(ch.codePointAt(0)!)) missing.add(ch);
  }
  return [...missing];
}

const MAX_LISTED = 20;
const warnedGlyphs = new Set<string>();

/**
 * Warn once per character about glyphs the cards need and the bundled fonts
 * lack, so an offline build says why it stalls on fonts.googleapis.com. A
 * warning, not a throw: like an unknown Shiki language, a box in one share
 * card shouldn't fail a deploy, and online builds draw it fine.
 */
export function warnMissingOgGlyphs(cards: Iterable<CardText & Pick<OgCard, 'imagePath'>>): void {
  const where = new Map<string, string[]>();
  for (const card of cards) {
    for (const ch of missingOgGlyphs(card)) {
      if (warnedGlyphs.has(ch)) continue;
      const paths = where.get(ch);
      if (paths) paths.push(card.imagePath);
      else where.set(ch, [card.imagePath]);
    }
  }
  if (where.size === 0) return;
  for (const ch of where.keys()) warnedGlyphs.add(ch);

  const lines = [...where].slice(0, MAX_LISTED).map(([ch, paths]) => {
    const code = ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0');
    const more = paths.length > 2 ? ` and ${paths.length - 2} more` : '';
    return `  ${ch} (U+${code}) on ${paths.slice(0, 2).join(', ')}${more}`;
  });
  if (where.size > MAX_LISTED) lines.push(`  and ${where.size - MAX_LISTED} more characters`);
  console.warn(
    `[og] The share-card fonts in src/fonts/og/ can't draw ${where.size === 1 ? 'this character' : 'these characters'}:\n` +
      `${lines.join('\n')}\n` +
      'next/og downloads a font from Google Fonts (or an emoji image) for each during the build, and draws a box ' +
      'when it can\'t, e.g. offline. Rerun scripts/build-og-fonts.py to bundle CJK characters that titles use; ' +
      'see "Share cards show boxes" in docs/TROUBLESHOOTING.md.',
  );
}

export function OgCardImage({ card }: { card: CardText }) {
  const accent = OG_ACCENTS[siteConfig.themeColor] ?? OG_ACCENTS.default;
  const logoSrc = loadLogo();
  const meta = cardMeta(card);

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
            {resolveLocaleValue(siteConfig.title, card.locale)}
          </span>
        </div>
        <span>{siteHost()}</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flexGrow: 1 }}>
        {card.kicker ? (
          <div style={{ display: 'flex', color: accent, fontSize: 28, fontWeight: 700, marginBottom: 20 }}>
            {card.kicker}
          </div>
        ) : null}
        <div
          style={{
            display: 'block',
            color: HEADING,
            fontFamily: SERIF,
            fontSize: titleFontSize(card.title),
            fontWeight: 700,
            lineHeight: 1.25,
            lineClamp: 3,
          }}
        >
          {card.title}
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
