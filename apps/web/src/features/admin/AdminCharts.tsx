import {
  CHART_SETUPS, CHART_SYMBOL_RE, CHART_TIMEFRAMES, formatDate, normalizeChartSymbol,
  type ChartSetup, type ChartTimeframe, type LibraryChart,
} from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageIcon, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { SelectField, TextArea, TextField } from '@/components/ui/field';
import { ImageUploadCard } from '@/components/ui/image-upload';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { CHART_COLUMNS } from '@/features/charts/queries';
import { chartSourceError, prepareChartImage, type PreparedChart } from '@/features/charts/prepareChartImage';
import { openSignedMedia } from '@/features/trades/queries';
import { failedUploadMessage } from './uploadCleanup';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages, Section, Table } from './shared';

const BUCKET = 'chart-library';
const LIST_COLUMNS = 'id, title, symbol, timeframe, setup, published_at, created_at';
type ChartSummary = Pick<LibraryChart, 'id' | 'title' | 'symbol' | 'timeframe' | 'setup' | 'published_at' | 'created_at'>;

type Form = {
  id: string | null; title: string; symbol: string; timeframe: ChartTimeframe; setup: ChartSetup; note: string;
  lesson_id: string; trade_id: string; publish: 'now' | 'draft'; image_path: string | null; published_at: string | null;
};
const empty: Form = { id: null, title: '', symbol: '', timeframe: '1H', setup: 'support_resistance', note: '', lesson_id: '', trade_id: '', publish: 'now', image_path: null, published_at: null };

const setupLabel = (s: ChartSetup) => CHART_SETUPS.find((x) => x.value === s)?.label ?? s;

/** Checks the form before upload; the database enforces the same rules. */
export function validateChartForm(f: Pick<Form, 'title' | 'symbol' | 'image_path'>, hasNewImage: boolean): Record<string, string | null> {
  const symbol = normalizeChartSymbol(f.symbol);
  return {
    title: f.title.trim().length < 3 || f.title.trim().length > 120 ? 'Enter a title (3 to 120 characters).' : null,
    symbol: !CHART_SYMBOL_RE.test(symbol) ? 'Use letters, numbers and . / : _ - only, e.g. EUR/USD or BTCUSDT.' : null,
    image: !f.image_path && !hasNewImage ? 'Add the chart image.' : null,
  };
}

