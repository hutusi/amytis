import Link from 'next/link';
import { getAuthorSlug } from '@/lib/content/authors';
import { getTranslator } from '@/lib/i18n';
import { getAuthorUrl } from '@/lib/urls';

/** "Written by A, B" under the title of a series or book, each name linking to its page. */
export default function AuthorLinks({ authors, locale }: { authors: string[]; locale: string }) {
  if (authors.length === 0) return null;
  const { t } = getTranslator(locale);
  return (
    <p className="mt-4 text-sm text-muted">
      <span className="mr-1">{t('written_by')}</span>
      {authors.map((author, index) => (
        <span key={author}>
          <Link
            href={getAuthorUrl(getAuthorSlug(author))}
            className="text-foreground hover:text-accent no-underline transition-colors duration-200"
          >
            {author}
          </Link>
          {index < authors.length - 1 && <span className="mr-1">,</span>}
        </span>
      ))}
    </p>
  );
}
