import { getOgCards, getRenderedOgCards, PLACEHOLDER_OG_IMAGE, placeholderOgCard } from '@/lib/og-images';
import { renderOgCard, warnMissingOgGlyphs } from '@/lib/og-card';
import { resolveFromParam } from '@/lib/route-params';

export const dynamic = 'force-static';
export const dynamicParams = false;

const toParam = (imagePath: string) => imagePath.slice('/og/'.length).split('/');

export function generateStaticParams() {
  const cards = getOgCards();
  warnMissingOgGlyphs(getRenderedOgCards(cards));
  const params = [...cards.keys()].map((imagePath) => ({ path: toParam(imagePath) }));
  if (params.length === 0) return [{ path: toParam(PLACEHOLDER_OG_IMAGE) }];
  // Dev only: the dev server may see percent-encoded segments for Unicode slugs.
  if (process.env.NODE_ENV !== 'production') {
    for (const { path } of [...params]) {
      const encoded = path.map(encodeURIComponent);
      if (encoded.some((segment, i) => segment !== path[i])) params.push({ path: encoded });
    }
  }
  return params;
}

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const imagePath = `/og/${path.join('/')}`;
  const cards = getOgCards();
  const card = resolveFromParam(imagePath, (candidate) => cards.get(candidate) ?? null);
  if (card) return renderOgCard(card);
  if (imagePath === PLACEHOLDER_OG_IMAGE) return renderOgCard(placeholderOgCard());
  return new Response('Not found', { status: 404 });
}
