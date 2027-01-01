import {
  BadgeCheck, BarChart3, BookOpen, CalendarClock, ChevronDown, ImageIcon, ChevronRight, CircleHelp, Clapperboard, ClipboardList, Flag, Gauge, Landmark, LayoutDashboard, LogOut, MailPlus, Menu,
  Monitor, Moon, PlayCircle, Presentation, Search, Settings, Sun, Tag, UserRound, Users, X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { CommandPalette, useCommandShortcut, type Command } from '@/components/CommandPalette';
import { Logo, RiskNote, setThemePreference, ThemeToggle, useAreaTheme } from '@/components/brand';
import { ButtonLink } from '@/components/ui/button';
import { AppShellContext, LoadingBlock } from '@/components/ui/misc';
import { homeForRole, isStaff, useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { isConfigured } from '@/lib/supabase';
import { useMentorshipAvailable } from '@/features/mentorship/queries';
import { companyNav, legalNav } from '@/features/legal/content';
import { useSignOut } from './useSignOut';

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
 * Search-param changes (filters, selection) keep the same key and do not re-animate. Lessons of one course
 * share a key too: the player stays mounted, so going to the next lesson does not leave full screen.
 */
function RoutedPage({ app = false }: { app?: boolean }) {
  const { pathname } = useLocation();
  return <div key={pathname.replace(/\/lessons\/.*/, '/lessons')} className={cn('motion-page', app && 'app-page')}><Outlet /></div>;
}

function SignOutButton() {
  const signOut = useSignOut();
  return (
    <button type="button" onClick={signOut}
      className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:min-h-11">
      <LogOut aria-hidden className="size-4" /> Sign out
    </button>
  );
}

/** Sign out inside the account menu: on phones it is the only place, so it cannot be tapped by accident in the top bar. */
function MenuSignOut({ className }: { className: string }) {
  const signOut = useSignOut();
  return (
    <button type="button" onClick={signOut} className={cn(className, 'w-full cursor-pointer')}>
      <LogOut aria-hidden className="size-4 text-muted" />Sign out
    </button>
  );
}

/** Sign-in pages fill the viewport; their card carries the policy links instead of the site footer. */
const AUTH_PATHS = new Set(['/login', '/admin/login', '/auth/callback', '/mfa']);

/** The landing page's column: wider than the reading pages. Its header and footer share it, so the edges line up. */
export const LANDING_WIDTH = 'mx-auto w-full max-w-[86rem] px-5 sm:px-8';

export function PublicLayout() {
  const mainRef = useRouteFocus();
  const { userId, roles } = useAuth();
  const { pathname } = useLocation();
  const authPage = AUTH_PATHS.has(pathname);
  const landing = pathname === '/';
  const home = userId ? homeForRole(roles) : '/';
  useAreaTheme('public');
  return (
    <div className={cn('flex min-h-svh flex-col', landing && 'landing-noir')}>
      <SkipLink />
      {/* Solid, so it never turns muddy over the page. On the landing page it lies on the film instead, always dark,
          and scrolls away with it; the hero also links to sign-up. */}
      <header id="site-header" className={landing ? 'dark absolute inset-x-0 top-0 z-30 text-white' : 'sticky top-0 z-30 border-b border-line bg-bg'}>
        <div className={cn('flex flex-wrap items-center justify-between gap-x-2 gap-y-1', landing ? `${LANDING_WIDTH} min-h-17 md:min-h-22` : 'mx-auto min-h-14 max-w-6xl px-3 py-1.5 min-[360px]:px-4 sm:gap-x-4 sm:px-6')}>
          <Logo to={home} />
          {!userId && (
            <nav aria-label="Main" className={cn('hidden items-center gap-1 md:flex', landing ? 'ml-auto text-base font-medium' : 'text-[13px]')}>
              {[['/courses', 'Courses'], ['/pricing', 'Membership']].map(([to, label]) => (
                <NavLink key={to} to={to!} className={({ isActive }) => cn('rounded-md px-3 py-2 transition-colors hover:text-ink', landing ? 'text-white' : isActive ? 'text-ink' : 'text-muted')}>
                  {label}
                </NavLink>
              ))}
            </nav>
          )}
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            {userId ? (
              <ButtonLink to={home} size="sm">{isStaff(roles) ? 'Back to Admin' : 'Back to Home'}</ButtonLink>
            ) : (
              landing
                ? <Link to="/login" className="inline-flex min-h-11 items-center rounded-md px-3 text-base font-medium text-white">Sign in</Link>
                : <ButtonLink to="/login" size="sm">Sign in</ButtonLink>
            )}
          </div>
        </div>
        {!userId && !landing && (
          <nav aria-label="Main (mobile)" className="flex gap-1 overflow-x-auto px-4 pb-2 text-sm md:hidden">
            <NavLink to="/courses" className="rounded-md px-3 py-2 text-muted aria-[current=page]:text-ink">Courses</NavLink>
            <NavLink to="/pricing" className="rounded-md px-3 py-2 text-muted aria-[current=page]:text-ink">Membership</NavLink>
          </nav>
        )}
      </header>
      {/* The landing page keeps the footer below the first screen while it loads, so nothing jumps when it arrives. */}
      <main id="main" ref={mainRef} tabIndex={-1} className={cn('flex-1 outline-none', landing && 'min-h-svh')}>
        <RoutedPage />
      </main>
      {!authPage && <footer className="border-t border-line">
        <div className={cn('grid gap-6 py-10 md:grid-cols-[1fr_2fr]', landing ? LANDING_WIDTH : 'mx-auto max-w-6xl px-4 sm:px-6')}>
          <div>
            <Logo />
            <p className="mt-2 text-sm text-muted">Trading education through video tutorials. Prices in PHP.</p>
          </div>
          <div className="space-y-6">
            <div className="grid gap-6 text-sm sm:grid-cols-[10rem_1fr]">
              <nav aria-label="DrieNova" className="flex flex-col gap-2">
                {companyNav.map((n) => <Link key={n.to} to={n.to} className="text-muted hover:text-ink">{n.label}</Link>)}
              </nav>
              <nav aria-label="Legal" className="flex flex-wrap content-start gap-x-5 gap-y-2">
                {legalNav.map((n) => <Link key={n.doc} to={`/legal/${n.doc}`} className="text-muted hover:text-ink">{n.label}</Link>)}
              </nav>
            </div>
            <RiskNote />
          </div>
        </div>
      </footer>}
    </div>
  );
}

type NavItem = {
  to: string; label: string; short?: string; group?: string; icon: ComponentType<{ className?: string }>; end?: boolean;
  /** Other paths this item stands for, so it stays marked there. */
  also?: string[];
};

const under = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);
const isCurrent = (pathname: string, { to, end, also }: NavItem) => (end ? pathname === to : under(pathname, to)) || Boolean(also?.some((a) => under(pathname, a)));

const memberNav: NavItem[] = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/learn', label: 'Courses', icon: BookOpen, also: ['/courses'] },
  { to: '/videos', label: 'Video Library', short: 'Videos', icon: PlayCircle },
  { to: '/questions', label: 'Q&A', icon: CircleHelp },
  { to: '/charts', label: 'Chart library', icon: ImageIcon },
];

