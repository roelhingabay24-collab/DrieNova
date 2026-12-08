import type { TradeOutcome } from '@drienova/shared';
import { CandlestickChart, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { RiskNote } from '@/components/brand';
import { useMemberships } from '@/features/learning/queries';
import { openSignedMedia, useTradeFeed } from './queries';
import { TradeRow, useMediaQuery, type TradeWithUpdates } from './TradeList';
import { TradeTicket } from './TradeTicket';

function ChartDialog({ tradeId, onClose }: { tradeId: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
    openSignedMedia('trade_chart', tradeId).then((r) => setUrl(r.url), (e: Error) => setError(e.message));
  }, [tradeId]);
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Trade chart"
      className="motion-pop m-auto w-[min(960px,94vw)] rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/60">
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <p className="font-semibold">Chart</p>
        <button type="button" onClick={() => ref.current?.close()} className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Close chart">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="p-4">
        {error ? <Notice kind="error">{error}</Notice> : url ? <img src={url} alt="Annotated chart for this journal entry" decoding="async"
          // Space is reserved before the signed image arrives, so the dialog does not jump.
          className="aspect-[16/10] w-full rounded-lg bg-surface-2 object-contain" /> : <LoadingBlock label="Loading chart" />}
      </div>
    </dialog>
  );
}

const outcomes: Record<TradeOutcome, string> = {
  target_hit: 'Target hit', stopped_out: 'Stopped out', breakeven: 'Breakeven',
  closed_manually: 'Closed manually', invalidated: 'Invalidated',
};

export function TradeFeedPage() {
  const membership = useMemberships();
  const [params, setParams] = useSearchParams();
  const instrument = params.get('instrument')?.slice(0, 30) ?? '';
  const rawSince = params.get('since') ?? '';
  const since = /^\d{4}-\d{2}-\d{2}$/.test(rawSince) && Number.isFinite(Date.parse(rawSince)) ? rawSince : '';
  const rawOutcome = params.get('outcome') ?? '';
  const outcome = Object.hasOwn(outcomes, rawOutcome) ? rawOutcome as TradeOutcome : '';
  const filtered = Boolean(instrument || since || outcome);
  const feed = useTradeFeed({ instrument, since, outcome });
  const [chartFor, setChartFor] = useState<string | null>(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  const trades = (feed.data?.pages.flatMap((page) => page.rows) ?? []) as TradeWithUpdates[];
  const active = membership.data && ['active', 'ending_soon'].includes(membership.data.summary.state);
  const selected = trades.find((t) => t.id === params.get('post')) ?? trades[0];

  const detail = (t: TradeWithUpdates) => (
    <TradeTicket key={t.id} trade={t} updates={t.trade_updates} onViewChart={() => setChartFor(t.id)} />
  );

  return (
    <>
      <PageHeader eyebrow="Journal" title="Trading journal"
        actions={trades.length > 0 && <span className="text-xs tabular text-muted">{trades.length} {trades.length === 1 ? 'entry' : 'entries'}</span>}>
        The mentor’s own trades and market observations, for learning. Each entry stays for 30 days; outcomes and corrections are
        added under the original, which is never edited. Not a recommendation to buy or sell.
      </PageHeader>
      {(active || trades.length > 0 || filtered) && <form key={`${instrument}/${since}/${outcome}`} className="page-bleed grid grid-cols-2 items-end gap-3 border-b border-line bg-surface-2/25 px-4 py-3 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]" onSubmit={(event) => {
        event.preventDefault();
        const next = new URLSearchParams();
        for (const [key, value] of new FormData(event.currentTarget)) {
          const entry = String(value).trim();
          if (entry) next.set(key, entry);
        }
        setParams(next);
      }}>
        <TextField label="Instrument" name="instrument" defaultValue={instrument} placeholder="e.g. BTCUSDT" maxLength={30} />
        <SelectField label="Outcome" name="outcome" defaultValue={outcome}>
          <option value="">Any outcome</option>
          {Object.entries(outcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
        <TextField label="Published since (PHT)" type="date" name="since" defaultValue={since} />
        <div className="flex items-end gap-2"><Button variant="secondary" type="submit" className="w-full lg:w-auto">Filter</Button>{filtered && <Button variant="ghost" onClick={() => setParams({})}>Clear</Button>}</div>
      </form>}
      {feed.isError ? <ErrorNotice error={feed.error} onRetry={() => feed.refetch()} /> :
       feed.isPending ? <LoadingBlock label="Loading journal entries" /> :
       trades.length === 0 ? (
        filtered && active ? (
          <EmptyState icon={<CandlestickChart />} title="No matching journal entries" action={<Button variant="secondary" onClick={() => setParams({})}>Clear filters</Button>} />
        ) : active ? (
          <EmptyState icon={<CandlestickChart />} title="No journal entries right now">New entries appear here as soon as they are published.</EmptyState>
        ) : (
          <EmptyState icon={<CandlestickChart />} title="The trading journal is for members" action={<ButtonLink to="/pricing">See membership</ButtonLink>}>
            An active membership shows every entry published in the last 30 days.
          </EmptyState>
        )
      ) : (
        <div className="page-bleed lg:grid lg:min-h-[calc(100dvh-14rem)] lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)]">
          <div className="min-w-0">
            <ul aria-label="Journal entries" className="divide-y divide-line border-b border-line">
              {trades.map((t, i) => (
                <li key={t.id}>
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
      {chartFor && <ChartDialog tradeId={chartFor} onClose={() => setChartFor(null)} />}
    </>
  );
}
