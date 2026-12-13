import { CHART_SETUPS, CHART_TIMEFRAMES, formatDate, type ChartSetup, type ChartTimeframe, type LibraryChart } from '@drienova/shared';
import { Download, ImageIcon, Lock } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { RiskNote } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { ChartLightbox } from '@/components/ui/chart-lightbox';
import { useToast } from '@/components/ui/feedback';
import { SelectField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { JournalTabs } from '@/features/trades/JournalTabs';
import { openSignedMedia } from '@/features/trades/queries';
import { chartFileName, chartLessonHref, useChartLibrary, useChartSymbols, type ChartFilters } from './queries';

const setupLabel = (s: ChartSetup) => CHART_SETUPS.find((x) => x.value === s)?.label ?? s;

/** Reads the filters from the URL, ignoring anything that is not a known value. */
function useFilters(): [ChartFilters, (patch: Partial<ChartFilters>) => void, boolean] {
  const [params, setParams] = useSearchParams();
  const rawSetup = params.get('setup') ?? '';
  const rawTf = params.get('tf') ?? '';
  const filters: ChartFilters = {
    setup: CHART_SETUPS.some((s) => s.value === rawSetup) ? rawSetup as ChartSetup : '',
    timeframe: (CHART_TIMEFRAMES as readonly string[]).includes(rawTf) ? rawTf as ChartTimeframe : '',
    symbol: (params.get('symbol') ?? '').slice(0, 20),
  };
  const set = (patch: Partial<ChartFilters>) => {
    const next = { ...filters, ...patch };
    const out = new URLSearchParams({ view: 'charts' });
    if (next.setup) out.set('setup', next.setup);
    if (next.symbol) out.set('symbol', next.symbol);
    if (next.timeframe) out.set('tf', next.timeframe);
    setParams(out);
  };
  return [filters, set, Boolean(filters.setup || filters.symbol || filters.timeframe)];
}

export function ChartLibraryView() {
  const [filters, setFilters, filtered] = useFilters();
  const charts = useChartLibrary(filters);
  const symbols = useChartSymbols();
  const [open, setOpen] = useState<LibraryChart | null>(null);
  const rows = charts.data?.pages.flatMap((p) => p.rows) ?? [];

  return (
    <>
      <PageHeader eyebrow="Journal" title="Chart library"
        actions={rows.length > 0 && <span className="text-xs tabular text-muted">{rows.length}{charts.hasNextPage ? '+' : ''} {rows.length === 1 ? 'chart' : 'charts'}</span>}>
        Annotated charts from the mentor, for study. Each one shows what to notice and why. Education only, not a signal to buy or sell.
      </PageHeader>
      <JournalTabs current="charts" />
      <div className="page-bleed border-b border-line bg-surface-2/25 px-4 py-3 sm:px-6">
        <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[repeat(3,minmax(0,14rem))_auto]">
          <SelectField label="Setup" value={filters.setup} onChange={(e) => setFilters({ setup: e.target.value as ChartSetup | '' })}>
            <option value="">All setups</option>
            {CHART_SETUPS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </SelectField>
          <SelectField label="Symbol" value={filters.symbol} onChange={(e) => setFilters({ symbol: e.target.value })}>
            <option value="">All symbols</option>
            {[...new Set([...(symbols.data ?? []), ...(filters.symbol ? [filters.symbol] : [])])].map((s) => <option key={s} value={s}>{s}</option>)}
          </SelectField>
          <SelectField label="Timeframe" value={filters.timeframe} onChange={(e) => setFilters({ timeframe: e.target.value as ChartTimeframe | '' })}>
            <option value="">All timeframes</option>
            {CHART_TIMEFRAMES.map((t) => <option key={t} value={t}>{t}</option>)}
          </SelectField>
          {filtered && <Button variant="ghost" onClick={() => setFilters({ setup: '', symbol: '', timeframe: '' })}>Clear</Button>}
        </div>
      </div>

      {charts.isPending ? <LoadingBlock label="Loading charts" /> : charts.isError ? <div className="p-4 sm:p-6"><ErrorNotice error={charts.error} onRetry={() => void charts.refetch()} /></div> :
       rows.length === 0 ? (
        <div className="p-4 sm:p-6">
          <EmptyState icon={<ImageIcon />} title={filtered ? 'No charts match these filters' : 'No charts yet'}>
            {filtered ? 'Try another setup, symbol or timeframe.' : 'Annotated charts from the mentor will appear here.'}
          </EmptyState>
        </div>
      ) : (
        <>
          <ul aria-label="Charts" className="page-bleed divide-y divide-line">
            {rows.map((c) => <ChartRow key={c.id} chart={c} onOpen={() => setOpen(c)} />)}
          </ul>
          {charts.hasNextPage && (
            <div className="flex justify-center p-4">
              <Button variant="secondary" size="sm" loading={charts.isFetchingNextPage} onClick={() => void charts.fetchNextPage()}>Load more charts</Button>
            </div>
          )}
        </>
      )}
      <RiskNote className="max-w-2xl px-4 py-6 sm:px-6" />
      {open && <ChartViewer chart={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ChartRow({ chart, onOpen }: { chart: LibraryChart; onOpen: () => void }) {
  const locked = chart.can_view_chart === false;
  return (
    <li className="grid gap-x-4 gap-y-1.5 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold">{chart.symbol}</span>
          <span className="rounded border border-line px-1.5 font-mono text-xs text-muted">{chart.timeframe}</span>
          <Badge tone="accent">{setupLabel(chart.setup)}</Badge>
        </p>
        <p className="mt-1 font-medium wrap-anywhere">{chart.title}</p>
        {chart.note && <p className="mt-0.5 line-clamp-2 text-sm text-muted wrap-anywhere">{chart.note}</p>}
        <p className="mt-1 text-xs text-muted">{chart.published_at && formatDate(chart.published_at)}</p>
      </div>
      {locked ? (
        <div className="flex items-center gap-2 text-sm">
          <Lock aria-hidden className="size-4 text-muted" />
          <span className="text-muted">Membership needed</span>
          <Link to="/membership" className="font-medium text-accent-text underline-offset-4 hover:underline">Upgrade to view</Link>
        </div>
      ) : (
        <Button size="sm" variant="secondary" className="w-fit" onClick={onOpen} aria-label={`View chart: ${chart.title}`}>View chart</Button>
      )}
    </li>
  );
}

/** Signs the image only when opened, so listing the library makes no media requests. */
function ChartViewer({ chart, onClose }: { chart: LibraryChart; onClose: () => void }) {
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);
  const lesson = chartLessonHref(chart);
  // Cached a little shorter than the link's lifetime, so reopening a chart does not sign it again.
  const media = useQuery({
    queryKey: ['library-chart-url', chart.id],
    queryFn: () => openSignedMedia('library_chart', chart.id),
    staleTime: 4 * 60_000,
    gcTime: 4 * 60_000,
    retry: false,
  });
  const src = media.data?.url ?? null;
  const error = media.isError ? (media.error as Error).message : null;

  async function download() {
    if (!src) return;
    setDownloading(true);
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error('download failed');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = chartFileName(chart);
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not download the chart. Open it again and retry.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <ChartLightbox title={`${chart.symbol} · ${chart.timeframe} · ${chart.title}`} ariaLabel="Library chart" src={src}
      alt={`${setupLabel(chart.setup)} chart for ${chart.symbol} on the ${chart.timeframe} timeframe: ${chart.title}`}
      loading={!src && !error} error={error} onClose={onClose}
      actions={src && <Button size="sm" variant="secondary" loading={downloading} onClick={() => void download()}><Download aria-hidden className="size-4" />Download</Button>}
      footer={(chart.note || lesson || chart.trade_id) && (
        <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
          {chart.note && <p className="whitespace-pre-line wrap-anywhere"><span className="font-semibold">What to notice: </span>{chart.note}</p>}
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {lesson && <Link to={lesson} className="font-medium text-accent-text underline-offset-4 hover:underline">Related lesson: {chart.lessons?.title}</Link>}
            {chart.trade_id && <Link to={`/trades?post=${chart.trade_id}`} className="font-medium text-accent-text underline-offset-4 hover:underline">Related journal entry</Link>}
          </p>
        </div>
      )} />
  );
}
