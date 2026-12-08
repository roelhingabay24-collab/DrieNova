import { CornerDownLeft, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';

export type Command = { id: string; label: string; group: string; icon?: ComponentType<{ className?: string }>; to?: string; run?: () => void; keywords?: string };

/**
 * ⌘K / Ctrl+K command palette. Native <dialog> (focus containment, Escape, top layer) plus the ARIA
 * combobox pattern: focus stays in the input, ↑/↓ move the active option, Enter runs it.
 */
export function CommandPalette({ open, onClose, commands }: { open: boolean; onClose: () => void; commands: Command[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { setQuery(''); setActive(0); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? commands.filter((c) => `${c.label} ${c.group} ${c.keywords ?? ''}`.toLowerCase().includes(q)) : commands;
  }, [commands, query]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    if (c.to) navigate(c.to);
    c.run?.();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); run(results[active]); }
  };

  let lastGroup = '';
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Command menu"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="motion-pop m-auto mt-[12vh] w-[min(620px,92vw)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl shadow-black/40 backdrop:bg-black/50">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search aria-hidden className="size-4 shrink-0 text-muted" />
        <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKey}
          role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={results[active] ? `${listId}-${results[active]!.id}` : undefined}
          aria-label="Type a command or search" placeholder="Type a command or search…" spellCheck={false} enterKeyHint="go"
          className="min-h-13 w-full bg-transparent py-3.5 text-base outline-none sm:text-[15px]" />
      </div>
      <ul id={listId} role="listbox" aria-label="Commands" className="max-h-[min(400px,55vh)] overflow-y-auto p-1.5">
        {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No results for “{query}”.</li>}
        {results.map((c, i) => {
          const header = c.group !== lastGroup ? c.group : null;
          lastGroup = c.group;
          const Icon = c.icon;
          return (
            <li key={c.id} role="presentation">
              {header && <p className="px-3 pb-1 pt-2.5 text-xs font-medium text-muted" aria-hidden>{header}</p>}
              <div id={`${listId}-${c.id}`} role="option" aria-selected={i === active}
                onMouseMove={() => setActive(i)} onClick={() => run(c)}
                className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 text-sm ${i === active ? 'bg-surface-2 text-ink' : 'text-muted'}`}>
                {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
                <span className="flex-1 truncate">{c.label}</span>
                {i === active && <CornerDownLeft aria-hidden className="size-3.5 text-muted" />}
              </div>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}

/** Opens on ⌘K / Ctrl+K anywhere, except while typing in an editable field (unless the palette is open). */
export function useCommandShortcut(setOpen: (v: boolean | ((o: boolean) => boolean)) => void) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const target = e.target as HTMLElement | null;
        const inField = Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));
        const inDialog = Boolean(target?.closest('dialog[aria-label="Command menu"]'));
        if (inField && !inDialog) return;
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);
}
