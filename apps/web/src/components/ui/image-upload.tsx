import { Film, ImageIcon, ImagePlus, Loader2, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { cn } from '@/lib/cn';

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ImageUploadCardProps {
  label: string;
  hint?: string;
  error?: string | null;
  accept: string;
  previewSrc: string | null;
  file: File | null;
  disabled?: boolean;
  onFile: (file: File | null) => void;
  onRemove: () => void;
  icon?: ComponentType<{ className?: string }>;
  emptyActionLabel?: string;
  previewAlt?: string;
  className?: string;
}

/**
 * Tactile image upload card with drag-and-drop, inline thumbnail preview, and explicit
 * Upload / Replace / Remove action buttons. Uses semantic theme tokens for light/dark parity.
 */
export function ImageUploadCard({
  label,
  hint,
  error,
  accept,
  previewSrc,
  file,
  disabled = false,
  onFile,
  onRemove,
  icon: Icon = ImagePlus,
  emptyActionLabel = 'Upload image',
  previewAlt,
  className,
}: ImageUploadCardProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const hasImage = Boolean(previewSrc || file);
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errId : '', hint ? hintId : ''].filter(Boolean).join(' ') || undefined;

  function pick(next: File | null) {
    if (disabled || !next) return;
    onFile(next);
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-medium text-ink">{label}</span>
      <div
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
        className={cn(
          'relative flex flex-col justify-between rounded-xl border transition-colors',
          'has-[:focus-visible]:border-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/35',
          disabled && 'pointer-events-none opacity-60',
          error
            ? 'border-short bg-short-soft/20'
            : dragging
              ? 'border-accent bg-accent-soft/40'
              : hasImage
                ? 'border-line bg-surface-2/35'
                : 'border-dashed border-line bg-surface-2/30 hover:border-muted/60 hover:bg-surface-2/50',
        )}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={disabled}
          aria-label={hasImage ? `Replace ${label.toLowerCase()}` : label}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />

        {hasImage ? (
          <div className="flex flex-col gap-3 p-3">
            <div className="flex items-center gap-3">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-white p-1">
                {previewSrc ? (
                  <img src={previewSrc} alt={previewAlt ?? `${label} preview`} className="size-full object-contain" />
                ) : (
                  <Icon aria-hidden className="size-5 text-muted" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-ink">{file ? file.name : `Current ${label.toLowerCase()}`}</p>
                <p className="mt-0.5 text-xs text-muted">{file ? formatBytes(file.size) : 'Saved image'}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 border-t border-line/80 pt-2.5">
              <label
                htmlFor={id}
                className="inline-flex min-h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:border-muted/50 hover:bg-surface-2 pointer-coarse:min-h-10"
              >
                <RefreshCw aria-hidden className="size-3.5 text-muted" />
                Replace
              </label>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove ${label.toLowerCase()}`}
                onClick={() => {
                  onFile(null);
                  onRemove();
                }}
                className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-md border border-short/35 bg-short-soft/60 px-2.5 text-xs font-medium text-short transition-colors hover:border-short hover:bg-short-soft pointer-coarse:min-h-10"
              >
                <Trash2 aria-hidden className="size-3.5" />
                Remove
              </button>
            </div>
          </div>
        ) : (
          <label htmlFor={id} className="flex cursor-pointer flex-col items-center justify-center gap-2 p-4 text-center">
            <span aria-hidden className="flex size-9 items-center justify-center rounded-lg border border-line bg-surface text-accent-text shadow-xs">
              <Icon className="size-4" />
            </span>
            <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-ink shadow-xs transition-colors hover:border-accent/60 hover:text-accent-text">
              <Upload aria-hidden className="size-3.5" />
              {emptyActionLabel}
            </span>
            <span className="text-[11px] text-muted">or drag &amp; drop here</span>
          </label>
        )}
      </div>
      {error && <p id={errId} role="alert" className="text-xs text-short">{error}</p>}
      {hint && <p id={hintId} className="text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

export interface FileUploadCardProps {
  label: string;
  hint?: string;
  error?: string | null;
  accept: string;
  file: File | null;
  hasExisting?: boolean;
  existingLabel?: string;
  meta?: string | null;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  onFile: (file: File | null) => void;
  onRemove?: () => void;
  icon?: ComponentType<{ className?: string }>;
  emptyActionLabel?: string;
  className?: string;
}

/**
 * Tactile file upload card for non-image media (e.g. MP4/WebM video) with drag-and-drop,
 * file size & metadata badge, busy indicator, and explicit Upload / Replace / Remove pills.
 */
export function FileUploadCard({
  label,
  hint,
  error,
  accept,
  file,
  hasExisting = false,
  existingLabel,
  meta,
  busy = false,
  busyLabel = 'Reading file…',
  disabled = false,
  onFile,
  onRemove,
  icon: Icon = Film,
  emptyActionLabel = 'Upload file',
  className,
}: FileUploadCardProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const hasFile = Boolean(file || hasExisting);
  const locked = disabled || busy;
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errId : '', hint ? hintId : ''].filter(Boolean).join(' ') || undefined;

  function pick(next: File | null) {
    if (locked || !next) return;
    onFile(next);
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-medium text-ink">{label}</span>
      <div
        onDragOver={(e) => {
          if (locked) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
        className={cn(
          'relative flex flex-col justify-between rounded-xl border transition-colors',
          'has-[:focus-visible]:border-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/35',
          locked && 'pointer-events-none opacity-70',
          error
            ? 'border-short bg-short-soft/20'
            : dragging
              ? 'border-accent bg-accent-soft/40'
              : hasFile
                ? 'border-line bg-surface-2/35'
                : 'border-dashed border-line bg-surface-2/30 hover:border-muted/60 hover:bg-surface-2/50',
        )}
      >
        <input
          id={id}
          type="file"
          accept={accept}
          disabled={locked}
          aria-label={hasFile ? `${label} (replace)` : label}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />

        {hasFile ? (
          <div className="flex flex-col gap-3 p-3">
            <div className="flex items-center gap-3">
              <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-lg border border-line bg-accent-soft/50 text-accent-text">
                {busy ? <Loader2 className="size-5 animate-spin motion-reduce:[animation-duration:2.5s]" /> : <Icon className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-ink">
                  {file ? file.name : (existingLabel ?? `Current ${label.toLowerCase()}`)}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <span>{file ? formatBytes(file.size) : 'Attached file'}</span>
                  {busy ? (
                    <span className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink">
                      {busyLabel}
                    </span>
                  ) : meta ? (
                    <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] tabular text-ink">{meta}</span>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 border-t border-line/80 pt-2.5">
              <label
                htmlFor={id}
                className="inline-flex min-h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:border-muted/50 hover:bg-surface-2 pointer-coarse:min-h-10"
              >
                <RefreshCw aria-hidden className="size-3.5 text-muted" />
                Replace
              </label>
              {file && onRemove && (
                <button
                  type="button"
                  disabled={locked}
                  aria-label={`Remove ${label.toLowerCase()}`}
                  onClick={() => {
                    onFile(null);
                    onRemove();
                  }}
                  className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-md border border-short/35 bg-short-soft/60 px-2.5 text-xs font-medium text-short transition-colors hover:border-short hover:bg-short-soft pointer-coarse:min-h-10"
                >
                  <Trash2 aria-hidden className="size-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        ) : (
          <label htmlFor={id} className="flex cursor-pointer flex-col items-center justify-center gap-2 p-4 text-center">
            <span aria-hidden className="flex size-9 items-center justify-center rounded-lg border border-line bg-surface text-accent-text shadow-xs">
              {busy ? <Loader2 className="size-4 animate-spin motion-reduce:[animation-duration:2.5s]" /> : <Icon className="size-4" />}
            </span>
            <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-ink shadow-xs transition-colors hover:border-accent/60 hover:text-accent-text">
              <Upload aria-hidden className="size-3.5" />
              {busy ? busyLabel : emptyActionLabel}
            </span>
            <span className="text-[11px] text-muted">or drag &amp; drop here</span>
          </label>
        )}
      </div>
      {error && <p id={errId} role="alert" className="text-xs text-short">{error}</p>}
      {hint && <p id={hintId} className="text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

export interface ExistingMediaItem {
  id: string;
  type: 'image' | 'video';
  name: string;
  src?: string | null;
}

export interface MediaUploadGridProps {
  label: string;
  hint?: string;
  error?: string | null;
  accept: string;
  maxItems: number;
  existing: ExistingMediaItem[];
  files: File[];
  disabled?: boolean;
  onAddFiles: (incoming: File[]) => void;
  onRemoveExisting: (id: string) => void;
  onRemoveFile: (index: number) => void;
  className?: string;
}

/**
 * Multi-file image/video dropzone with live thumbnail preview grid and per-item remove actions.
 */
export function MediaUploadGrid({
  label,
  hint,
  error,
  accept,
  maxItems,
  existing,
  files,
  disabled = false,
  onAddFiles,
  onRemoveExisting,
  onRemoveFile,
  className,
}: MediaUploadGridProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const [previews, setPreviews] = useState<(string | null)[]>([]);
  const total = existing.length + files.length;
  const full = total >= maxItems;
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errId : '', hint ? hintId : ''].filter(Boolean).join(' ') || undefined;

  useEffect(() => {
    const urls = files.map((file) => (file.type.startsWith('image/') ? URL.createObjectURL(file) : null));
    setPreviews(urls);
    return () => {
      for (const u of urls) {
        if (u) URL.revokeObjectURL(u);
      }
    };
  }, [files]);

  function add(list: FileList | null) {
    if (disabled || !list?.length) return;
    onAddFiles(Array.from(list));
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-ink">{label}</span>
        <span className={cn('font-mono text-xs tabular', total > 0 ? 'text-accent-text' : 'text-muted')}>
          {total} / {maxItems}
        </span>
      </div>

      <div
        onDragOver={(e) => {
          if (disabled || full) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!full) add(e.dataTransfer.files);
        }}
        className={cn(
          'rounded-xl border transition-colors',
          'has-[:focus-visible]:border-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/35',
          disabled && 'pointer-events-none opacity-60',
          error
            ? 'border-short bg-short-soft/20'
            : dragging
              ? 'border-accent bg-accent-soft/40'
              : 'border-dashed border-line bg-surface-2/30 hover:border-muted/60 hover:bg-surface-2/50',
        )}
      >
        <input
          id={id}
          type="file"
          accept={accept}
          multiple
          disabled={disabled || full}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="sr-only"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
        <label
          htmlFor={id}
          className={cn(
            'flex items-center justify-center gap-2.5 px-4 text-center',
            total > 0 ? 'py-3' : 'flex-col py-4',
            full ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          )}
        >
          {total === 0 && (
            <span aria-hidden className="flex size-9 items-center justify-center rounded-lg border border-line bg-surface text-accent-text shadow-xs">
              <ImagePlus className="size-4" />
            </span>
          )}
          <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-ink shadow-xs transition-colors hover:border-accent/60 hover:text-accent-text">
            <Upload aria-hidden className="size-3.5" />
            {full ? `Limit reached (${maxItems}/${maxItems})` : total > 0 ? 'Add more media' : 'Add images or videos'}
          </span>
          {!full && <span className="text-[11px] text-muted">or drag &amp; drop here</span>}
        </label>
      </div>

      {total > 0 && (
        <ul aria-label="Attached media" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {existing.map((item) => (
            <li key={item.id} className="group relative overflow-hidden rounded-lg border border-line bg-surface-2/40">
              <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-surface-2">
                {item.src ? (
                  <img src={item.src} alt={item.name} className="size-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-1 text-muted">
                    {item.type === 'video' ? <Film aria-hidden className="size-5" /> : <ImageIcon aria-hidden className="size-5" />}
                    <span className="text-[11px] font-medium">{item.type === 'video' ? 'Video' : 'Image'}</span>
                  </span>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Remove ${item.name}`}
                  onClick={() => onRemoveExisting(item.id)}
                  className="absolute right-1.5 top-1.5 inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-line bg-surface/95 text-ink shadow-xs transition-colors hover:border-short hover:text-short"
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              </div>
              <div className="px-2 py-1.5">
                <p className="truncate text-xs font-medium text-ink">{item.name}</p>
                <p className="text-[11px] text-muted">Saved {item.type}</p>
              </div>
            </li>
          ))}
          {files.map((file, i) => {
            const isVideo = file.type.startsWith('video/');
            const preview = previews[i] ?? null;
            return (
              <li key={`${file.name}-${file.size}-${i}`} className="group relative overflow-hidden rounded-lg border border-line bg-surface-2/40">
                <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-surface-2">
                  {preview ? (
                    <img src={preview} alt={file.name} className="size-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 text-accent-text">
                      <Film aria-hidden className="size-5" />
                      <span className="text-[11px] font-medium">{isVideo ? 'Video' : 'Image'}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove ${file.name}`}
                    onClick={() => onRemoveFile(i)}
                    className="absolute right-1.5 top-1.5 inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-line bg-surface/95 text-ink shadow-xs transition-colors hover:border-short hover:text-short"
                  >
                    <X aria-hidden className="size-3.5" />
                  </button>
                </div>
                <div className="px-2 py-1.5">
                  <p className="truncate text-xs font-medium text-ink">{file.name}</p>
                  <p className="text-[11px] text-muted">{formatBytes(file.size)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {error && <p id={errId} role="alert" className="text-xs text-short">{error}</p>}
      {hint && <p id={hintId} className="text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}
