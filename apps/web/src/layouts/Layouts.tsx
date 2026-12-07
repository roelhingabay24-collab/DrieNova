import {
  BadgeCheck, BarChart3, BookOpen, CalendarClock, CandlestickChart, ChevronDown, ChevronRight, ClipboardList, Flag, Gauge, Landmark, LayoutDashboard, LogOut, MailPlus, MessagesSquare,
  Monitor, Moon, PlayCircle, Search, Settings, Sun, Tag, UserRound, Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { CommandPalette, useCommandShortcut, type Command } from '@/components/CommandPalette';
import { Logo, RiskNote, setThemePreference, ThemeToggle, useAreaTheme } from '@/components/brand';
import { ButtonLink } from '@/components/ui/button';
import { AppShellContext } from '@/components/ui/misc';
import { isStaff, useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { legalNav } from '@/features/legal/content';

function SkipLink() {
  return (
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink">
      Skip to content
    </a>
  );
}

/** Moves focus to the main region after client-side navigation so screen readers announce the new page. */
function useRouteFocus() {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [pathname]);
  return ref;
}

/**
 * The routed page, re-keyed on path so each navigation plays a short rise-in (opt-in motion only).
 * Search-param changes (filters, selection) keep the same key and do not re-animate.
 */
function RoutedPage({ app = false }: { app?: boolean }) {
  const { pathname } = useLocation();
  return <div key={pathname} className={cn('motion-page', app && 'app-page')}><Outlet /></div>;
}

function SignOutButton({ compact = false }: { compact?: boolean }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <button type="button" onClick={async () => { await signOut(); navigate('/'); }}
      className={cn('inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:min-h-11',
        compact && 'size-11 justify-center px-0')}>
      <LogOut aria-hidden className="size-4" /> {!compact && 'Sign out'}
      {compact && <span className="sr-only">Sign out</span>}
    </button>
  );
}

/** Sign-in pages fill the viewport; their card carries the policy links instead of the site footer. */
const AUTH_PATHS = new Set(['/login', '/admin/login', '/activate-account', '/signup', '/forgot-password', '/reset-password', '/mfa']);

export function PublicLayout() {
  const mainRef = useRouteFocus();
  const { userId, roles } = useAuth();
  const { pathname } = useLocation();
  const authPage = AUTH_PATHS.has(pathname);
  useAreaTheme('public');
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-1 text-[13px] md:flex">
            {[['/courses', 'Courses'], ['/pricing', 'Membership']].map(([to, label]) => (
              <NavLink key={to} to={to!} className={({ isActive }) => cn('rounded-md px-3 py-2 transition-colors hover:text-ink', isActive ? 'text-ink' : 'text-muted')}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            {userId ? (
              <ButtonLink to={isStaff(roles) ? '/admin' : '/dashboard'} size="sm">{isStaff(roles) ? 'Open Admin console' : 'Open app'}</ButtonLink>
            ) : (
              <>
                <Link to="/login" className="hidden min-h-8 items-center rounded-md px-3 text-[13px] text-muted transition-colors hover:text-ink sm:inline-flex">Sign in</Link>
                <ButtonLink to="/apply" size="sm">Request invitation</ButtonLink>
              </>
            )}
          </div>
        </div>
        <nav aria-label="Main (mobile)" className="flex gap-1 overflow-x-auto px-4 pb-2 text-sm md:hidden">
          <NavLink to="/courses" className="rounded-md px-3 py-2 text-muted aria-[current=page]:text-ink">Courses</NavLink>
          <NavLink to="/pricing" className="rounded-md px-3 py-2 text-muted aria-[current=page]:text-ink">Membership</NavLink>
          {!userId && <NavLink to="/login" className="rounded-md px-3 py-2 text-muted">Sign in</NavLink>}
        </nav>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} className="flex-1 outline-none">
        <RoutedPage />
      </main>
      {!authPage && <footer className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 md:grid-cols-[1fr_2fr]">
          <div>
            <Logo />
            <p className="mt-2 text-sm text-muted">Trading education from the Philippines. Prices in PHP.</p>
          </div>
          <div className="space-y-4">
            <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {legalNav.map((n) => <Link key={n.doc} to={`/legal/${n.doc}`} className="text-muted hover:text-ink">{n.label}</Link>)}
            </nav>
            <RiskNote />
          </div>
        </div>
      </footer>}
    </div>
  );
}

type NavItem = { to: string; label: string; short?: string; group?: string; icon: ComponentType<{ className?: string }>; end?: boolean };

const memberNav: NavItem[] = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/learn', label: 'Courses', icon: BookOpen },
  { to: '/videos', label: 'Video Library', short: 'Videos', icon: PlayCircle },
  { to: '/trades', label: 'Journal', icon: CandlestickChart },
  { to: '/community', label: 'Community', icon: MessagesSquare },
];

const personalNav: NavItem[] = [
  { to: '/membership', label: 'Membership', icon: BadgeCheck },
  { to: '/account', label: 'Account', icon: UserRound },
];