// Shown only while mentorship is on for members, or to someone who already has a seat.
const memberNavWithMentorship: NavItem[] = [...memberNav, { to: '/mentorship', label: 'Mentorship',  icon: Presentation }];

const personalNav: NavItem[] = [
  { to: '/membership', label: 'Membership', icon: BadgeCheck },
  { to: '/account', label: 'Account', icon: UserRound },
];

/** Phones (owner, 2027-01-02): Home, Courses, Videos, Q&A and Menu. Everything else is on the Menu page. */
const memberDaily: NavItem[] = [
  ...['/dashboard', '/learn', '/videos', '/questions'].map((to) => memberNav.find((n) => n.to === to)!),
  { to: '/menu', label: 'Menu', icon: Menu, also: ['/charts', '/mentorship', '/membership', '/account', '/checkout', '/faq', '/legal', '/contact', '/about'] },
];

const adminNav: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: Gauge, end: true },
  { to: '/admin/courses', label: 'Courses', icon: BookOpen, group: 'Content' },
  { to: '/admin/videos', label: 'Video Library', short: 'Videos', icon: PlayCircle },
  { to: '/admin/trailers', label: 'Trailers', icon: Clapperboard },
  { to: '/admin/questions', label: 'Q&A', icon: CircleHelp },
  { to: '/admin/charts', label: 'Chart library', icon: ImageIcon },
  { to: '/admin/mentorship', label: 'Mentorship', icon: Presentation },
  { to: '/admin/payments', label: 'Payments', icon: Landmark, group: 'Commerce' },
  { to: '/admin/plans', label: 'Plans', icon: CalendarClock },
  { to: '/admin/promotions', label: 'Promotions', icon: Tag },
  { to: '/admin/revenue', label: 'Revenue', icon: BarChart3 },
  { to: '/admin/invitations', label: 'Invitations', icon: MailPlus, group: 'People' },
  { to: '/admin/members', label: 'Members', icon: Users },
  { to: '/admin/moderation', label: 'Moderation', icon: Flag },
  { to: '/admin/audit', label: 'Audit log', icon: ClipboardList, group: 'System' },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
  { to: '/admin/account', label: 'Account', icon: UserRound },
];

