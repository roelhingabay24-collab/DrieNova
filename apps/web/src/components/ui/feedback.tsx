import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

// ------------------------------------------------------------------ Toasts (Sonner / Emil Kowalski rhythm)

export type ToastKind = 'success' | 'error' | 'warn' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

export interface ToastApi {
  show: (kind: ToastKind, title: string, description?: string) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  warn: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const noopToast: ToastApi = {
  show: () => {},
  success: () => {},
  error: () => {},
  warn: () => {},
  info: () => {},
};

const ToastContext = createContext<ToastApi>(noopToast);

const TOAST_MS = 4000;
const MAX_TOASTS = 3;

const toastIcon = {
  success: CheckCircle2,
  error: XCircle,
  warn: AlertTriangle,
  info: Info,
};

const toastTone: Record<ToastKind, string> = {
  success: 'border-long/35 bg-surface text-ink',
  error: 'border-short/40 bg-surface text-ink',
  warn: 'border-warn/40 bg-surface text-ink',
  info: 'border-line bg-surface text-ink',
};

const toastIconTone: Record<ToastKind, string> = {
  success: 'text-long',
  error: 'text-short',
  warn: 'text-warn',
  info: 'text-accent-text',
};

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(item.id), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [item.id, onDismiss, paused]);

  const Icon = toastIcon[item.kind];
  return (
    <div
      role={item.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        'motion-toast pointer-events-auto flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 shadow-xl shadow-black/25 sm:w-[360px]',
        toastTone[item.kind],
      )}
    >
      <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', toastIconTone[item.kind])} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium leading-snug text-ink">{item.title}</p>
        {item.description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.description}</p>}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss notification"
        className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-9"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const show = useCallback((kind: ToastKind, title: string, description?: string) => {
    const id = ++seq.current;
    setItems((prev) => [...prev.slice(-(MAX_TOASTS - 1)), { id, kind, title, description }]);
  }, []);

  const api = useMemo<ToastApi>(() => ({
    show,
    success: (title, description) => show('success', title, description),
    error: (title, description) => show('error', title, description),
    warn: (title, description) => show('warn', title, description),
    info: (title, description) => show('info', title, description),
  }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="pointer-events-none fixed inset-x-3 top-3 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:top-auto sm:items-end"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// ------------------------------------------------------------------ Confirm Dialog (native top-layer <dialog>)

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warn' | 'primary';
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const fallbackConfirm: ConfirmFn = async () => true;
const ConfirmContext = createContext<ConfirmFn>(fallbackConfirm);

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (accepted: boolean) => void;
}

function ConfirmModal({ options, onResolve }: { options: ConfirmOptions; onResolve: (accepted: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const tone = options.tone ?? 'danger';

  useEffect(() => {
    const node = ref.current;
    if (node && !node.open) node.showModal();
  }, []);

  const finish = (accepted: boolean) => {
    ref.current?.close();
    onResolve(accepted);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(e) => { e.preventDefault(); finish(false); }}
      onClick={(e) => { if (e.target === e.currentTarget) finish(false); }}
      className="motion-pop m-auto w-[min(440px,92vw)] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl shadow-black/45 backdrop:bg-black/55"
    >
      <div className="flex items-start gap-3.5 p-5 sm:p-6">
        <span
          aria-hidden
          className={cn(
            'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border',
            tone === 'danger'
              ? 'border-short/30 bg-short-soft text-short'
              : tone === 'warn'
                ? 'border-warn/35 bg-warn-soft text-warn'
                : 'border-accent/30 bg-accent-soft text-accent-text',
          )}
        >
          {tone === 'primary' ? <Info className="size-5" /> : <AlertTriangle className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-base font-semibold leading-snug text-ink">{options.title}</h2>
          <p id={descId} className="mt-1.5 text-sm leading-relaxed text-muted">{options.description}</p>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-2/30 px-5 py-3 sm:px-6">
        <Button type="button" variant="ghost" size="sm" onClick={() => finish(false)}>
          {options.cancelLabel ?? 'Cancel'}
        </Button>
        <Button
          type="button"
          variant={tone === 'danger' ? 'danger' : 'primary'}
          size="sm"
          autoFocus
          onClick={() => finish(true)}
        >
          {options.confirmLabel ?? 'Confirm'}
        </Button>
      </div>
    </dialog>
  );
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => new Promise<boolean>((resolve) => {
    setPending({ options, resolve });
  }), []);

  const handleResolve = useCallback((accepted: boolean) => {
    setPending((current) => {
      current?.resolve(accepted);
      return null;
    });
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && <ConfirmModal options={pending.options} onResolve={handleResolve} />}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