const adminNav: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: Gauge, end: true },
  { to: '/admin/courses', label: 'Courses', icon: BookOpen, group: 'Content' },
  { to: '/admin/videos', label: 'Video Library', icon: PlayCircle },
  { to: '/admin/trades', label: 'Journal', icon: CandlestickChart },
  { to: '/admin/community', label: 'Community', icon: MessagesSquare },
  { to: '/admin/payments', label: 'Payments', icon: Landmark, group: 'Commerce' },
  { to: '/admin/plans', label: 'Plans', icon: CalendarClock },
  { to: '/admin/promotions', label: 'Promotions', icon: Tag },
  { to: '/admin/revenue', label: 'Revenue', icon: BarChart3 },
  { to: '/admin/invitations', label: 'Invitations', icon: MailPlus, group: 'People' },
  { to: '/admin/members', label: 'Members', icon: Users },
  { to: '/admin/moderation', label: 'Moderation', icon: Flag },
  { to: '/admin/audit', label: 'Audit log', icon: ClipboardList, group: 'System' },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

function SideNav({ items, label }: { items: NavItem[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-col gap-px">
      {items.map(({ to, label: text, icon: Icon, end, group }) => (
        <div key={to}>
          {group && <p className="mt-3 mb-1 px-2 text-xs font-medium text-muted">{group}</p>}
          <NavLink to={to} end={end}
            className={({ isActive }) => cn('flex min-h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors pointer-coarse:min-h-11',
              isActive ? 'bg-accent-soft font-semibold text-accent-text' : 'text-muted hover:bg-surface-2/60 hover:text-ink')}>
            <Icon aria-hidden className="size-4" />{text}
          </NavLink>
        </div>
      ))}
    </nav>
  );
}

/** A collapsible sidebar group (native <details>: keyboard and screen-reader support for free). */
function SideGroup({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group">
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-md px-2 text-xs font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronRight aria-hidden className="size-3 transition-transform group-open:rotate-90" />
      </summary>
      <div className="mt-px flex flex-col gap-px">{children}</div>
    </details>
  );
}

function SideLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="flex min-h-8 items-center rounded-md px-2 text-[13px] text-muted transition-colors hover:bg-surface-2/60 hover:text-ink pointer-coarse:min-h-11">{children}</Link>;
}

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-text">
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

function AccountMenu({ name, staff, inAdmin }: { name: string; staff: boolean; inAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const linkStyle = 'flex min-h-11 items-center gap-2 rounded-md px-2.5 text-sm hover:bg-surface-2';
  return (
    <div className="relative z-40"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          trigger.current?.focus();
        }
      }}>
      <button ref={trigger} type="button" aria-label={`Account menu: ${name}`} aria-expanded={open} onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-1.5 hover:bg-surface-2">
        <Avatar name={name} /><ChevronDown aria-hidden className="size-3 text-muted" />
      </button>
      {open && <div
        className="absolute right-0 top-full mt-1 w-52 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
        {staff && (inAdmin
          ? <Link className={linkStyle} to="/dashboard" onClick={() => setOpen(false)}><LayoutDashboard aria-hidden className="size-4 text-muted" />Open member app</Link>
          : <Link className={linkStyle} to="/admin" onClick={() => setOpen(false)}><Gauge aria-hidden className="size-4 text-muted" />Open Admin console</Link>)}
        <Link className={linkStyle} to="/account" onClick={() => setOpen(false)}><UserRound aria-hidden className="size-4 text-muted" />Account settings</Link>
      </div>}
    </div>
  );
}

/**
 * The product shell, shared by the member app and the admin portal (each with its own nav, label and
 * routes). Sidebar on the canvas colour, content in an inset panel, ⌘K palette everywhere.
 */