function SideNav({ items, label }: { items: NavItem[]; label: string }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label={label} className="flex flex-col gap-px">
      {items.map((item) => {
        const { to, label: text, icon: Icon, group } = item;
        return (
          <div key={to}>
            {group && <p className="mt-3 mb-1 px-2 text-xs font-medium text-muted">{group}</p>}
            <Link to={to} aria-current={isCurrent(pathname, item) ? 'page' : undefined}
              className={cn('flex min-h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors pointer-coarse:min-h-11',
                isCurrent(pathname, item) ? 'bg-accent-soft font-semibold text-accent-text' : 'text-muted hover:bg-surface-2/60 hover:text-ink')}>
              <Icon aria-hidden className="size-4" />{text}
            </Link>
          </div>
        );
      })}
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

function AccountMenu({ name, email, inAdmin }: { name: string; email: string | null; inAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const linkStyle = 'flex min-h-10 items-center gap-2 rounded-md px-2.5 text-sm text-ink transition-colors hover:bg-surface-2 pointer-coarse:min-h-11';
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
        className="flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-1.5 transition-colors hover:bg-surface-2">
        <Avatar name={name} /><ChevronDown aria-hidden className="size-3 text-muted" />
      </button>
      {open && <div
        className="motion-pop origin-top-right absolute right-0 top-full mt-1 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
        <div className="mb-1 border-b border-line px-2.5 py-2">
          <p className="truncate text-sm font-medium text-ink">{name}</p>
          {email && <p className="truncate text-xs text-muted">{email}</p>}
        </div>
        <Link className={linkStyle} to={inAdmin ? '/admin/account' : '/account'} onClick={() => setOpen(false)}>
          <UserRound aria-hidden className="size-4 text-muted" />Account settings
        </Link>
        <div className="mt-1 border-t border-line pt-1"><MenuSignOut className={linkStyle} /></div>
      </div>}
    </div>
  );
}

/**
 * The product shell, shared by the member app and the admin portal (each with its own nav, label and
 * routes). Sidebar on the canvas colour, content in an inset panel, ⌘K palette everywhere.
 */
function AppShell({ nav, navLabel, home, badge, secondary }: {
  nav: NavItem[]; navLabel: string; home: string; badge?: string;
  /** A second, titled group of links under the main nav (the member app's "Personal"). */
  secondary?: { title: string; items: NavItem[] };
}) {
  const mainRef = useRouteFocus();
  const { displayName, email } = useAuth();
  const name = displayName ?? email ?? 'Member';
  const inAdmin = Boolean(badge);
  const [palette, setPalette] = useState(false);
  useAreaTheme('app');
  const toggle = useCallback((v: boolean | ((o: boolean) => boolean)) => setPalette(v), []);
  useCommandShortcut(toggle);

  const commands = useMemo<Command[]>(() => [
    ...[...nav, ...(secondary?.items ?? [])].map((n) => ({ id: `go-${n.to}`, label: `Go to ${n.label}`, group: 'Navigate', icon: n.icon, to: n.to })),
    ...(!inAdmin ? [
      { id: 'go-courses', label: 'Explore the course catalog', group: 'Navigate', icon: BookOpen, to: '/courses', keywords: 'buy browse' },
      { id: 'go-membership', label: 'Membership & renewal', group: 'Navigate', icon: Tag, to: '/membership', keywords: 'renew price plan' },
    ] : [
      { id: 'go-admin-account', label: 'Account settings', group: 'Navigate', icon: UserRound, to: '/admin/account', keywords: 'profile name' },
    ]),
    { id: 'theme-dark', label: 'Use dark theme', group: 'Preferences', icon: Moon, run: () => setThemePreference('dark') },
    { id: 'theme-light', label: 'Use light theme', group: 'Preferences', icon: Sun, run: () => setThemePreference('light') },
    { id: 'theme-system', label: 'Match system theme', group: 'Preferences', icon: Monitor, run: () => setThemePreference('system') },
  ], [nav, secondary, inAdmin]);

  return (
    <AppShellContext.Provider value>
      {/* Members get the landing page's black in dark mode (owner-approved 2026-12-22); the admin console keeps its slate. */}
      <div className={cn('grain min-h-svh bg-bg lg:grid lg:h-dvh lg:grid-cols-[260px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden', !inAdmin && 'landing-noir')}>
        <SkipLink />
        <aside className="hidden h-dvh flex-col gap-4 px-3 py-3 lg:flex">
          <div className="flex shrink-0 items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <Logo to={home} />
              {badge && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted">{badge}</span>}
            </div>
          </div>
          <button type="button" onClick={() => setPalette(true)}
            className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-surface-2/60 px-2.5 text-[13px] text-muted transition-colors hover:border-muted/40 hover:text-ink">
            <Search aria-hidden className="size-3.5" />
            <span className="flex-1 text-left">Search or jump to…</span>
            <kbd className="rounded border border-line px-1 font-sans text-[11px]">{typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>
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
              <SideLink to="/faq">FAQ</SideLink>
              <SideLink to="/contact">Contact and support</SideLink>
              <SideLink to="/legal">Policies</SideLink>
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
            <AccountMenu name={name} email={email} inAdmin={inAdmin} />
          </div>
        </header>

        <div className="min-w-0 lg:flex lg:min-h-0 lg:py-2 lg:pr-2">
          <main id="main" ref={mainRef} tabIndex={-1}
            className={cn('min-h-[calc(100svh-3rem)] min-w-0 bg-surface outline-none lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-y-none lg:rounded-lg lg:border lg:border-line lg:pb-12',
              'pb-[calc(5rem+env(safe-area-inset-bottom,0px))]')}>
            <RoutedPage app />
          </main>
        </div>

        <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} />
      </div>
    </AppShellContext.Provider>
  );
}

const bottomItem = 'relative flex min-h-14 w-full flex-col items-center justify-center gap-1 text-[11px] transition-colors';
const bottomActive = 'font-semibold text-accent-text before:absolute before:inset-x-4 before:top-0 before:h-0.5 before:rounded-full before:bg-accent';

/** Phones: the main areas within thumb reach. `children` adds one more cell (the admin menu). */
function BottomBar({ label, items, className, children }: { label: string; items: NavItem[]; className?: string; children?: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label={label} className={cn('fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden', className)}>
      {items.map((item) => {
        const current = isCurrent(pathname, item);
        return (
          <Link key={item.to} to={item.to} aria-current={current ? 'page' : undefined} className={cn(bottomItem, current ? bottomActive : 'text-muted hover:text-ink')}>
            <item.icon aria-hidden className="size-5" />
            {item.short ?? item.label}
          </Link>
        );
      })}
      {children}
    </nav>
  );
}

const adminDaily = ['/admin', '/admin/payments', '/admin/courses', '/admin/videos'].map((to) => adminNav.find((n) => n.to === to)!);

/** The admin portal on phones: the four daily pages, and Menu for every page in its group. */
function AdminBottomBar() {
  const sheet = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const elsewhere = !adminDaily.some((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  useEffect(() => { sheet.current?.close(); }, [pathname]);
  return (
    <>
      <BottomBar label="Admin (mobile)" items={adminDaily}>
        <button type="button" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()} className={cn(bottomItem, 'cursor-pointer', elsewhere ? bottomActive : 'text-muted hover:text-ink')}>
          <Menu aria-hidden className="size-5" />Menu
        </button>
      </BottomBar>
      <dialog ref={sheet} aria-label="Admin pages" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        className="sheet mt-auto mb-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border-t border-line bg-surface p-0 text-ink backdrop:bg-black/60 lg:hidden">
        <div className="px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex min-h-12 items-center justify-between">
            <h2 className="text-lg font-semibold">Admin pages</h2>
            <button type="button" aria-label="Close menu" onClick={() => sheet.current?.close()} className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-lg text-muted hover:text-ink"><X aria-hidden className="size-5" /></button>
          </div>
          <nav aria-label="All admin pages" className="grid grid-cols-2 gap-x-2">
            {adminNav.map(({ to, label, icon: Icon, end, group }) => (
              <div key={to} className="contents">
                {group && <p className="col-span-2 mt-3 mb-1 px-2.5 text-xs font-medium text-muted">{group}</p>}
                <NavLink to={to} end={end} onClick={() => sheet.current?.close()}
                  className={({ isActive }) => cn('flex min-h-12 items-center gap-2.5 rounded-lg px-2.5 text-[15px]', isActive ? 'bg-accent-soft font-medium text-accent-text' : 'text-ink')}>
                  <Icon aria-hidden className="size-4.5 text-muted" />{label}
                </NavLink>
              </div>
            ))}
          </nav>
        </div>
      </dialog>
    </>
  );
}

export function MemberLayout() {
  const nav = useMentorshipAvailable().data === true ? memberNavWithMentorship : memberNav;
  return (
    <>
      <AppShell nav={nav} navLabel="Member" home="/dashboard" secondary={{ title: 'Personal', items: personalNav }} />
      <BottomBar label="Member (mobile)" items={memberDaily} className="landing-noir" />
    </>
  );
}

/** The admin portal: same shell language, its own routes, nav and an always-visible Admin label. */
export function AdminLayout() {
  const { roles } = useAuth();
  return (
    <>
      <AppShell nav={adminNav} navLabel="Admin" home="/admin" badge={roles.includes('owner') ? 'Owner' : 'Admin'} />
      <AdminBottomBar />
    </>
  );
}

/**
 * Coursera-style course & lesson shell: guests browse the public storefront & previews; signed-in
 * learners stay seamlessly inside MemberLayout; staff stay strictly in the Admin portal.
 */
export function CatalogLayout() {
  const { loading, userId, roles } = useAuth();
  if (isConfigured && loading) {
    return <div className="mx-auto max-w-3xl p-8"><LoadingBlock label="Checking your session" /></div>;
  }
  if (userId && isStaff(roles)) return <Navigate to="/admin/courses" replace />;
  if (userId) return <MemberLayout />;
  return <PublicLayout />;
}

/** Keeps signed-in members and MFA-verified staff inside their own shell when reading legal docs. */
export function LegalLayout() {
  const { loading, userId, roles, aal, adminMfaRequired } = useAuth();
  if (isConfigured && loading) {
    return <div className="mx-auto max-w-3xl p-8"><LoadingBlock label="Checking your session" /></div>;
  }
  if (userId && isStaff(roles)) {
    return !adminMfaRequired || aal === 'aal2' ? <AdminLayout /> : <PublicLayout />;
  }
  if (userId) return <MemberLayout />;
  return <PublicLayout />;
}

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mx-auto max-w-6xl px-4 sm:px-6', className)}>{children}</div>;
}
