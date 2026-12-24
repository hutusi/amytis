import { getAllFlows, getFlowsByMonth } from '@/lib/content/flows';
import { buildSlugRegistry } from '@/lib/content/discovery';
import { isFeatureEnabled } from '@/lib/features';
import { toFlowIndexItems, flowStreamLocaleTag } from '@/lib/flow-stream';
import { siteConfig } from '../../../../../site.config';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getTranslator, resolveLocaleValue } from '@/lib/i18n';
import PageHeader from '@/components/PageHeader';
import FlowIndexClient from '@/components/FlowIndexClient';
import FlowStream from '@/components/FlowStream';
import { getFlowUrl, getFlowsListUrl } from '@/lib/urls';

const DEFAULT_LOCALE = siteConfig.i18n.defaultLocale;
const { t, tWith } = getTranslator(DEFAULT_LOCALE);

export function generateStaticParams() {
  if (!isFeatureEnabled('flow')) return [{ year: '_', month: '_' }];
  const allFlows = getAllFlows();
  if (allFlows.length === 0) return [{ year: '_', month: '_' }];
  const monthSet = new Set(allFlows.map(f => {
    const [year, month] = f.slug.split('/');
    return `${year}/${month}`;
  }));
  return Array.from(monthSet).map(ym => {
    const [year, month] = ym.split('/');
    return { year, month };
  });
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ year: string; month: string }> }): Promise<Metadata> {
  const { year, month } = await params;
  const monthLabel = new Date(parseInt(year), parseInt(month) - 1).toLocaleDateString(flowStreamLocaleTag(), { month: 'long', year: 'numeric' });
  return {
    title: `${tWith('flows_in_month', { month: monthLabel })} | ${resolveLocaleValue(siteConfig.title, DEFAULT_LOCALE)}`,
  };
}

export default async function FlowsMonthPage({ params }: { params: Promise<{ year: string; month: string }> }) {
  if (!isFeatureEnabled('flow')) notFound();
  const { year, month } = await params;
  const flows = getFlowsByMonth(year, month);
  if (flows.length === 0) notFound();

  const allFlows = getAllFlows();
  const slugRegistry = buildSlugRegistry();
  const monthLabel = new Date(parseInt(year), parseInt(month) - 1).toLocaleDateString(flowStreamLocaleTag(), { month: 'long', year: 'numeric' });

  // Tag counts scoped to this month, so the sidebar filter matches the feed.
  const tags: Record<string, number> = {};
  for (const flow of flows) {
    for (const tag of flow.tags) tags[tag] = (tags[tag] || 0) + 1;
  }

  const breadcrumb = (
    <nav aria-label={t('breadcrumb')} className="flex items-center gap-1.5 text-sm text-muted">
      <Link href={getFlowsListUrl()} className="hover:text-accent no-underline">
        {t('all_flows')}
      </Link>
      <span className="text-muted/40" aria-hidden="true">›</span>
      <Link href={getFlowUrl(year)} className="hover:text-accent no-underline">
        {year}
      </Link>
      <span className="text-muted/40" aria-hidden="true">›</span>
      <span className="text-foreground">{month}</span>
    </nav>
  );

  return (
    <div className="layout-main">
      <PageHeader
        titleKey="flows_in_month"
        titleParams={{ month: monthLabel }}
        subtitleKey="flow_subtitle"
        subtitleParams={{ count: flows.length }}
        className="mb-12"
      />
      <FlowIndexClient
        allFlows={toFlowIndexItems(flows)}
        entryDates={allFlows.map(f => f.date)}
        tags={tags}
        initialMonth={`${year}-${month}`}
        breadcrumb={breadcrumb}
        feed={<FlowStream flows={flows} slugRegistry={slugRegistry} />}
      />
    </div>
  );
}
