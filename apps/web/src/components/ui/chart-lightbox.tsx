import { Moon, MoveHorizontal, RotateCcw, Sun, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { LoadingBlock, Notice } from '@/components/ui/misc';
import { cn } from '@/lib/cn';

const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

export interface ChartLightboxProps {
  title?: string;
  ariaLabel?: string;
  src: string | null;
  alt: string;
  /** Optional outcome / follow-up chart URL enabling the interactive Before/After split slider. */
  afterSrc?: string | null;
  afterAlt?: string;
  beforeLabel?: string;
  afterLabel?: string;
  loading?: boolean;
  error?: string | null;
  /** Extra header controls, such as a download button. */
  actions?: ReactNode;
  /** Content under the image, such as the mentor's note. */
  footer?: ReactNode;
  onClose: () => void;
}

/**
 * Interactive chart & image inspection lightbox with zoom, pointer-drag panning,
 * dark/light backdrop toggle, and an accessible Before/After comparison slider.
 */
export function ChartLightbox({
  title = 'Chart',
  ariaLabel = 'Trade chart',
  src,
  alt,
  afterSrc = null,
  afterAlt = 'Outcome chart for this journal entry',
  beforeLabel = 'Before · Setup',
  afterLabel = 'After · Outcome',
  loading = false,
  error = null,
  actions,
  footer,
  onClose,
}: ChartLightboxProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const canCompare = Boolean(src && afterSrc);
  const [mode, setMode] = useState<'compare' | 'before' | 'after'>(() => (canCompare ? 'compare' : src ? 'before' : 'after'));
  const [split, setSplit] = useState(50);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [lightBackdrop, setLightBackdrop] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const zoom = ZOOM_STEPS[zoomIndex]!;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (canCompare) setMode('compare');
    else if (src) setMode('before');
    else if (afterSrc) setMode('after');
  }, [canCompare, src, afterSrc]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (mode === 'compare') return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoomIndex((i) => {
          const next = Math.max(0, i - 1);
          if (next === 0) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        setZoomIndex(0);
        setPan({ x: 0, y: 0 });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  function resetView() {
    setZoomIndex(0);
    setPan({ x: 0, y: 0 });
  }

  function stepZoom(delta: number) {
    setZoomIndex((i) => {
      const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + delta));
      if (next === 0) setPan({ x: 0, y: 0 });
      return next;
    });
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (zoom <= 1 || mode === 'compare') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging || !dragOrigin.current) return;
    setPan({
      x: dragOrigin.current.panX + (e.clientX - dragOrigin.current.x),
      y: dragOrigin.current.panY + (e.clientY - dragOrigin.current.y),
    });
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
    dragOrigin.current = null;
  }

  const activeSrc = mode === 'after' ? afterSrc : src;
  const activeAlt = mode === 'after' ? afterAlt : alt;
  const hasMedia = Boolean(src || afterSrc);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}
      aria-label={ariaLabel}
      className="motion-pop m-auto w-[min(1040px,96vw)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl shadow-shade/50 backdrop:bg-black/70"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
        <p className="text-sm font-semibold">{canCompare ? 'Before / After chart comparison' : title}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {canCompare && (
            <div role="group" aria-label="Chart view mode" className="inline-flex rounded-lg border border-line bg-surface-2/60 p-0.5 text-xs">
              {([['compare', 'Compare'], ['before', 'Setup'], ['after', 'Outcome']] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={mode === key}
                  onClick={() => { setMode(key); resetView(); }}
                  className={cn(
                    'min-h-7 cursor-pointer rounded-md px-2.5 font-medium transition-colors',
                    mode === key ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {hasMedia && mode !== 'compare' && (
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface-2/60 p-0.5">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoomIndex === 0}
                onClick={() => stepZoom(-1)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomOut aria-hidden className="size-3.5" />
              </button>
              <span className="min-w-11 text-center font-mono text-[11px] tabular text-ink">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoomIndex === ZOOM_STEPS.length - 1}
                onClick={() => stepZoom(1)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomIn aria-hidden className="size-3.5" />
              </button>
              {(zoom > 1 || pan.x !== 0 || pan.y !== 0) && (
                <button
                  type="button"
                  aria-label="Reset zoom"
                  onClick={resetView}
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-ink"
                >
                  <RotateCcw aria-hidden className="size-3.5" />
                </button>
              )}
            </div>
          )}
          {hasMedia && (
            <button
              type="button"
              aria-pressed={lightBackdrop}
              aria-label={lightBackdrop ? 'Switch to dark chart backdrop' : 'Switch to light chart backdrop'}
              onClick={() => setLightBackdrop((v) => !v)}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 text-xs font-medium text-muted transition-colors hover:text-ink"
            >
              {lightBackdrop ? <Moon aria-hidden className="size-3.5" /> : <Sun aria-hidden className="size-3.5" />}
              <span className="hidden sm:inline">{lightBackdrop ? 'Dark canvas' : 'Light canvas'}</span>
            </button>
          )}
          {actions}
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-11"
            aria-label="Close chart"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-4">
        {error ? (
          <Notice kind="error">{error}</Notice>
        ) : loading || !hasMedia ? (
          <LoadingBlock label="Loading chart" />
        ) : mode === 'compare' && src && afterSrc ? (
          <div className={cn('relative aspect-[16/10] w-full select-none overflow-hidden rounded-lg border border-line', lightBackdrop ? 'bg-white' : 'bg-chart-bg')}>
            <img src={afterSrc} alt={afterAlt} decoding="async" draggable={false} className="size-full object-contain" />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <img src={src} alt={alt} decoding="async" draggable={false} className="size-full object-contain" />
            </div>
            <span className="pointer-events-none absolute left-3 top-3 rounded-md border border-line bg-surface/90 px-2 py-0.5 text-xs font-medium text-ink shadow-xs">
              {beforeLabel}
            </span>
            <span className="pointer-events-none absolute right-3 top-3 rounded-md border border-line bg-surface/90 px-2 py-0.5 text-xs font-medium text-ink shadow-xs">
              {afterLabel}
            </span>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent shadow-md" style={{ left: `${split}%` }}>
              <span className="absolute left-1/2 top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-accent bg-surface text-accent-text shadow-md">
                <MoveHorizontal className="size-4" />
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              aria-label="Before and after chart slider"
              onChange={(e) => setSplit(Number(e.target.value))}
              className="absolute inset-0 z-10 size-full cursor-ew-resize opacity-0"
            />
          </div>
        ) : activeSrc ? (
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className={cn(
              'relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-line',
              lightBackdrop ? 'bg-white' : 'bg-chart-bg',
              zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
            )}
            onDoubleClick={() => (zoom > 1 ? resetView() : stepZoom(1))}
          >
            <img
              src={activeSrc}
              alt={activeAlt}
              decoding="async"
              draggable={false}
              style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
              className={cn('size-full object-contain select-none', !dragging && 'transition-transform duration-150 ease-out')}
            />
          </div>
        ) : null}

        {hasMedia && !error && (
          <p className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              {mode === 'compare'
                ? 'Drag across the chart or use left/right arrow keys to compare the original setup against the outcome.'
                : zoom > 1
                  ? 'Drag to pan · Double-click or press 0 to reset.'
                  : 'Use + / − or double-click to zoom in for dense candlestick levels.'}
            </span>
          </p>
        )}
        {footer}
      </div>
    </dialog>
  );
}
