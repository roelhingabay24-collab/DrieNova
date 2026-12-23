import type { TradeOutcome } from '@drienova/shared';
import { useQueryClient } from '@tanstack/react-query';
import { BarChart3, Bookmark, BookmarkPlus, Calendar, CandlestickChart, Check, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { ChartLightbox } from '@/components/ui/chart-lightbox';
import { useToast } from '@/components/ui/feedback';
import { SelectField, TextField } from '@/components/ui/field';
import { EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { RiskNote } from '@/components/brand';
import { useMemberships } from '@/features/learning/queries';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { summarizeJournal } from './analytics';
import {
  defaultPresetName, filtersMatch, filtersToSearchParams, loadJournalPresets,
  MAX_JOURNAL_PRESETS, MAX_PRESET_NAME, phtDaysAgoIso, saveJournalPresets,
  type JournalFilterPreset, type JournalFilterState,
} from './presets';
import { openSignedMedia, useTradeFeed } from './queries';
import { useMediaQuery } from '@/lib/use-media-query';
import { TradeRow, type TradeWithUpdates } from './TradeList';
import { TradeTicket } from './TradeTicket';
import { JournalTabs } from './JournalTabs';
import { ChartLibraryView } from '@/features/charts/ChartLibraryView';

function ChartDialog({ trade, onClose }: { trade: TradeWithUpdates; onClose: () => void }) {
  const qc = useQueryClient();
  const outcomeUpdate = [...trade.trade_updates].reverse().find((u) => Boolean(u.chart_path));
  const cachedSetup = trade.chart_path
    ? qc.getQueryData<{ url: string }>(['trade-chart-preview', trade.id])?.url ?? null
    : null;
  const [setupUrl, setSetupUrl] = useState<string | null>(cachedSetup);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!cachedSetup && Boolean(trade.chart_path || outcomeUpdate));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const tasks: Promise<void>[] = [];
    if (trade.chart_path && !cachedSetup) {
      tasks.push(
        openSignedMedia('trade_chart', trade.id).then(
          (r) => { if (!cancelled) setSetupUrl(r.url); },
          (e: Error) => { if (!cancelled) setError(e.message); },
        ),
      );
    }
    if (outcomeUpdate) {
      tasks.push(
        openSignedMedia('trade_update_chart', outcomeUpdate.id).then(
          (r) => { if (!cancelled) setAfterUrl(r.url); },
          (e: Error) => { if (!cancelled && !trade.chart_path) setError(e.message); },
        ),
      );
    }
    if (tasks.length) {
      void Promise.all(tasks).finally(() => { if (!cancelled) setLoading(false); });
    } else {
      setLoading(false);
    }
    return () => { cancelled = true; };
  }, [trade.id, trade.chart_path, outcomeUpdate?.id, cachedSetup]);

  return (
    <ChartLightbox
      title={`${trade.instrument} chart`}
      ariaLabel="Trade chart"
      src={setupUrl}
      alt={`Annotated setup chart for ${trade.instrument}`}
      afterSrc={afterUrl}
      afterAlt={`Outcome chart for ${trade.instrument}`}
      loading={loading}
      error={error}
      onClose={onClose}
    />
  );
}

const OUTCOME_BAR: { key: TradeOutcome; label: string; bar: string; dot: string }[] = [
  { key: 'target_hit', label: 'Target hit', bar: 'bg-long', dot: 'bg-long' },
  { key: 'breakeven', label: 'Breakeven', bar: 'bg-accent', dot: 'bg-accent' },
  { key: 'closed_manually', label: 'Closed manually', bar: 'bg-muted', dot: 'bg-muted' },
  { key: 'invalidated', label: 'Invalidated', bar: 'bg-warn', dot: 'bg-warn' },
  { key: 'stopped_out', label: 'Stopped out', bar: 'bg-short', dot: 'bg-short' },
];

