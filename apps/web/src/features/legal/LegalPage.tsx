import { formatDate } from '@drienova/shared';
import { ArrowRight } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useParams } from 'react-router';
import { ButtonLink } from '@/components/ui/button';
import { AppShellContext, EmptyState, Notice, PageHeader } from '@/components/ui/misc';
import { Container } from '@/layouts/Layouts';
import { cn } from '@/lib/cn';
import { companyNav, infoDocs, LEGAL_CHANGES, LEGAL_UPDATED, legalAliases, legalDocs, legalNav, type LegalDoc } from './content';
import { FaqList } from './FaqList';
import { FAQS } from './faqs';

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The same page frame inside the member/admin shells and on the public site. */
function PageFrame({ eyebrow, title, summary, children }: { eyebrow: string; title: string; summary: ReactNode; children: ReactNode }) {
  const inApp = useContext(AppShellContext);
  const header = <PageHeader eyebrow={eyebrow} title={title}>{summary}</PageHeader>;
  if (inApp) return <>{header}<div className="pb-8"><div className="max-w-3xl">{children}</div></div></>;
  return (
    <Container className="grid gap-12 py-10 sm:py-14 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16">
      {/* Wide screens only: phones have the same links in the footer. */}
      <nav aria-label="Help and policies" className="hidden self-start text-sm lg:sticky lg:top-24 lg:block">
        {[{ title: 'DrieNova', links: companyNav }, { title: 'Policies', links: legalNav.map((n) => ({ to: `/legal/${n.doc}`, label: n.label })) }].map((g) => (
          <div key={g.title} className="mb-6">
            <p className="mb-1.5 px-3 text-xs font-medium text-muted">{g.title}</p>
            {g.links.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => cn('flex min-h-8 items-center rounded-md px-3 transition-colors', isActive ? 'bg-accent-soft font-medium text-accent-text' : 'text-muted hover:text-ink')}>{n.label}</NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="max-w-3xl min-w-0">{header}{children}</div>
    </Container>
  );
}

function Sections({ page }: { page: LegalDoc }) {
  return (
    <div className="space-y-8 text-[15px] leading-relaxed">
      {page.sections.map((sec) => (
        <section key={sec.heading} aria-labelledby={`legal-${slugify(sec.heading)}`}>
          <h2 id={`legal-${slugify(sec.heading)}`} className="text-lg font-semibold">{sec.heading}</h2>
          {sec.paragraphs?.map((t) => <p key={t} className="mt-2 text-muted">{t}</p>)}
          {sec.list && <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">{sec.list.map((t) => <li key={t}>{t}</li>)}</ul>}
          {sec.after?.map((t) => <p key={t} className="mt-2 text-muted">{t}</p>)}
        </section>
      ))}
    </div>
  );
}

/** Inside the app shells (which have no footer), links to every other page so a reader is never stranded. */
function MoreLinks({ current }: { current: string }) {
  const inApp = useContext(AppShellContext);
  if (!inApp) return null; // the public footer already lists every page
  return (
    <div className="mt-12 grid gap-6 border-t border-line pt-6 text-sm sm:grid-cols-[10rem_1fr]">
      <nav aria-label="DrieNova" className="flex flex-col gap-2">
        {companyNav.filter((n) => n.to !== current).map((n) => <Link key={n.to} to={n.to} className="text-muted hover:text-ink">{n.label}</Link>)}
      </nav>
      <nav aria-label="Other policies" className="flex flex-wrap content-start gap-x-5 gap-y-2">
        {legalNav.filter((n) => `/legal/${n.doc}` !== current).map((n) => (
          <Link key={n.doc} to={`/legal/${n.doc}`} className="text-muted hover:text-ink">{n.label}</Link>
        ))}
      </nav>
    </div>
  );
}

export function LegalPage() {
  const inApp = useContext(AppShellContext);
  const { doc = 'terms' } = useParams();
  if (legalAliases[doc]) return <Navigate to={`/legal/${legalAliases[doc]}`} replace />;
  const page = legalDocs[doc];
  const allPolicies = <ButtonLink to="/legal" variant="secondary" size="sm">All policies</ButtonLink>;
  if (!page) return inApp ? <EmptyState title="Page not found" action={allPolicies} /> : <Container className="py-12"><EmptyState title="Page not found" action={allPolicies} /></Container>;
  return (
    <PageFrame eyebrow="Legal" title={page.title} summary={page.summary}>
      {page.draft && (
        <Notice kind="warn" title="Not yet in force" className="mb-8">
          This policy takes effect once the details of the person who runs DrieNova are published on this page.
        </Notice>
      )}
      <p className="mb-8 text-sm text-muted">Last updated {formatDate(`${LEGAL_UPDATED}T00:00:00+08:00`)}</p>
      <Sections page={page} />
      <MoreLinks current={`/legal/${doc}`} />
    </PageFrame>
  );
}

/** /legal: every policy in one list. */
export function LegalIndexPage() {
  return (
    <PageFrame eyebrow="Legal" title="Policies" summary="The rules for using DrieNova, how payments and refunds work, and how we handle your data.">
      <ul className="divide-y divide-line border-y border-line">
        {legalNav.map((n) => ({ ...n, page: legalDocs[n.doc] })).filter((n): n is typeof n & { page: LegalDoc } => !!n.page).map((n) => (
          <li key={n.doc}>
            <Link to={`/legal/${n.doc}`} className="nudge-arrow flex items-center justify-between gap-4 py-4 hover:text-accent-text">
              <span>
                <span className="block font-medium">{n.page.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{n.page.summary}</span>
              </span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <section aria-labelledby="changes-title" className="mt-12">
        <h2 id="changes-title" className="font-display text-xl font-semibold">Changes</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {LEGAL_CHANGES.map((c) => (
            <li key={c.date} className="grid gap-1 py-4 sm:grid-cols-[8rem_1fr] sm:gap-6">
              <span className="text-sm text-muted">{formatDate(`${c.date}T00:00:00+08:00`)}</span>
              <span className="text-sm leading-relaxed">{c.change}</span>
            </li>
          ))}
        </ul>
      </section>
      <MoreLinks current="/legal" />
    </PageFrame>
  );
}

export function InfoPage({ page: key }: { page: keyof typeof infoDocs }) {
  const page = infoDocs[key];
  return (
    <PageFrame eyebrow="DrieNova" title={page.title} summary={page.summary}>
      <Sections page={page} />
      <MoreLinks current={`/${key}`} />
    </PageFrame>
  );
}

export function FaqPage() {
  return (
    <PageFrame eyebrow="DrieNova" title="Frequently asked questions" summary="Membership, payments, refunds and support, in short answers. The policies have the full details.">
      <FaqList items={FAQS} />
      <MoreLinks current="/faq" />
    </PageFrame>
  );
}
