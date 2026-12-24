import { withDevEncodedVariants } from '@/lib/route-params';
import { getAllPosts } from '@/lib/content/posts';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { siteConfig } from '../../../../site.config';
import { getPostsBasePath, getPostUrl } from '@/lib/urls';
import { buildRedirectMetadata } from '@/lib/metadata';
import RedirectPage from '@/components/RedirectPage';
import { postsAcrossTrees, resolvePrefixedPost } from '@/lib/route-aliases';
import RenderPostPage from '@/components/RenderPostPage';
import { postMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

/**
 * Generates the static paths for all blog posts at build time.
 * This ensures fast page loads and SEO optimization.
 */
export async function generateStaticParams() {
  if (getPostsBasePath() !== 'posts') return [{ slug: '_' }]; // Route disabled; custom path handles this
  const posts = getAllPosts();

  // Include a post if its canonical URL is /posts/[slug] (normal render),
  // or if /posts/[slug] appears in its redirectFrom list (redirect page).
  const basePath = getPostsBasePath();
  const filtered = posts.filter(p => {
    const canonical = getPostUrl(p);
    if (canonical === `/${basePath}/${p.slug}`) return true;
    // autoPaths or customPaths moved this post — include only if it opts into a redirect here
    return (p.redirectFrom ?? []).includes(`/${basePath}/${p.slug}`);
  });

  const slugs = new Set<string>();
  for (const post of filtered) {
    slugs.add(post.slug);
  }

  // Also include redirectFrom slugs at this basePath (e.g. /posts/old-name → /posts/new-name).
  // Scans every locale tree: migrated content keeps its old /posts/ URL as a redirect.
  for (const post of postsAcrossTrees()) {
    for (const from of post.redirectFrom ?? []) {
      const segments = from.split('/').filter(Boolean);
      if (segments.length !== 2 || segments[0] !== basePath) continue;
      if (from === getPostUrl(post)) continue;
      slugs.add(segments[1]);
    }
  }

  const params = withDevEncodedVariants(Array.from(slugs).map((slug) => ({ slug })));
  return params.length > 0 ? params : [{ slug: '_' }];
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const resolution = resolvePrefixedPost(getPostsBasePath(), slug);
  if (!resolution) return { title: 'Post Not Found' };

  // For redirect pages, return minimal metadata pointing to the canonical URL
  if (resolution.kind === 'redirect') {
    return buildRedirectMetadata({ title: resolution.post.title, to: resolution.to });
  }
  return postMetadata(resolution.post);
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const resolution = resolvePrefixedPost(getPostsBasePath(), slug);
  if (!resolution) notFound();

  // Posts moved by autoPaths or customPaths, or renamed within the same prefix.
  if (resolution.kind === 'redirect') return <RedirectPage to={resolution.to} />;

  return <RenderPostPage post={resolution.post} locale={DEFAULT_LOCALE} />;
}
