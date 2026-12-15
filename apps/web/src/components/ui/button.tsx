import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'sm' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium cursor-pointer select-none ' +
  'transition-[background-color,border-color,color,transform] duration-150 ease-(--ease-out) active:scale-[0.98] ' +
  'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] hover:brightness-110',
  secondary: 'border border-line bg-surface-2 text-ink hover:border-muted/40',
  ghost: 'text-muted hover:bg-surface-2 hover:text-ink',
  danger: 'border border-short/40 bg-short-soft text-short hover:border-short',
};

const sizes: Record<Size, string> = {
  // Compact like a desktop app on pointer devices; 44px touch targets on coarse pointers.
  sm: 'min-h-8 px-2.5 text-[13px] pointer-coarse:min-h-11',
  md: 'min-h-9 px-3.5 text-sm pointer-coarse:min-h-11',
  lg: 'min-h-11 px-5 text-[15px]',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(base, variants[variant], sizes[size], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:[animation-duration:2.5s]" />}
      {children}
    </button>
  );
});

export function ButtonLink({ variant = 'primary', size = 'md', className, ...rest }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={cn(base, variants[variant], sizes[size], className)} {...rest} />;
}