export function AdminChartsPage() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const [f, setF] = useState<Form>(empty);
  const [editorOpen, setEditorOpen] = useState(false);
  const [prepared, setPrepared] = useState<PreparedChart | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [existingPreview, setExistingPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const [setupFilter, setSetupFilter] = useState<ChartSetup | ''>('');

  useEffect(() => {
    if (!prepared) { setPreview(null); return; }
    const url = URL.createObjectURL(prepared.blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [prepared]);

  const charts = useQuery({
    queryKey: ['admin-charts', setupFilter, page, size],
    queryFn: async () => {
      let query = db().from('chart_library').select(LIST_COLUMNS, { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(page * size, (page + 1) * size);
      if (setupFilter) query = query.eq('setup', setupFilter);
      return readPage<ChartSummary>(await query);
    },
  });
  const lessons = useQuery({
    queryKey: ['admin-chart-lesson-options'],
    enabled: editorOpen,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db().from('lessons').select('id, title, chapters(courses(title))').order('title').limit(500);
      if (error) throw error;
      return data as unknown as { id: string; title: string; chapters: { courses: { title: string } | null } | null }[];
    },
  });
  const trades = useQuery({
    queryKey: ['admin-chart-trade-options'],
    enabled: editorOpen,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db().from('trade_posts').select('id, instrument, timeframe, published_at').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data as { id: string; instrument: string; timeframe: string; published_at: string | null }[];
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-charts'] });
    void qc.invalidateQueries({ queryKey: ['chart-library'] });
    void qc.invalidateQueries({ queryKey: ['chart-library-symbols'] });
  };
  const closeEditor = () => {
    setEditorOpen(false); setF(empty); setPrepared(null); setExistingPreview(null); setErrors({}); setFormError(null);
  };

  async function pickImage(file: File | null) {
    setPrepared(null);
    setErrors((e) => ({ ...e, image: null }));
    if (!file) return;
    const problem = chartSourceError(file);
    if (problem) return setErrors((e) => ({ ...e, image: problem }));
    setPreparing(true);
    try {
      setPrepared(await prepareChartImage(file));
    } catch (e) {
      setErrors((prev) => ({ ...prev, image: e instanceof Error ? e.message : 'The image could not be prepared.' }));
    } finally {
      setPreparing(false);
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      let image_path = f.image_path;
      const uploads: { bucket: string; path: string }[] = [];
      if (prepared) {
        const path = `library/${crypto.randomUUID()}.${prepared.extension}`;
        const { error } = await db().storage.from(BUCKET).upload(path, prepared.blob, { contentType: prepared.blob.type, upsert: false });
        if (error) throw new Error(`Image upload failed: ${error.message}`);
        image_path = path;
        uploads.push({ bucket: BUCKET, path });
      }
      const row = {
        title: f.title.trim(), symbol: normalizeChartSymbol(f.symbol), timeframe: f.timeframe, setup: f.setup, note: f.note.trim(),
        image_path, lesson_id: f.lesson_id || null, trade_id: f.trade_id || null,
        published_at: f.publish === 'draft' ? null : f.published_at ?? new Date().toISOString(),
      };
      const write = f.id ? db().from('chart_library').update(row).eq('id', f.id) : db().from('chart_library').insert({ ...row, created_by: userId });
      const { error } = await write.select('id').single();
      if (error) throw new Error(await failedUploadMessage(error.message, uploads, error.code));
      // The old file is no longer referenced once a replacement is saved.
      if (f.id && prepared && f.image_path) await db().storage.from(BUCKET).remove([f.image_path]);
    },
    onSuccess: () => {
      setMsg({ kind: 'success', text: f.id ? 'Chart updated.' : f.publish === 'draft' ? 'Draft saved. Members cannot see it yet.' : 'Chart published to the library.' });
      if (!f.id) { setPage(0); setSetupFilter(''); }
      closeEditor(); refresh();
    },
    onError: (e) => setFormError(friendlyError(e)),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await db().from('chart_library').delete().eq('id', f.id!).select('id').single();
      if (error) throw new Error(error.message);
      if (f.image_path) await db().storage.from(BUCKET).remove([f.image_path]);
    },
    onSuccess: () => {
      if (page > 0 && charts.data?.length === 1) setPage(page - 1);
      toast.success('Chart deleted');
      closeEditor(); refresh();
    },
    onError: (e) => setFormError(friendlyError(e)),
  });

  const edit = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await db().from('chart_library').select(CHART_COLUMNS).eq('id', id).single();
      if (error) throw new Error(error.message);
      return data as unknown as LibraryChart;
    },
    onSuccess: (c) => {
      setF({
        id: c.id, title: c.title, symbol: c.symbol, timeframe: c.timeframe, setup: c.setup, note: c.note,
        lesson_id: c.lesson_id ?? '', trade_id: c.trade_id ?? '', publish: c.published_at ? 'now' : 'draft',
        image_path: c.image_path, published_at: c.published_at,
      });
      setMsg(null); setEditorOpen(true);
      openSignedMedia('library_chart', c.id).then((r) => setExistingPreview(r.url), () => setExistingPreview(null));
    },
    onError: (e) => setMsg({ kind: 'error', text: friendlyError(e) }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (preparing || save.isPending) return;
    setFormError(null);
    const next = validateChartForm(f, Boolean(prepared));
    setErrors((prev) => ({ ...next, image: next.image ?? (prepared ? null : prev.image ?? null) }));
    if (!Object.values(next).some(Boolean)) save.mutate();
  }

  const busy = save.isPending || remove.isPending || preparing;
  // Shown in the upload card as the new file (name and size of the watermarked result).
  const preparedFile = useMemo(() => (prepared ? new File([prepared.blob], `chart-watermarked.${prepared.extension}`, { type: prepared.blob.type }) : null), [prepared]);
  /** Updates a field and clears its error, so fixed fields stop showing old messages. */
  const change = <K extends keyof Form>(key: K, value: Form[K], errorKey: string = key) => {
    setF((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[errorKey] ? { ...prev, [errorKey]: null } : prev));
  };

  return (
    <>
      <PageHeader title="Chart library" actions={<Button size="sm" disabled={edit.isPending} onClick={() => { setMsg(null); setEditorOpen(true); }}><Plus aria-hidden className="size-4" />Add chart</Button>}>
        Annotated charts members can study and download. Images are resized and watermarked “DrieNova · Education only” before upload.
      </PageHeader>
      {msg && <Notice kind={msg.kind} className="mb-4">{msg.text}</Notice>}
      <Section title="Charts" actions={<SelectField label="Filter by setup" value={setupFilter} onChange={(e) => { setSetupFilter(e.target.value as ChartSetup | ''); setPage(0); }}>
        <option value="">All setups</option>
        {CHART_SETUPS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </SelectField>}>
        {charts.isPending ? <LoadingBlock /> : charts.isError ? <ErrorNotice error={charts.error} onRetry={() => charts.refetch()} /> :
         charts.data.length === 0 ? <EmptyState icon={<ImageIcon />} title={setupFilter || page ? 'No charts on this page' : 'No charts yet'}>{!setupFilter && !page && 'Add an annotated chart for members to study.'}</EmptyState> : (
          <Table caption="Library charts" head={['Chart', 'Status', '']}>
            {charts.data.slice(0, size).map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2.5">
                  <span className="block font-semibold wrap-anywhere">{c.title}</span>
                  <span className="mt-1 block text-xs text-muted">{[c.symbol, c.timeframe, setupLabel(c.setup), formatDate(c.created_at)].join(' · ')}</span>
                </td>
                <td className="px-1 py-2.5 sm:px-3"><Badge tone={c.published_at ? 'long' : 'neutral'}>{c.published_at ? 'Published' : 'Draft'}</Badge></td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                  <Button size="sm" variant="secondary" aria-label={`Edit ${c.title}`} disabled={edit.isPending} loading={edit.isPending && edit.variables === c.id} onClick={() => edit.mutate(c.id)}>Edit</Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
        {charts.data && <ListPages page={page} hasNext={charts.data.length > size} total={charts.data.total} size={size} noun="charts" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
      </Section>

      {editorOpen && <EditorDialog title={f.id ? 'Edit chart' : 'Add a chart'} onDismiss={closeEditor} busy={busy}
        dirty={Boolean(prepared || (!f.id && JSON.stringify(f) !== JSON.stringify(empty)))}>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <ImageUploadCard label="Chart image" emptyActionLabel={preparing ? 'Preparing…' : 'Upload chart'} accept="image/png,image/jpeg,image/webp"
            previewSrc={preview ?? existingPreview} previewAlt="Chart preview with watermark" file={preparedFile} disabled={busy} error={errors.image}
            onFile={(file) => void pickImage(file)} onRemove={() => { setPrepared(null); }}
            hint={prepared ? `Ready: ${prepared.width}×${prepared.height}, ${(prepared.blob.size / 1024).toFixed(0)} KB, watermarked.` : 'PNG, JPEG or WebP. Resized to 2000 px and watermarked automatically.'} />
          <TextField label="Title" value={f.title} maxLength={120} required error={errors.title} onChange={(e) => change('title', e.target.value)}
            placeholder="e.g. Liquidity sweep and reclaim" />
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label="Symbol" value={f.symbol} maxLength={20} required error={errors.symbol} onChange={(e) => change('symbol', e.target.value)}
              onBlur={() => setF((prev) => ({ ...prev, symbol: normalizeChartSymbol(prev.symbol) }))} placeholder="EUR/USD" autoCapitalize="characters" spellCheck={false} />
            <SelectField label="Timeframe" value={f.timeframe} onChange={(e) => setF({ ...f, timeframe: e.target.value as ChartTimeframe })}>
              {CHART_TIMEFRAMES.map((t) => <option key={t} value={t}>{t}</option>)}
            </SelectField>
            <SelectField label="Setup" value={f.setup} onChange={(e) => setF({ ...f, setup: e.target.value as ChartSetup })}>
              {CHART_SETUPS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </SelectField>
          </div>
          <TextArea label="What to notice" value={f.note} maxLength={1000} rows={3} onChange={(e) => setF({ ...f, note: e.target.value })}
            hint="Optional. Explain the levels and the reasoning. Keep it educational, with no profit claims." />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="Related lesson" value={f.lesson_id} disabled={lessons.isPending} onChange={(e) => setF({ ...f, lesson_id: e.target.value })}
              error={lessons.isError ? 'Lessons could not be loaded.' : null}>
              <option value="">None</option>
              {lessons.data?.map((l) => <option key={l.id} value={l.id}>{l.chapters?.courses?.title ? `${l.chapters.courses.title} · ` : ''}{l.title}</option>)}
            </SelectField>
            <SelectField label="Related journal entry" value={f.trade_id} disabled={trades.isPending} onChange={(e) => setF({ ...f, trade_id: e.target.value })}
              error={trades.isError ? 'Journal entries could not be loaded.' : null}>
              <option value="">None</option>
              {trades.data?.map((t) => <option key={t.id} value={t.id}>{t.instrument} · {t.timeframe}{t.published_at ? ` · ${formatDate(t.published_at)}` : ''}</option>)}
            </SelectField>
          </div>
          <SelectField label="Publish" value={f.publish} onChange={(e) => setF({ ...f, publish: e.target.value as Form['publish'] })}>
            <option value="now">{f.id && f.published_at ? 'Published' : 'Now'}</option>
            <option value="draft">Draft (hidden)</option>
          </SelectField>
          {formError && <Notice kind="error">{formError}</Notice>}
          <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-line bg-surface py-3">
            <Button type="submit" loading={save.isPending} disabled={busy}>{f.id ? 'Save changes' : f.publish === 'draft' ? 'Save draft' : 'Publish chart'}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={closeEditor}>Cancel</Button>
            {f.id && <Button type="button" variant="danger" className="ml-auto" disabled={busy} loading={remove.isPending} onClick={async () => {
              if (await confirm({ title: `Delete “${f.title}”?`, description: 'Members will no longer see this chart. The image file is removed.', confirmLabel: 'Delete chart', tone: 'danger' })) remove.mutate();
            }}>Delete chart</Button>}
          </div>
        </form>
      </EditorDialog>}
    </>
  );
}
