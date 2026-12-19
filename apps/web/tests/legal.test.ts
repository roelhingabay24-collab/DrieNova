import { describe, expect, it } from 'vitest';
import { businessInfo, companyNav, infoDocs, legalAliases, legalDocs, legalNav, OPERATOR, OPERATOR_COMPLETE, type LegalDoc } from '@/features/legal/content';
import { FAQS } from '@/features/legal/faqs';

const text = (d: LegalDoc) => d.sections.flatMap((s) => [s.heading, ...(s.paragraphs ?? []), ...(s.list ?? []), ...(s.after ?? [])]).join('\n');
const allPages = { ...legalDocs, ...infoDocs };
const routes = new Set([...Object.keys(legalDocs).map((d) => `/legal/${d}`), '/legal', '/about', '/contact', '/faq']);

describe('public policies', () => {
  it('lists every policy in the navigation, and only real ones', () => {
    expect(legalNav.map((n) => n.doc).sort()).toEqual(Object.keys(legalDocs).sort());
    for (const target of Object.values(legalAliases)) expect(legalDocs[target]).toBeDefined();
  });

  it('comes into force only when the operator details are complete (owner decision 2026-12-19)', () => {
    for (const [doc, page] of Object.entries(legalDocs)) expect(page.draft, doc).toBe(!OPERATOR_COMPLETE);
  });

  it('describes tutorials only: no coaching, mentorship, community or journal wording (owner decision 2026-12-19)', () => {
    const corpus = [...Object.values(allPages).flatMap((d) => [d.title, d.summary, text(d)]), ...FAQS.map((f) => `${f.q} ${f.a}`)].join('\n');
    expect(corpus).not.toMatch(/coach|mentor|communit|journal/i); // journal removed too (owner, 2026-12-19)
    expect(corpus).not.toMatch(/invoice/i); // no invoices are issued in the app (owner, 2026-12-19)
  });

  it('links only to pages that exist', () => {
    for (const f of FAQS) if (f.link) expect(routes.has(f.link.to), f.link.to).toBe(true);
    for (const n of companyNav) expect(routes.has(n.to), n.to).toBe(true);
  });

  it('publishes no personal name or address, only DrieNova and one contact email (owner decision 2026-12-19)', () => {
    expect(Object.keys(OPERATOR).sort()).toEqual(['brand', 'email']);
    const corpus = Object.values(allPages).map(text).join('\n');
    expect(corpus).not.toMatch(/legal name|Address:|Data Protection Officer:|\[City\]/);
    expect(text({ title: '', summary: '', draft: false, sections: [businessInfo] })).toMatch(/run by an individual/);
    // No location of the person who runs it (owner, 2026-12-19).
    expect(text({ title: '', summary: '', draft: false, sections: [businessInfo] })).not.toMatch(/Philippines|located|based in/);
    expect(infoDocs.about.summary).not.toMatch(/Philippines/);
  });

  it('makes no social-handle references or misleading promises', () => {
    const corpus = [...Object.values(allPages).map(text), ...FAQS.map((f) => `${f.q} ${f.a}`)].join('\n');
    expect(corpus).not.toMatch(/(^|\s)@[a-z0-9_.]{3,}/i);
    expect(corpus).not.toMatch(/yours to keep|lifetime access|risk[- ]free|we guarantee|guaranteed (win|success)/i);
  });

  it('keeps the FAQ in line with the policies on renewal and course access', () => {
    const faq = FAQS.map((f) => f.a).join('\n');
    expect(faq).toMatch(/Nothing renews or is deducted automatically/);
    expect(text(legalDocs.membership!)).toMatch(/new period starts when the current one ends/);
    expect(faq).toMatch(/no end date/);
    expect(text(legalDocs.membership!)).toMatch(/no end date/);
  });
});
