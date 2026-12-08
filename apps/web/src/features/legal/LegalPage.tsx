import { useContext } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { AppShellContext, EmptyState, Notice, PageHeader } from '@/components/ui/misc';
import { Container } from '@/layouts/Layouts';
import { LEGAL_UPDATED, legalAliases, legalDocs, legalNav } from './content';

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export function LegalPage() {
  const inApp = useContext(AppShellContext);
  const { doc = 'terms' } = useParams();
  if (legalAliases[doc]) return <Navigate to={`/legal/${legalAliases[doc]}`} replace />;
  const page = legalDocs[doc];
  if (!page) return inApp ? <EmptyState title="Page not found" /> : <Container className="py-12"><EmptyState title="Page not found" /></Container>;

  const body = (
    <div className={inApp ? 'max-w-3xl pb-8' : ''}>
      {page.draft && (
        <Notice kind="warn" title="Draft" className="mb-8">
          This document is a draft pending review by a Philippine lawyer. It is not yet in force.
        </Notice>
      )}
      <p className="mb-8 text-sm text-muted">Last updated {LEGAL_UPDATED}</p>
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
      <nav aria-label="Other policies" className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-6 text-sm">
        {legalNav.filter((n) => n.doc !== doc).map((n) => (
          <Link key={n.doc} to={`/legal/${n.doc}`} className="text-muted hover:text-ink">{n.label}</Link>
        ))}
      </nav>
    </div>
  );

  if (inApp) {
    return (
      <>
        <PageHeader eyebrow="Legal" title={page.title}>{page.summary}</PageHeader>
        {body}
      </>
    );
  }
  return (
    <Container className="max-w-3xl py-12">
      <PageHeader eyebrow="Legal" title={page.title}>{page.summary}</PageHeader>
      {body}
    </Container>
  );
}
