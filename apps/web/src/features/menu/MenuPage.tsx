import { formatDate } from '@drienova/shared';
import { BadgeCheck, BookOpen, ChevronRight, ClipboardList, ImageIcon, LogOut, Presentation, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/ui/misc';
import { useMemberships } from '@/features/learning/queries';
import { useMentorshipAvailable } from '@/features/mentorship/queries';
import { useSignOut } from '@/layouts/useSignOut';

const row = 'flex min-h-14 w-full items-center gap-3.5 px-1 text-left text-base';

/** Phones: everything that has no place of its own in the bottom bar. */
export function MenuPage() {
  const mentorship = useMentorshipAvailable().data === true;
  const until = useMemberships().data?.summary.activeUntil;
  const signOut = useSignOut();
  const items = [
    { to: '/charts', label: 'Chart library', icon: ImageIcon },
    ...(mentorship ? [{ to: '/mentorship', label: 'Mentorship', icon: Presentation }] : []),
    { to: '/membership', label: 'Membership', icon: BadgeCheck, note: until ? `Until ${formatDate(until)}` : undefined },
    { to: '/account', label: 'Account', icon: UserRound },
    { to: '/faq', label: 'Help and FAQ', icon: BookOpen },
    { to: '/legal', label: 'Policies', icon: ClipboardList },
  ] as { to: string; label: string; icon: typeof BookOpen; note?: string }[];
  return (
    <>
      <PageHeader title="Menu" />
      <nav aria-label="More pages"><ul className="max-w-xl divide-y divide-line">
        {items.map(({ to, label, icon: Icon, note }) => (
          <li key={to}><Link to={to} className={`${row} hover:bg-surface-2/60`}><Icon aria-hidden className="size-5 shrink-0 text-muted" /><span className="flex-1">{label}</span>{note && <span className="text-sm text-muted">{note}</span>}<ChevronRight aria-hidden className="size-4 shrink-0 text-muted" /></Link></li>
        ))}
        <li><button type="button" onClick={signOut} className={`${row} cursor-pointer hover:bg-surface-2/60`}><LogOut aria-hidden className="size-5 shrink-0 text-muted" />Sign out</button></li>
      </ul></nav>
    </>
  );
}
