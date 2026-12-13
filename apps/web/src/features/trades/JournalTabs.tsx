import { Link } from 'react-router';
import { cn } from '@/lib/cn';

const TABS = [
  { key: 'trades', label: 'Trades', to: '/trades' },
  { key: 'charts', label: 'Chart library', to: '/trades?view=charts' },
] as const;

/** Switches the Journal between trade entries and the chart library. Plain links, so each view has its own URL. */
export function JournalTabs({ current }: { current: (typeof TABS)[number]['key'] }) {
  return (
    <nav aria-label="Journal sections" className="page-bleed border-b border-line px-4 sm:px-6">
      <ul className="flex gap-5 text-sm">
        {TABS.map((tab) => (
          <li key={tab.key}>
            <Link to={tab.to} aria-current={current === tab.key ? 'page' : undefined}
              className={cn('-mb-px inline-flex min-h-11 items-center border-b-2 font-medium transition-colors',
                current === tab.key ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}>
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
