import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { TextField } from './field';

/** Password input with a show/hide toggle. The stable `name` lets password managers save and fill it. */
export function PasswordField({ label, value, onChange, error, autoComplete, hint, enterKeyHint = 'done', name }: {
  label: string; value: string; onChange: (v: string) => void; error?: string | null;
  autoComplete: 'current-password' | 'new-password'; hint?: string; enterKeyHint?: 'done' | 'next' | 'go';
  /** Defaults to the autocomplete token; give a distinct name when a form has two new-password fields. */
  name?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <TextField label={label} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
      error={error} autoComplete={autoComplete} hint={hint} required
      name={name ?? autoComplete} enterKeyHint={enterKeyHint}
      // Trailing slot keeps the toggle vertically centred.
      trailing={
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={`${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted hover:text-ink pointer-coarse:size-10">
          {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
        </button>
      } />
  );
}