function AppShell({ nav, navLabel, home, badge, mobileStrip = false, secondary }: {
  nav: NavItem[]; navLabel: string; home: string; badge?: string; mobileStrip?: boolean;
  /** A second, titled group of links under the main nav (the member app's "Personal"). */
  secondary?: { title: string; items: NavItem[] };
}) {
  const mainRef = useRouteFocus();
  const { displayName, email, roles } = useAuth();
  const name = displayName ?? email ?? 'Member';
  const staff = isStaff(roles);
  const [palette, setPalette] = useState(false);
  useAreaTheme('app');
  const toggle = useCallback((v: boolean | ((o: boolean) => boolean)) => setPalette(v), []);
  useCommandShortcut(toggle);

  const commands = useMemo<Command[]>(() => [
    ...[...nav, ...(secondary?.items ?? [])].map((n) => ({ id: `go-${n.to}`, label: `Go to ${n.label}`, group: 'Navigate', icon: n.icon, to: n.to })),
    { id: 'go-courses', label: 'Browse the course catalog', group: 'Navigate', icon: BookOpen, to: '/courses', keywords: 'buy' },
    { id: 'go-pricing', label: 'Membership plans', group: 'Navigate', icon: Tag, to: '/pricing', keywords: 'renew price' },
    { id: 'theme-dark', label: 'Use dark theme', group: 'Preferences', icon: Moon, run: () => setThemePreference('dark') },
    { id: 'theme-light', label: 'Use light theme', group: 'Preferences', icon: Sun, run: () => setThemePreference('light') },
    { id: 'theme-system', label: 'Match system theme', group: 'Preferences', icon: Monitor, run: () => setThemePreference('system') },
  ], [nav, secondary]);

  return (
    <AppShellContext.Provider value>
      <div className="min-h-dvh bg-bg lg:grid lg:h-dvh lg:grid-cols-[260px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <SkipLink />
        <aside className="hidden h-dvh flex-col gap-4 px-3 py-3 lg:flex">
          <div className="flex shrink-0 items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <Logo to={home} />
              {badge && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted">{badge}</span>}
            </div>
            <AccountMenu name={name} staff={staff} inAdmin={Boolean(badge)} />
          </div>
          <button type="button" onClick={() => setPalette(true)}
            className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-surface-2/60 px-2.5 text-[13px] text-muted transition-colors hover:border-muted/40 hover:text-ink">
            <Search aria-hidden className="size-3.5" />
            <span className="flex-1 text-left">Search or jump to…</span>
            <kbd className="rounded border border-line px-1 font-sans text-[11px]">Ctrl K</kbd>
          </button>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            <SideNav items={nav} label={navLabel} />
            {secondary && (
              <div className="border-t border-line pt-3">
                <p className="mb-1 px-2 text-xs font-medium text-muted">{secondary.title}</p>
                <SideNav items={secondary.items} label={secondary.title} />
              </div>
            )}
            <SideGroup title="Help">
              {legalNav.map((n) => <SideLink key={n.doc} to={`/legal/${n.doc}`}>{n.label}</SideLink>)}
            </SideGroup>
          </div>
          <div className="flex shrink-0 items-center justify-between border-t border-line pt-3">
            <SignOutButton />
            <ThemeToggle />
          </div>
        </aside>

        <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-bg/90 px-3 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2"><Logo to={home} />{badge && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted">{badge}</span>}</div>
          <div className="flex items-center">
            <button type="button" onClick={() => setPalette(true)} aria-label="Search or jump to"
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-muted hover:text-ink"><Search aria-hidden className="size-4" /></button>
            <ThemeToggle />
            <SignOutButton compact />
            <AccountMenu name={name} staff={staff} inAdmin={Boolean(badge)} />
          </div>
        </header>

        {mobileStrip && (
          <details className="group border-b border-line bg-bg px-3 lg:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-1 text-sm font-medium [&::-webkit-details-marker]:hidden">
              Admin pages <ChevronDown aria-hidden className="size-4 text-muted group-open:rotate-180" />
            </summary>
          <nav aria-label={`${navLabel} (mobile)`} className="grid grid-cols-2 gap-1 pb-2">
            {nav.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}
                className={({ isActive }) => cn('flex min-h-11 items-center gap-2 rounded-md px-2.5 text-sm', isActive ? 'bg-accent-soft font-medium text-accent-text' : 'text-muted')}>
                <Icon aria-hidden className="size-4" />{label}
              </NavLink>
            ))}
          </nav>
          </details>
        )}

        <div className="min-w-0 lg:flex lg:min-h-0 lg:py-2 lg:pr-2">
          <main id="main" ref={mainRef} tabIndex={-1}
            className={cn('min-h-[calc(100dvh-3rem)] min-w-0 bg-surface outline-none lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-y-none lg:rounded-lg lg:border lg:border-line lg:pb-12',
              mobileStrip ? 'pb-8' : 'pb-[calc(5rem+env(safe-area-inset-bottom,0px))]')}>
            <RoutedPage app />
          </main>
        </div>

        <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} />
      </div>
    </AppShellContext.Provider>
  );
}

export function MemberLayout() {
  return (
    <>
      <AppShell nav={memberNav} navLabel="Member" home="/dashboard" secondary={{ title: 'Personal', items: personalNav }} />
      {/* Mobile: the five main areas plus Account; Membership is one tap away from Home and Account. */}
      <nav aria-label="Member (mobile)" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        {[...memberNav, personalNav[1]!].map(({ to, label, short, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => cn('flex min-h-14 flex-col items-center justify-center gap-1 text-[11px]', isActive ? 'font-medium text-ink' : 'text-muted')}>
            <Icon aria-hidden className="size-5" />
            {short ?? label}
          </NavLink>
        ))}
      </nav>
    </>
  );
}

/** The admin portal: same shell language, its own routes, nav and an always-visible Admin label. */
export function AdminLayout() {
  const { roles } = useAuth();
  return (
    <AppShell nav={adminNav} navLabel="Admin" home="/admin" badge={roles.includes('owner') ? 'Owner' : 'Admin'} mobileStrip />
  );
}

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mx-auto max-w-6xl px-4 sm:px-6', className)}>{children}</div>;
}
