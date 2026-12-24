import IntentLink from './IntentLink';
import type { BacklinkSource } from '@/lib/content/discovery';
import { getTranslator } from '@/lib/i18n';
import MetaLabel from '@/components/ui/MetaLabel';

interface BacklinksProps {
  backlinks: BacklinkSource[];
  locale: string;
}

export default function Backlinks({ backlinks, locale }: BacklinksProps) {
  const { t } = getTranslator(locale);
  if (!backlinks.length) return null;

  return (
    <div className="mt-12 pt-12 border-t border-line print:hidden">
      <h3 className="text-sm font-sans font-semibold uppercase tracking-widest text-muted mb-4">
        {t('backlinks')}
      </h3>
      <div className="flex flex-col gap-4">
        {backlinks.map(bl => (
          <div key={bl.url} className="flex flex-col gap-1 break-words">
            <div className="flex items-center gap-2">
              <MetaLabel className="text-muted border border-line rounded px-1.5 py-0.5 shrink-0">
                {bl.type}
              </MetaLabel>
              <IntentLink
                href={bl.url}
                className="min-w-0 text-sm font-medium text-heading hover:text-accent no-underline transition-colors"
              >
                {bl.title}
              </IntentLink>
            </div>
            {bl.context && (
              <p className="text-sm text-muted leading-relaxed">&ldquo;{bl.context}&rdquo;</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
