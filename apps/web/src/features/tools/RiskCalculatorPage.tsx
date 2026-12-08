import { AlertTriangle, Check, Copy, RotateCcw, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { RiskNote } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { Badge, Card, Notice, PageHeader } from '@/components/ui/misc';
import { Direction } from '@/features/trades/TradeTicket';
import { cn } from '@/lib/cn';
import { calculatePositionRisk, formatMoney, formatUnits, type CalcCurrency } from './riskCalc';

const CURRENCIES: CalcCurrency[] = ['PHP', 'USD', 'USDT'];
const RISK_PRESETS = ['0.5', '1', '2', '3'] as const;

const EXAMPLE = {
  currency: 'USDT' as CalcCurrency,
  balance: '10000',
  riskPercent: '1',
  entry: '64250',
  stop: '62900',
  target: '66000',
};

function MetricRow({ label, value, tone }: { label: string; value: string; tone?: 'long' | 'short' | 'warn' }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn(
        'font-mono text-sm font-medium tabular',
        tone === 'long' && 'text-long',
        tone === 'short' && 'text-short',
        tone === 'warn' && 'text-warn',
      )}>
        {value}
      </dd>
    </div>
  );
}

export function RiskCalculatorPage() {
  const toast = useToast();
  const [currency, setCurrency] = useState<CalcCurrency>('PHP');
  const [balance, setBalance] = useState('100000');
  const [riskPercent, setRiskPercent] = useState('1');
  const [entry, setEntry] = useState('100');
  const [stop, setStop] = useState('95');
  const [target, setTarget] = useState('112');
  const [copied, setCopied] = useState(false);

  const parsedTarget = target.trim() === '' ? null : Number(target);
  const result = useMemo(
    () => calculatePositionRisk({
      balance: Number(balance),
      riskPercent: Number(riskPercent),
      entry: Number(entry),
      stop: Number(stop),
      target: parsedTarget,
    }),
    [balance, riskPercent, entry, stop, parsedTarget],
  );

  function loadExample() {
    setCurrency(EXAMPLE.currency);
    setBalance(EXAMPLE.balance);
    setRiskPercent(EXAMPLE.riskPercent);
    setEntry(EXAMPLE.entry);
    setStop(EXAMPLE.stop);
    setTarget(EXAMPLE.target);
    toast.info('Loaded BTCUSDT educational example');
  }

  function reset() {
    setCurrency('PHP');
    setBalance('100000');
    setRiskPercent('1');
    setEntry('');
    setStop('');
    setTarget('');
  }

  function copySummary() {
    if (!result.ok) return;
    const d = result.data;
    const lines = [
      `Direction: ${d.direction.toUpperCase()}`,
      `Account: ${formatMoney(Number(balance), currency)} · Risk: ${riskPercent}% (${formatMoney(d.riskAmount, currency)})`,
      `Entry: ${entry} · Stop: ${stop} (${d.stopDistancePct.toFixed(2)}%)`,
      `Position size: ${formatUnits(d.positionUnits)} units (${formatMoney(d.positionValue, currency)})`,
      d.rewardRiskRatio ? `Target: ${target} · Reward : Risk ${d.rewardRiskRatio.toFixed(2)} : 1` : null,
    ].filter(Boolean).join('\n');
    void navigator.clipboard?.writeText(lines).then(() => {
      setCopied(true);
      toast.success('Risk plan copied');
      window.setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <>
      <PageHeader
        eyebrow="Tools"
        title="Position-size & risk calculator"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={loadExample}>
              <Sparkles aria-hidden className="size-3.5" /> Example setup
            </Button>
            <Button size="sm" variant="ghost" onClick={reset}>
              <RotateCcw aria-hidden className="size-3.5" /> Reset
            </Button>
          </div>
        }
      >
        Calculate disciplined position sizing from your account balance, risk percentage, and invalidation level before placing any practice trade.
      </PageHeader>

      <div className="grid gap-6 pb-8 lg:grid-cols-[minmax(0,1fr)_390px]">
        <Card className="p-5 sm:p-6">
          <div className="space-y-5">
            <div>
              <span className="block text-sm font-medium text-ink">Account currency</span>
              <div role="group" aria-label="Account currency" className="mt-1.5 inline-flex rounded-lg border border-line bg-surface-2/50 p-0.5">
                {CURRENCIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={currency === c}
                    onClick={() => setCurrency(c)}
                    className={cn(
                      'min-h-8 cursor-pointer rounded-md px-3 font-mono text-xs font-medium transition-colors pointer-coarse:min-h-10',
                      currency === c ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink',
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label={`Account balance (${currency})`}
                inputMode="decimal"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                placeholder="100000"
              />
              <div>
                <TextField
                  label="Risk per trade (%)"
                  inputMode="decimal"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(e.target.value)}
                  placeholder="1"
                />
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quick risk presets">
                  {RISK_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={riskPercent === preset}
                      onClick={() => setRiskPercent(preset)}
                      className={cn(
                        'min-h-7 cursor-pointer rounded-full border px-2.5 font-mono text-xs tabular transition-colors pointer-coarse:min-h-9',
                        riskPercent === preset
                          ? 'border-accent/40 bg-accent-soft font-semibold text-accent-text'
                          : 'border-line bg-surface text-muted hover:border-muted/50 hover:text-ink',
                      )}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
              <TextField
                label="Entry price"
                inputMode="decimal"
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                placeholder="64250"
              />
              <TextField
                label="Stop-loss price"
                inputMode="decimal"
                value={stop}
                onChange={(e) => setStop(e.target.value)}
                placeholder="62900"
                hint="Direction is inferred automatically."
              />
              <TextField
                label="Target price (optional)"
                inputMode="decimal"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="66000"
              />
            </div>

            {result.ok && result.data.targetInvalid && (
              <Notice kind="info" title="Target price is on the wrong side">
                For a {result.data.direction} setup, the target should be {result.data.direction === 'long' ? 'above' : 'below'} entry ({entry}).
              </Notice>
            )}
          </div>
        </Card>

        <aside aria-label="Calculated position plan" className="lg:sticky lg:top-16 lg:self-start">
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="text-xs text-muted">Calculated sizing</p>
                <p className="mt-0.5 text-base font-semibold text-ink">Risk plan</p>
              </div>
              {result.ok ? (
                <div className="flex items-center gap-1.5">
                  <Direction direction={result.data.direction} />
                  <Badge tone="accent">1R = {riskPercent}%</Badge>
                </div>
              ) : (
                <Badge tone="neutral">Waiting for levels</Badge>
              )}
            </div>

            {!result.ok ? (
              <div className="p-5">
                <p className="text-sm text-muted">{result.error}</p>
              </div>
            ) : (
              <div className="p-5">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface-2/40 p-3.5">
                  <div className="min-w-0">
                    <p className="text-xs text-muted">Position size</p>
                    <p className="mt-1 truncate font-mono text-xl font-semibold tabular text-ink" data-testid="calc-units">
                      {formatUnits(result.data.positionUnits)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">units / shares / coins</p>
                  </div>
                  <div className="min-w-0 border-l border-line pl-3">
                    <p className="text-xs text-muted">Max risk (1R)</p>
                    <p className="mt-1 truncate font-mono text-xl font-semibold tabular text-short" data-testid="calc-risk">
                      {formatMoney(result.data.riskAmount, currency)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">if stop is hit</p>
                  </div>
                </div>

                <dl className="mt-4 divide-y divide-dashed divide-line border-y border-dashed border-line">
                  <MetricRow label="Position notional" value={formatMoney(result.data.positionValue, currency)} />
                  <MetricRow
                    label="Stop distance"
                    value={`${formatUnits(result.data.stopDistance)} (${result.data.stopDistancePct.toFixed(2)}%)`}
                    tone="short"
                  />
                  <MetricRow
                    label="Effective leverage"
                    value={`${result.data.notionalMultiple.toFixed(2)}×`}
                    tone={result.data.notionalMultiple > 1 ? 'warn' : undefined}
                  />
                  {result.data.rewardAmount !== null && (
                    <MetricRow label="Projected reward" value={formatMoney(result.data.rewardAmount, currency)} tone="long" />
                  )}
                  {result.data.rewardRiskRatio !== null && (
                    <MetricRow label="Reward : risk" value={`${result.data.rewardRiskRatio.toFixed(2)} : 1`} tone="long" />
                  )}
                  {result.data.breakevenWinRatePct !== null && (
                    <MetricRow label="Breakeven win rate" value={`${result.data.breakevenWinRatePct.toFixed(1)}%`} />
                  )}
                </dl>

                {result.data.rewardRiskRatio !== null && (
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span className="text-short">1R Risk</span>
                      <span className="text-long">{result.data.rewardRiskRatio.toFixed(2)}R Reward</span>
                    </div>
                    <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-surface-2">
                      <div className="bg-short" style={{ width: `${(1 / (1 + result.data.rewardRiskRatio)) * 100}%` }} />
                      <div className="bg-long" style={{ width: `${(result.data.rewardRiskRatio / (1 + result.data.rewardRiskRatio)) * 100}%` }} />
                    </div>
                  </div>
                )}

                {result.data.notionalMultiple > 1 && (
                  <p className="mt-3 flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-soft/50 px-3 py-2 text-xs text-warn">
                    <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    <span>Position notional exceeds your account balance ({result.data.notionalMultiple.toFixed(2)}×). For spot trading without margin, reduce risk % or widen your stop.</span>
                  </p>
                )}

                <Button type="button" variant="secondary" size="sm" className="mt-4 w-full" onClick={copySummary}>
                  {copied ? <Check aria-hidden className="size-3.5 text-long" /> : <Copy aria-hidden className="size-3.5" />}
                  {copied ? 'Copied plan' : 'Copy risk plan'}
                </Button>
              </div>
            )}
          </div>
        </aside>
      </div>

      <RiskNote className="max-w-2xl pb-6" />
    </>
  );
}
