import { ImagePlus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState, type ComponentType } from 'react';
import { cn } from '@/lib/cn';

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ImageUploadCardProps {
  label: string;
  hint?: string;
  accept: string;
  previewSrc: string | null;
  file: File | null;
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
  accept,
  previewSrc,
  file,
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

  function pick(next: File | null) {
    if (next) onFile(next);
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-medium text-ink">{label}</span>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
        className={cn(
          'relative flex flex-col justify-between rounded-xl border transition-colors',
          'has-[:focus-visible]:border-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/35',
          dragging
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
          aria-label={hasImage ? `Replace ${label.toLowerCase()}` : label}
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
      {hint && <p className="text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}
