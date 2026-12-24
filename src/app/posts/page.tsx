import PostsListingBody from '@/components/page-bodies/PostsListingBody';
import { siteConfig } from '../../../site.config';
import { Metadata } from 'next';
import { getPostsBasePath } from '@/lib/urls';
import { notFound } from 'next/navigation';
import { postsListingMetadata } from '@/lib/page-metadata';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;

export function generateMetadata(): Metadata {
  return postsListingMetadata(DEFAULT_LOCALE);
}

export default function AllPostsPage() {
  if (getPostsBasePath() !== 'posts') notFound();
  return <PostsListingBody locale={DEFAULT_LOCALE} page={1} paginationBasePath="/posts" />;
}
