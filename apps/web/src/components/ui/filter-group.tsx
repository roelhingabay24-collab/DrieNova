import { cn } from '@/lib/cn';

export interface FilterGroupProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: NoInfer<T>;
  onChange: (value: NoInfer<T>) => void;
  className?: string;
}

/** A single active filter. The caller owns the filter value and any URL state. */
export function FilterGroup<T extends string>({ label, options, value, onChange, className }: FilterGroupProps<T>) {
  return (
    <div role="group" aria-label={label}
      className={cn('-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:min-w-0 lg:flex-wrap lg:overflow-visible', className)}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}
          className={cn('min-h-8 shrink-0 cursor-pointer rounded-md px-2.5 text-[13px] transition-colors pointer-coarse:min-h-11',
            option.value === value ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:bg-surface-2/50 hover:text-ink')}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
