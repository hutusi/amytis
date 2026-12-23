'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import * as d3 from 'd3';
import { useLanguage } from '@/components/LanguageProvider';
import { GRAPH_PLACEHOLDER } from '@/lib/ui-classes';
import type { TranslationKey } from '@/i18n/translations';

// Reactive mobile detection via useSyncExternalStore (avoids setState-in-effect lint rule)
function subscribeToResize(callback: () => void) {
  window.addEventListener('resize', callback);
  return () => window.removeEventListener('resize', callback);
}
function getIsMobile() { return window.innerWidth < 768; }
function getServerIsMobile() { return false; }

// The force simulation is continuous animation and the SVG is mouse-only, so
// reduced-motion users get the searchable list view instead — it carries the
// same content and is keyboard/AT-accessible.
function subscribeToMotionPref(callback: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}
function getPrefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function getServerPrefersReducedMotion() { return false; }

interface GraphNode extends d3.SimulationNodeDatum {
  id: string;
  title: string;
  type: 'post' | 'note' | 'flow' | 'series';
  url: string;
  connections: number;
}

interface GraphEdge {
  source: string | GraphNode;
  target: string | GraphNode;
  type: 'wikilink' | 'series';
}

interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const NODE_COLORS: Record<string, string> = {
  note: 'var(--accent)',
  post: '#2563eb',
  flow: '#f59e0b',
  series: '#10b981',
};

const TYPE_FILTERS = ['note', 'post', 'flow', 'series'] as const;

const TYPE_LABELS: Record<GraphNode['type'], TranslationKey> = {
  note: 'search_type_note',
  post: 'search_type_post',
  flow: 'search_type_flow',
  series: 'series',
};

function nodeRadius(connections: number): number {
  return Math.max(5, Math.min(20, 5 + connections * 1.5));
}

