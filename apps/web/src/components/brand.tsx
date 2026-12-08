import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useLayoutEffect, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';

const MARK_D = 'M0 0H108C150 0 190 25 228 75V130L148 70C135 60 122 53 108 53H48V158H54L136 84V156L95 196C88 203 80 208 68 208H0Z';
const MARK_N = 'M136 84L232 158H244V62C244 40 262 22 285 8C292 3 298 0 305 0V172C305 192 290 208 270 208H216L136 150Z';

/** The DN mark: the D follows the text colour, the N is the brand blue. */
export function LogoMark({ className = 'h-5 w-auto' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 305 208" className={className}>
      <path d={MARK_D} fill="currentColor" />
      <path d={MARK_N} fill="var(--accent)" />
    </svg>
  );
}

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="inline-flex min-h-9 items-center gap-2.5 rounded-md text-[17px] font-bold tracking-[-0.02em]" aria-label="DrieNova home">
      <LogoMark className="h-[18px] w-auto" />
      DrieNova
    </Link>
  );
}

type Theme = 'light' | 'dark' | 'system';

const THEME_EVENT = 'drienova-theme';
const KEY = 'drienova-theme';
const savedTheme = () => { try { return localStorage.getItem(KEY) as Theme | null; } catch { return null; } };
// With no saved choice the whole site is dark (owner's Linear-style direction). Keep in step with public/theme-init.js.
const areaDefault = (): Theme => 'dark';

/** Change the theme from anywhere (e.g. the command palette); every ThemeToggle follows. */
export function setThemePreference(theme: Theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* private mode: applies for this visit only */ }
  window.dispatchEvent(new CustomEvent<Theme>(THEME_EVENT, { detail: theme }));
}

/**
 * Until someone picks a theme, every area is dark. A saved choice (dark, light or system) applies everywhere.
 * The area argument is kept so a future area can choose its own default.
 */
export function useAreaTheme(area: 'public' | 'app') {
  useLayoutEffect(() => {
    if (!savedTheme()) document.documentElement.classList.toggle('dark', areaDefault() === 'dark');
  }, [area]);
}

function apply(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => savedTheme() ?? areaDefault());

  useEffect(() => {
    const onSet = (e: Event) => setTheme((e as CustomEvent<Theme>).detail);
    window.addEventListener(THEME_EVENT, onSet);
    return () => window.removeEventListener(THEME_EVENT, onSet);
  }, []);

  useEffect(() => {
    apply(theme);
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  const next: Record<Theme, Theme> = { dark: 'light', light: 'system', system: 'dark' };
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  const label = { light: 'Light theme', dark: 'Dark theme', system: 'System theme' }[theme];

  /** The new theme spreads out from the toggle. Instant where unsupported or motion is reduced. */
  const change = (e: MouseEvent<HTMLButtonElement>) => {
    const target = next[theme];
    const willBeDark = target === 'dark' || (target === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    const visible = willBeDark !== document.documentElement.classList.contains('dark');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { localStorage.setItem(KEY, target); } catch { /* applies for this visit only */ }
    if (!visible || reduce || !document.startViewTransition) {
      setTheme(target);
      return;
    }
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = document.startViewTransition(() => {
      flushSync(() => setTheme(target));
      apply(target);
    });
    void vt.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 280, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    });
  };

  return (
    <button type="button" onClick={change}
      className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-11"
      aria-label={`${label}. Switch to ${next[theme]} theme`} title={label}>
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

export function RiskNote({ className = '' }: { className?: string }) {
  return (
    <p className={`text-xs leading-relaxed text-muted ${className}`}>
      Trading carries a substantial risk of loss. DrieNova content is education, not investment advice or a
      recommendation to buy or sell. Journal entries show one trader’s reasoning; past entries say nothing about future results.
    </p>
  );
}
