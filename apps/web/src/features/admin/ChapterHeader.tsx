import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';

const iconButton = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-35 sm:size-9 pointer-coarse:size-11';

/** Up and down for one row. They stay focusable at the ends, so keyboard focus is not lost after a move. */
export function MoveButtons({ name, up, down }: { name: string; up: (() => void) | null; down: (() => void) | null }) {
  return (
    <span className="flex shrink-0">
      <button type="button" aria-label={`Move ${name} up`} aria-disabled={!up} className={iconButton} onClick={() => up?.()}><ChevronUp aria-hidden className="size-4" /></button>
      <button type="button" aria-label={`Move ${name} down`} aria-disabled={!down} className={iconButton} onClick={() => down?.()}><ChevronDown aria-hidden className="size-4" /></button>
    </span>
  );
}

/** A chapter's name with rename and delete. `onRename` returns what went wrong, or null when it saved. */
export function ChapterHeader({ number, title, onRename, onDelete, deleting, children }: {
  number: number; title: string; onRename: (title: string) => Promise<string | null>; onDelete: () => void; deleting: boolean; children: ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing = draft !== null;

  // Closing the form gives keyboard focus back to the button that opened it.
  useEffect(() => {
    if (wasEditing.current && !editing) renameButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  function close() {
    setDraft(null);
    setError(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const next = (draft ?? '').trim();
    if (!next) return setError('Write a chapter name.');
    if (next === title) return close();
    setSaving(true);
    const problem = await onRename(next);
    setSaving(false);
    if (problem) setError(problem);
    else close();
  }

  if (editing) return (
    <form onSubmit={save} noValidate className="mb-2 flex flex-wrap items-start gap-2"
      onKeyDown={(e) => { if (e.key === 'Escape' && !saving) close(); }}>
      <TextField label="Chapter name" value={draft} maxLength={120} required autoFocus error={error ?? undefined}
        onChange={(e) => { setDraft(e.target.value); setError(null); }} className="min-w-0 basis-full sm:flex-1 sm:basis-0" />
      <span className="flex gap-2 sm:pt-7">
        <Button type="submit" loading={saving}>Save name</Button>
        <Button variant="ghost" disabled={saving} onClick={close}>Cancel</Button>
      </span>
    </form>
  );

  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
      <div className="flex min-w-0 basis-full items-center sm:flex-1 sm:basis-0">
        <h3 className="mr-1 min-w-0 font-sans text-sm font-semibold wrap-anywhere">{number}. {title}</h3>
        <button ref={renameButton} type="button" title="Rename chapter" aria-label={`Rename chapter ${title}`} className={iconButton} onClick={() => setDraft(title)}>
          <Pencil aria-hidden className="size-4" />
        </button>
        <button type="button" title="Delete chapter" aria-label={`Delete chapter ${title}`} disabled={deleting}
          className={`${iconButton} hover:text-short disabled:cursor-default disabled:opacity-35`} onClick={onDelete}>
          <Trash2 aria-hidden className="size-4" />
        </button>
      </div>
      {children}
    </div>
  );
}