export default function KnowledgeGraph() {
  const svgRef = useRef<SVGSVGElement>(null);
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => { routerRef.current = router; });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTypes, setActiveTypes] = useState<Set<string>>(new Set(TYPE_FILTERS));
  const isMobile = useSyncExternalStore(subscribeToResize, getIsMobile, getServerIsMobile);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToMotionPref,
    getPrefersReducedMotion,
    getServerPrefersReducedMotion
  );
  const useListView = isMobile || prefersReducedMotion;
  const [graphData, setGraphData] = useState<GraphData | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const { t, tWith } = useLanguage();
  // The tooltip is written from d3 handlers. Through a ref, so that switching
  // language doesn't restart the simulation.
  const describeNodeRef = useRef<(node: GraphNode) => string>(() => '');
  useEffect(() => {
    describeNodeRef.current = node =>
      `${t(TYPE_LABELS[node.type])} · ${tWith('graph_links_count', { count: node.connections })}`;
  });

  useEffect(() => {
    fetch('/knowledge-graph.json')
      .then(res => {
        if (!res.ok) throw new Error('Graph data not found.');
        return res.json();
      })
      .then((data: GraphData) => {
        setGraphData(data);
        setLoading(false);
      })
      .catch((err: Error) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!graphData || !svgRef.current || useListView) return;

    const svg = svgRef.current;
    const width = svg.clientWidth || 800;
    const height = svg.clientHeight || 600;

    // Clear previous content
    d3.select(svg).selectAll('*').remove();

    // Deep-copy nodes so simulation can modify them
    const filteredNodes: GraphNode[] = graphData.nodes
      .filter(n => activeTypes.has(n.type))
      .map(n => ({ ...n }));

    const filteredNodeIds = new Set(filteredNodes.map(n => n.id));
    const filteredEdges: GraphEdge[] = graphData.edges
      .filter(e => {
        const src = typeof e.source === 'string' ? e.source : e.source.id;
        const tgt = typeof e.target === 'string' ? e.target : e.target.id;
        return filteredNodeIds.has(src) && filteredNodeIds.has(tgt);
      })
      .map(e => ({ ...e }));

    const svgEl = d3.select(svg);

    // Tooltip
    const tooltip = d3.select('body')
      .append('div')
      .style('position', 'fixed')
      .style('pointer-events', 'none')
      .style('background', 'var(--background)')
      .style('border', '1px solid color-mix(in srgb, var(--muted) 20%, transparent)')
      .style('border-radius', '6px')
      .style('padding', '6px 10px')
      .style('font-size', '12px')
      .style('color', 'var(--foreground)')
      .style('opacity', '0')
      .style('z-index', '100')
      .style('max-width', '200px')
      .style('box-shadow', '0 4px 6px rgba(0,0,0,0.1)');

    // Container group for zoom/pan
    const g = svgEl.append('g');

    // Zoom behavior
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 4])
      .on('zoom', (event) => {
        g.attr('transform', event.transform.toString());
      });

    svgEl.call(zoom);

    // Simulation
    const simulation = d3.forceSimulation<GraphNode>(filteredNodes)
      .force('link',
        d3.forceLink<GraphNode, GraphEdge>(filteredEdges)
          .id(d => d.id)
          .distance(80)
      )
      .force('charge', d3.forceManyBody<GraphNode>().strength(-150))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide<GraphNode>().radius(d => nodeRadius(d.connections) + 2));

    // Edges
    const link = g.append('g')
      .selectAll<SVGLineElement, GraphEdge>('line')
      .data(filteredEdges)
      .join('line')
      .attr('stroke', 'currentColor')
      .attr('stroke-opacity', 0.2)
      .attr('stroke-width', 1);

    // Node groups
    const node = g.append('g')
      .selectAll<SVGGElement, GraphNode>('g')
      .data(filteredNodes)
      .join('g')
      .style('cursor', 'pointer')
      .call(
        d3.drag<SVGGElement, GraphNode>()
          .on('start', (event, d) => {
            if (!event.active) simulation.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on('drag', (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on('end', (event, d) => {
            if (!event.active) simulation.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          })
      )
      .on('click', (_, d) => {
        routerRef.current.push(d.url);
      })
      .on('mouseenter', (event: MouseEvent, d) => {
        tooltip.style('opacity', '1').text('');
        tooltip.append('span').style('font-weight', 'bold').text(d.title);
        tooltip.append('br');
        tooltip.append('span').style('opacity', '0.6').text(describeNodeRef.current(d));
      })
      .on('mousemove', (event: MouseEvent) => {
        tooltip
          .style('left', `${event.clientX + 12}px`)
          .style('top', `${event.clientY - 20}px`);
      })
      .on('mouseleave', () => {
        tooltip.style('opacity', '0');
      });

    node.append('circle')
      .attr('r', d => nodeRadius(d.connections))
      .attr('fill', d => NODE_COLORS[d.type] || '#888')
      .attr('fill-opacity', 0.85)
      .attr('stroke', '#fff')
      .attr('stroke-opacity', 0.3)
      .attr('stroke-width', 1.5);

    // Labels for well-connected nodes
    node.filter(d => d.connections >= 3)
      .append('text')
      .text(d => d.title.length > 20 ? d.title.slice(0, 18) + '…' : d.title)
      .attr('x', d => nodeRadius(d.connections) + 4)
      .attr('y', 4)
      .attr('font-size', '10px')
      .attr('fill', 'currentColor')
      .attr('opacity', 0.7)
      .attr('pointer-events', 'none');

    simulation.on('tick', () => {
      link
        .attr('x1', d => (d.source as GraphNode).x ?? 0)
        .attr('y1', d => (d.source as GraphNode).y ?? 0)
        .attr('x2', d => (d.target as GraphNode).x ?? 0)
        .attr('y2', d => (d.target as GraphNode).y ?? 0);

      node.attr('transform', d => `translate(${d.x ?? 0},${d.y ?? 0})`);
    });

    // After simulation cools, fit all nodes into view
    simulation.on('end', () => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      filteredNodes.forEach(d => {
        const r = nodeRadius(d.connections);
        x0 = Math.min(x0, (d.x ?? 0) - r);
        y0 = Math.min(y0, (d.y ?? 0) - r);
        x1 = Math.max(x1, (d.x ?? 0) + r);
        y1 = Math.max(y1, (d.y ?? 0) + r);
      });
      if (!isFinite(x0) || x1 <= x0 || y1 <= y0) return;

      const padding = 40;
      const scale = Math.min(
        (width - padding * 2) / (x1 - x0),
        (height - padding * 2) / (y1 - y0)
      );
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const tx = width / 2 - scale * cx;
      const ty = height / 2 - scale * cy;

      svgEl.transition().duration(600)
        .call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
    });

    return () => {
      simulation.stop();
      tooltip.remove();
    };
  }, [graphData, activeTypes, useListView]);

  function toggleType(type: string) {
    setActiveTypes(prev => {
      const next = new Set(prev);
      if (next.has(type)) {
        if (next.size > 1) next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  }

  if (loading) {
    return (
      <div className={`${GRAPH_PLACEHOLDER} text-muted text-sm`}>
        {t('graph_loading')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-line bg-surface-faint p-8 text-center text-sm text-muted">
        <p className="mb-2">{t('graph_unavailable')}</p>
        {process.env.NODE_ENV === 'development' && (
          <p>
            Run{' '}
            <code className="text-xs bg-surface-soft px-1.5 py-0.5 rounded">bun run build:graph</code>{' '}
            to generate it.
          </p>
        )}
      </div>
    );
  }

  // Mobile and reduced-motion: render the searchable list view
  if (useListView && graphData) {
    const filtered = graphData.nodes
      .filter(n => activeTypes.has(n.type))
      .filter(n => !searchQuery || n.title.toLowerCase().includes(searchQuery.toLowerCase()));

    return (
      <div className="space-y-4">
        <input
          type="text"
          placeholder={t('graph_search_placeholder')}
          aria-label={t('graph_search_placeholder')}
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-transparent outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
        />
        <div className="space-y-1">
          {filtered.map(n => (
            <Link
              key={n.id}
              href={n.url}
              className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-surface-soft no-underline text-sm text-foreground"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: NODE_COLORS[n.type] }}
              />
              <span className="flex-1 truncate">{n.title}</span>
              <span className="text-xs text-muted">{t(TYPE_LABELS[n.type])}</span>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter strip */}
      <div className="flex items-center gap-2 flex-wrap">
        {TYPE_FILTERS.map(type => (
          <button
            key={type}
            onClick={() => toggleType(type)}
            aria-pressed={activeTypes.has(type)}
            className={`flex items-center gap-1.5 px-3 py-1 text-xs rounded-full border transition-colors ${
              activeTypes.has(type)
                ? 'border-current text-foreground'
                : 'border-line text-muted'
            }`}
          >
            <span className="w-2 h-2 rounded-full" style={{ background: NODE_COLORS[type] }} />
            {t(TYPE_LABELS[type])}
          </button>
        ))}
        {graphData && (
          <span className="text-xs text-muted ml-auto">
            {tWith('graph_nodes_count', {
              count: graphData.nodes.filter(n => activeTypes.has(n.type)).length,
            })}
          </span>
        )}
      </div>

      {/* Graph SVG — mouse-driven; keyboard/AT and reduced-motion users get
          the list view above instead. */}
      <svg
        ref={svgRef}
        role="img"
        aria-label={t('graph_aria_label')}
        className="w-full rounded-lg border border-line bg-surface-faint"
        style={{ height: '600px' }}
      />
    </div>
  );
}
