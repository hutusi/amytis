import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { z } from 'zod';
import { siteConfig } from '../../../site.config';
import { byDateDesc } from '../sort';
import { extractContentMetrics } from '../text-metrics';
import type { Heading } from './types';
import { flowsDirectory, readUtf8File, findMarkdownFile } from './io';
import { createProdMemo } from './cache';
import { dateField, draftField, tagsField, invalidFrontmatterError, isDraftVisible } from './schema';
import { hasTag } from './tags';

/**
 * Flows: daily notes stored as content/flows/YYYY/MM/DD.{md,mdx}
 * (or DD/index.{md,mdx}). The slug IS the date path.
 */

const FlowSchema = z.object({
  title: z.string().optional(),
  date: dateField.optional(),
  tags: tagsField,
  draft: draftField,
  commentable: z.boolean().optional(),
});

export interface FlowData {
  slug: string;
  date: string;
  title: string;
  tags: string[];
  draft: boolean;
  commentable?: boolean;
  content: string;
  excerpt: string;
  headings: Heading[];
}

/** Visibility policy shared by getAllFlows and getFlowBySlug: hide drafts in
 *  production and future-dated entries while showFuturePosts is off — direct
 *  slug access must not bypass what listings hide. */
function isFlowVisible(flow: FlowData): boolean {
  if (!isDraftVisible(flow)) return false;
  if (!siteConfig.posts?.showFuturePosts) {
    if (new Date(flow.date) > new Date()) return false;
  }
  return true;
}

function parseFlowFile(fullPath: string, slug: string): FlowData {
  const fileContents = readUtf8File(fullPath);
  const { data: rawData, content } = matter(fileContents);

  const parsed = FlowSchema.safeParse(rawData);
  if (!parsed.success) {
    throw invalidFrontmatterError('flow frontmatter', fullPath, parsed.error);
  }
  const data = parsed.data;

  const h1Match = content.match(/^\s*#\s+(.+)/);
  const { contentWithoutH1, excerpt, headings } = extractContentMetrics(content, { withCounts: false });
  const date = data.date || slug.replace(/\//g, '-'); // slug is YYYY/MM/DD, convert to YYYY-MM-DD

  return {
    slug,
    date,
    title: data.title?.trim() || h1Match?.[1]?.trim() || date, // frontmatter(non-empty) → H1 → date
    tags: data.tags,
    draft: data.draft,
    commentable: data.commentable,
    content: contentWithoutH1,
    excerpt,
    headings,
  };
}

const allFlowsMemo = createProdMemo<FlowData[]>();

export function getAllFlows(): FlowData[] {
  // Prod-only memo: dev re-reads every call so HMR sees fresh flows.
  return allFlowsMemo.get(computeAllFlows);
}

function computeAllFlows(): FlowData[] {
  if (!fs.existsSync(flowsDirectory)) return [];

  const flows: FlowData[] = [];

  // Walk content/flows/YYYY/MM/ structure
  const yearDirs = fs.readdirSync(flowsDirectory, { withFileTypes: true });
  for (const yearEntry of yearDirs) {
    if (!yearEntry.isDirectory() || !/^\d{4}$/.test(yearEntry.name)) continue;
    const yearPath = path.join(flowsDirectory, yearEntry.name);

    const monthDirs = fs.readdirSync(yearPath, { withFileTypes: true });
    for (const monthEntry of monthDirs) {
      if (!monthEntry.isDirectory() || !/^\d{2}$/.test(monthEntry.name)) continue;
      const monthPath = path.join(yearPath, monthEntry.name);

      const dayItems = fs.readdirSync(monthPath, { withFileTypes: true });
      for (const dayItem of dayItems) {
        const rawName = dayItem.name.replace(/\.mdx?$/, '');
        if (!/^\d{2}$/.test(rawName)) continue;

        const year = yearEntry.name;
        const month = monthEntry.name;
        const day = rawName;
        const slug = `${year}/${month}/${day}`;
        let fullPath = '';

        if (dayItem.isFile() && (dayItem.name.endsWith('.md') || dayItem.name.endsWith('.mdx'))) {
          fullPath = path.join(monthPath, dayItem.name);
        } else if (dayItem.isDirectory()) {
          const indexFile = findMarkdownFile(path.join(monthPath, dayItem.name, 'index'));
          if (!indexFile) continue;
          fullPath = indexFile;
        } else {
          continue;
        }

        flows.push(parseFlowFile(fullPath, slug));
      }
    }
  }

  return flows.filter(isFlowVisible).sort(byDateDesc);
}

function visibleOrNull(flow: FlowData): FlowData | null {
  return isFlowVisible(flow) ? flow : null;
}

export function getFlowBySlug(slug: string): FlowData | null {
  if (!fs.existsSync(flowsDirectory)) return null;

  // slug format: "YYYY/MM/DD"
  const parts = slug.split('/');
  if (parts.length !== 3) return null;
  const [year, month, day] = parts;

  const basePath = path.join(flowsDirectory, year, month);
  if (!fs.existsSync(basePath)) return null;

  // A flat file, else a folder
  const fullPath = findMarkdownFile(path.join(basePath, day)) ?? findMarkdownFile(path.join(basePath, day, 'index'));
  return fullPath ? visibleOrNull(parseFlowFile(fullPath, slug)) : null;
}

export function getFlowsByYear(year: string): FlowData[] {
  return getAllFlows().filter(f => f.slug.startsWith(`${year}/`));
}

export function getFlowsByMonth(year: string, month: string): FlowData[] {
  return getAllFlows().filter(f => f.slug.startsWith(`${year}/${month}/`));
}

export function getFlowsByTag(tag: string): FlowData[] {
  return getAllFlows().filter(f => hasTag(f, tag));
}

export function getAdjacentFlows(slug: string): { prev: FlowData | null; next: FlowData | null } {
  const allFlows = getAllFlows(); // sorted newest-first
  const index = allFlows.findIndex(f => f.slug === slug);
  if (index === -1) return { prev: null, next: null };

  return {
    prev: index < allFlows.length - 1 ? allFlows[index + 1] : null, // older
    next: index > 0 ? allFlows[index - 1] : null, // newer
  };
}

export function getRecentFlows(limit: number = 5): FlowData[] {
  return getAllFlows().slice(0, limit);
}

export function getFlowTags(): Record<string, number> {
  const allFlows = getAllFlows();
  const tags: Record<string, number> = {};
  allFlows.forEach((flow) => {
    flow.tags.forEach((tag) => {
      const normalizedTag = tag.toLowerCase();
      tags[normalizedTag] = (tags[normalizedTag] || 0) + 1;
    });
  });
  return tags;
}