function JournalStatsPanel({ trades }: { trades: TradeWithUpdates[] }) {
  const stats = useMemo(() => summarizeJournal(trades), [trades]);
  return (
    <section aria-label="Journal educational review summary" className="page-bleed border-b border-line bg-surface-2/15 px-4 py-3.5 sm:px-6">
      {/* One ruled strip, not four floating stat cards. */}
      <div className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-surface px-3.5 py-2.5">
          <p className="text-xs text-muted">Loaded entries</p>
          <p className="mt-0.5 font-mono text-lg font-semibold tabular text-ink">
            {stats.total} <span className="font-sans text-xs font-normal text-muted">({stats.open} open · {stats.closed} closed)</span>
          </p>
        </div>
        <div className="min-w-0 bg-surface px-3.5 py-2.5">
          <p className="text-xs text-muted">Avg planned R : R</p>
          <p className="mt-0.5 font-mono text-lg font-semibold tabular text-ink">
            {stats.avgPlannedRR !== null ? `${stats.avgPlannedRR.toFixed(1)} : 1` : '—'}
          </p>
        </div>
        <div className="min-w-0 bg-surface px-3.5 py-2.5">
          <p className="text-xs text-muted">Recorded outcomes</p>
          <p className="mt-0.5 font-mono text-lg font-semibold tabular text-ink">
            {stats.outcomeTotal}
            {stats.outcomeTotal > 0 && (
              <span className="ml-1.5 font-sans text-xs font-normal text-long">
                {stats.outcomes.target_hit} target hit
              </span>
            )}
          </p>
        </div>
        <div className="min-w-0 bg-surface px-3.5 py-2.5">
          <p className="text-xs text-muted">Most covered</p>
          <p className="mt-0.5 truncate text-sm font-medium text-ink">
            {stats.topInstruments.length > 0
              ? stats.topInstruments.map((i) => `${i.instrument} (${i.count})`).join(' · ')
              : '—'}
          </p>
        </div>
      </div>

      {stats.outcomeTotal > 0 && (
        <div className="mt-3 rounded-lg border border-line bg-surface px-3.5 py-2.5">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2" aria-label="Outcome distribution">
            {OUTCOME_BAR.map(({ key, bar }) => {
              const count = stats.outcomes[key];
              if (!count) return null;
              return <div key={key} className={bar} style={{ width: `${(count / stats.outcomeTotal) * 100}%` }} />;
            })}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {OUTCOME_BAR.map(({ key, label, dot }) => {
              const count = stats.outcomes[key];
              if (!count) return null;
              return (
                <li key={key} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={cn('size-2 rounded-full', dot)} />
                  <span>{label}</span>
                  <span className="font-mono tabular text-ink">{count}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted">
        Historical educational review of loaded entries. Past setups and outcomes say nothing about future results.
      </p>
    </section>
  );
}

const outcomes: Record<TradeOutcome, string> = {
  target_hit: 'Target hit', stopped_out: 'Stopped out', breakeven: 'Breakeven',
  closed_manually: 'Closed manually', invalidated: 'Invalidated',
};

const STATUS_CHIPS: { value: '' | 'open' | 'closed'; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
];

/** Journal route: trade entries by default, the chart library with ?view=charts. */
export function TradeFeedPage() {
  const [params] = useSearchParams();
  return params.get('view') === 'charts' ? <ChartLibraryView /> : <TradeJournal />;
}

function TradeJournal() {
  const { userId } = useAuth();
  const toast = useToast();
  const membership = useMemberships();
  const [params, setParams] = useSearchParams();
  const instrument = params.get('instrument')?.slice(0, 30) ?? '';
  const rawSince = params.get('since') ?? '';
  const since = /^\d{4}-\d{2}-\d{2}$/.test(rawSince) && Number.isFinite(Date.parse(rawSince)) ? rawSince : '';
  const rawOutcome = params.get('outcome') ?? '';
  const outcome = Object.hasOwn(outcomes, rawOutcome) ? rawOutcome as TradeOutcome : '';
  const rawStatus = params.get('status') ?? '';
  const statusFilter = rawStatus === 'open' || rawStatus === 'closed' ? rawStatus : '';
  const filtered = Boolean(instrument || since || outcome || statusFilter);
  // On phones the full filter form sits behind a button so the entries stay on the first screen.
  const formFilters = [instrument, since, outcome].filter(Boolean).length;
  const [filtersOpen, setFiltersOpen] = useState(formFilters > 0);
  const feed = useTradeFeed({ instrument, since, outcome });
  const [chartFor, setChartFor] = useState<TradeWithUpdates | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [presets, setPresets] = useState<JournalFilterPreset[]>(() => loadJournalPresets(userId));
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');
  const sevenDaysAgo = useMemo(() => phtDaysAgoIso(7), []);
  const currentFilters = useMemo<JournalFilterState>(
    () => ({ instrument, outcome, since, status: statusFilter }),
    [instrument, outcome, since, statusFilter],
  );
  const activePreset = useMemo(
    () => presets.find((p) => filtersMatch(p.filters, currentFilters)) ?? null,
    [presets, currentFilters],
  );
  const canSavePreset = filtered && !activePreset && presets.length < MAX_JOURNAL_PRESETS;
  const wide = useMediaQuery('(min-width: 1024px)');

  useEffect(() => {
    setPresets(loadJournalPresets(userId));
    setSavingPreset(false);
  }, [userId]);

  useEffect(() => {
    if (!filtered) setSavingPreset(false);
  }, [filtered]);
  const allTrades = useMemo(
    () => (feed.data?.pages.flatMap((page) => page.rows) ?? []) as TradeWithUpdates[],
    [feed.data],
  );
  const trades = useMemo(
    () => (statusFilter ? allTrades.filter((t) => t.status === statusFilter) : allTrades),
    [allTrades, statusFilter],
  );
  const statusCounts = useMemo(() => ({
    '': allTrades.length,
    open: allTrades.filter((t) => t.status === 'open').length,
    closed: allTrades.filter((t) => t.status === 'closed').length,
  }), [allTrades]);
  const active = membership.data && ['active', 'ending_soon'].includes(membership.data.summary.state);
  const selected = trades.find((t) => t.id === params.get('post')) ?? trades[0];

  // One stable listener reads the latest list and selection, so no keypress is lost while React
  // re-registers it (for example just after the chart dialog closes). Open dialogs still block it.
  const stepState = useRef({ trades, selected, params, setParams });
  useLayoutEffect(() => { stepState.current = { trades, selected, params, setParams }; });
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [role="listbox"], [role="combobox"]')) return;
      const step = e.key === 'j' || e.key === 'ArrowDown' ? 1 : e.key === 'k' || e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      const { trades, selected, params, setParams } = stepState.current;
      if (trades.length < 2) return;
      const current = selected ? trades.findIndex((t) => t.id === selected.id) : 0;
      const nextIndex = Math.max(0, Math.min(trades.length - 1, current + step));
      const nextTrade = trades[nextIndex];
      if (!nextTrade || nextTrade.id === selected?.id) return;
      e.preventDefault();
      const next = new URLSearchParams(params);
      next.set('post', nextTrade.id);
      setParams(next, { replace: true });
      document.querySelector<HTMLElement>(`[data-trade-id="${CSS.escape(nextTrade.id)}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function setStatus(nextStatus: '' | 'open' | 'closed') {
    const next = new URLSearchParams(params);
    if (nextStatus) next.set('status', nextStatus);
    else next.delete('status');
    next.delete('post');
    setParams(next);
  }

  function toggleLast7Days() {
    const nextSince = since === sevenDaysAgo ? '' : sevenDaysAgo;
    setParams(filtersToSearchParams({ ...currentFilters, since: nextSince }));
  }

  function openSavePreset() {
    setPresetName(defaultPresetName(currentFilters, outcomes, sevenDaysAgo));
    setSavingPreset(true);
  }

  function commitPreset(event: FormEvent) {
    event.preventDefault();
    const name = presetName.trim().slice(0, MAX_PRESET_NAME);
    if (!name || !filtered) return;
    const nextPreset: JournalFilterPreset = {
      id: crypto.randomUUID(),
      name,
      filters: currentFilters,
      createdAt: new Date().toISOString(),
    };
    const nextList = [nextPreset, ...presets.filter((p) => !filtersMatch(p.filters, currentFilters))].slice(0, MAX_JOURNAL_PRESETS);
    setPresets(nextList);
    saveJournalPresets(userId, nextList);
    setSavingPreset(false);
    setPresetName('');
    toast.success('Filter preset saved', name);
  }

  function removePreset(preset: JournalFilterPreset) {
    const nextList = presets.filter((p) => p.id !== preset.id);
    setPresets(nextList);
    saveJournalPresets(userId, nextList);
    toast.info('Preset removed', preset.name);
  }

  function applyPreset(preset: JournalFilterPreset) {
    setParams(filtersToSearchParams(preset.filters));
  }

  const detail = (t: TradeWithUpdates) => (
    <TradeTicket key={t.id} trade={t} updates={t.trade_updates} previewChart onViewChart={() => setChartFor(t)} />
  );

  return (
    <>
      <PageHeader eyebrow="Journal" title="Trading journal"
        actions={trades.length > 0 && <span className="text-xs tabular text-muted">{trades.length} {trades.length === 1 ? 'entry' : 'entries'}</span>}>
        Worked examples from the instructor’s own trades, for learning. Each entry stays for 30 days; outcomes and corrections are
        added under the original, which is never edited. Not a recommendation to buy or sell.
      </PageHeader>
      <JournalTabs current="trades" />
      {(active || allTrades.length > 0 || filtered) && (
        <div className="page-bleed border-b border-line bg-surface-2/25 px-4 py-3 sm:px-6">
          <form id="journal-filters" key={`${instrument}/${since}/${outcome}`} className={cn('grid grid-cols-2 items-end gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]', !filtersOpen && 'max-lg:hidden')} onSubmit={(event) => {
            event.preventDefault();
            const next = new URLSearchParams();
            for (const [key, value] of new FormData(event.currentTarget)) {
              const entry = String(value).trim();
              if (entry) next.set(key, entry);
            }
            if (statusFilter) next.set('status', statusFilter);
            setParams(next);
          }}>
            <TextField label="Instrument" name="instrument" defaultValue={instrument} placeholder="e.g. BTCUSDT" maxLength={30} />
            <SelectField label="Outcome" name="outcome" defaultValue={outcome}>
              <option value="">Any outcome</option>
              {Object.entries(outcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </SelectField>
            <TextField label="Published since (PHT)" type="date" name="since" defaultValue={since} />
            <div className="flex items-end gap-2"><Button variant="secondary" type="submit" className="w-full lg:w-auto">Filter</Button>{filtered && <Button variant="ghost" onClick={() => setParams({})}>Clear</Button>}</div>
          </form>
          <div className={cn('mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5', !filtersOpen && 'max-lg:mt-0 max-lg:border-t-0 max-lg:pt-0')}>
            <button type="button" aria-expanded={filtersOpen} aria-controls="journal-filters" onClick={() => setFiltersOpen((v) => !v)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-medium text-ink transition-colors hover:bg-surface-2 pointer-coarse:min-h-11 lg:hidden">
              <SlidersHorizontal aria-hidden className="size-3.5" />Filters{formFilters > 0 && <span className="rounded-full bg-accent-soft px-1.5 text-[11px] tabular text-accent-text">{formFilters}</span>}
            </button>
            {filtered && !filtersOpen && <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setParams({})}>Clear</Button>}
            <div role="group" aria-label="Filter by status" className="flex flex-wrap items-center gap-1.5">
              {STATUS_CHIPS.map((chip) => {
                const pressed = statusFilter === chip.value;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => setStatus(chip.value)}
                    className={cn(
                      'inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors pointer-coarse:min-h-9',
                      pressed
                        ? 'border-accent/40 bg-accent-soft text-accent-text'
                        : 'border-line bg-surface text-muted hover:border-muted/50 hover:text-ink',
                    )}
                  >
                    <span>{chip.label}</span>
                    {allTrades.length > 0 && <span className="font-mono text-[11px] tabular opacity-80">{statusCounts[chip.value]}</span>}
                  </button>
                );
              })}
            </div>
            <span aria-hidden className="mx-0.5 hidden h-4 w-px bg-line sm:inline-block" />
            <button
              type="button"
              aria-pressed={since === sevenDaysAgo}
              onClick={toggleLast7Days}
              className={cn(
                'inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors pointer-coarse:min-h-9',
                since === sevenDaysAgo
                  ? 'border-accent/40 bg-accent-soft text-accent-text'
                  : 'border-line bg-surface text-muted hover:border-muted/50 hover:text-ink',
              )}
            >
              <Calendar aria-hidden className="size-3" />
              Last 7 days
            </button>
            {allTrades.length > 0 && (
              <button
                type="button"
                aria-expanded={showStats}
                onClick={() => setShowStats((v) => !v)}
                className={cn(
                  'inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors pointer-coarse:min-h-9',
                  showStats
                    ? 'border-accent/40 bg-accent-soft text-accent-text'
                    : 'border-line bg-surface text-muted hover:border-muted/50 hover:text-ink',
                )}
              >
                <BarChart3 aria-hidden className="size-3" />
                Review stats
              </button>
            )}
            {canSavePreset && !savingPreset && (
              <button
                type="button"
                onClick={openSavePreset}
                className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:border-accent/60 hover:text-accent-text pointer-coarse:min-h-9"
              >
                <BookmarkPlus aria-hidden className="size-3.5 text-accent-text" />
                Save filter
              </button>
            )}
            {savingPreset && (
              <form onSubmit={commitPreset} className="inline-flex flex-wrap items-center gap-1.5">
                <label htmlFor="journal-preset-name" className="sr-only">Preset name</label>
                <input
                  id="journal-preset-name"
                  type="text"
                  autoFocus
                  maxLength={MAX_PRESET_NAME}
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setSavingPreset(false);
                    }
                  }}
                  placeholder="Preset name"
                  className="h-7 w-40 rounded-full border border-accent bg-surface px-3 text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/35 pointer-coarse:h-9 pointer-coarse:text-base"
                />
                <button
                  type="submit"
                  disabled={!presetName.trim()}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full bg-accent px-2.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-50 pointer-coarse:min-h-9"
                >
                  <Check aria-hidden className="size-3" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setSavingPreset(false)}
                  aria-label="Cancel saving preset"
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors hover:text-ink pointer-coarse:size-9"
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              </form>
            )}
            {trades.length > 1 && (
              <span className="ml-auto hidden items-center gap-1.5 text-xs text-muted lg:inline-flex">
                <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink">J</kbd>
                <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink">K</kbd>
                <span>step rows</span>
              </span>
            )}
          </div>
          {presets.length > 0 && (
            <div role="region" aria-label="Saved filter presets" className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 pr-1 text-[11px] font-medium text-muted">
                <Bookmark aria-hidden className="size-3" />
                Saved
              </span>
              {presets.map((preset) => {
                const activeChip = activePreset?.id === preset.id;
                return (
                  <span
                    key={preset.id}
                    className={cn(
                      'inline-flex items-center overflow-hidden rounded-full border text-xs transition-colors',
                      activeChip
                        ? 'border-accent/40 bg-accent-soft text-accent-text'
                        : 'border-line bg-surface text-ink hover:border-muted/50',
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={activeChip}
                      onClick={() => applyPreset(preset)}
                      className="inline-flex min-h-7 cursor-pointer items-center pl-2.5 pr-1.5 font-medium pointer-coarse:min-h-9"
                    >
                      {preset.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove preset ${preset.name}`}
                      onClick={() => removePreset(preset)}
                      className={cn(
                        'inline-flex min-h-7 cursor-pointer items-center px-1.5 transition-colors pointer-coarse:min-h-9',
                        activeChip ? 'text-accent-text/75 hover:text-accent-text' : 'text-muted hover:text-short',
                      )}
                    >
                      <X aria-hidden className="size-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}
      {showStats && trades.length > 0 && <JournalStatsPanel trades={trades} />}
      {feed.isError ? <ErrorNotice error={feed.error} onRetry={() => feed.refetch()} /> :
       feed.isPending ? <LoadingBlock label="Loading journal entries" /> :
       trades.length === 0 ? (
        filtered && (active || allTrades.length > 0) ? (
          <EmptyState icon={<CandlestickChart />} title={feed.hasNextPage ? 'No matching loaded journal entries' : 'No matching journal entries'} action={
            <div className="flex flex-wrap justify-center gap-2">
              {feed.hasNextPage && <Button loading={feed.isFetchingNextPage} onClick={() => feed.fetchNextPage()}>Load older posts</Button>}
              <Button variant="secondary" onClick={() => setParams({})}>Clear filters</Button>
            </div>
          } />
        ) : active ? (
          <EmptyState icon={<CandlestickChart />} title="No journal entries right now" action={<ButtonLink to="/videos" variant="secondary" size="sm">Watch the video library</ButtonLink>}>New entries appear here as soon as they are published.</EmptyState>
        ) : (
          <EmptyState icon={<CandlestickChart />} title="The trading journal is for members" action={<ButtonLink to="/pricing">See membership</ButtonLink>}>
            An active membership shows every entry published in the last 30 days.
          </EmptyState>
        )
      ) : (
        <div className="page-bleed lg:grid lg:min-h-[calc(100svh-14rem)] lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)]">
          <div className="min-w-0">
            <ul aria-label="Journal entries" className="divide-y divide-line border-b border-line">
              {trades.map((t, i) => (
                <li key={t.id} data-trade-id={t.id}>
                  <TradeRow trade={t} to={`?${new URLSearchParams({ ...Object.fromEntries(params), post: t.id })}`} selected={t.id === selected?.id} index={i} />
                  {!wide && t.id === selected?.id && <div className="px-4 pb-4 pt-2 sm:px-6">{detail(t)}</div>}
                </li>
              ))}
            </ul>
            {feed.hasNextPage && (
              <div className="flex justify-center p-4">
                <Button variant="secondary" size="sm" loading={feed.isFetchingNextPage} onClick={() => feed.fetchNextPage()}>Load older posts</Button>
              </div>
            )}
            <RiskNote className="max-w-2xl px-4 py-6 sm:px-6" />
          </div>
          {wide && selected && (
            <aside aria-label="Selected post" className="border-l border-line p-5"><div className="sticky top-16">{detail(selected)}</div></aside>
          )}
        </div>
      )}
      {chartFor && <ChartDialog trade={chartFor} onClose={() => setChartFor(null)} />}
    </>
  );
}
