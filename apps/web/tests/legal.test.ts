import { describe, expect, it } from 'vitest';
import { businessInfo, companyNav, infoDocs, legalAliases, legalDocs, legalNav, OPERATOR, type LegalDoc } from '@/features/legal/content';
import { FAQS } from '@/features/legal/faqs';

const text = (d: LegalDoc) => d.sections.flatMap((s) => [s.heading, ...(s.paragraphs ?? []), ...(s.list ?? []), ...(s.after ?? [])]).join('\n');
const allPages = { ...legalDocs, ...infoDocs };
const routes = new Set([...Object.keys(legalDocs).map((d) => `/legal/${d}`), '/legal', '/about', '/contact', '/faq']);

describe('public policies', () => {
  it('lists every policy in the navigation, and only real ones', () => {
    expect(legalNav.map((n) => n.doc).sort()).toEqual(Object.keys(legalDocs).sort());
    for (const target of Object.values(legalAliases)) expect(legalDocs[target]).toBeDefined();
  });

  it('stays a draft until a lawyer has reviewed it', () => {
    for (const [doc, page] of Object.entries(legalDocs)) expect(page.draft, doc).toBe(true);
  });

  it('links only to pages that exist', () => {
    for (const f of FAQS) if (f.link) expect(routes.has(f.link.to), f.link.to).toBe(true);
    for (const n of companyNav) expect(routes.has(n.to), n.to).toBe(true);
  });

  it('uses DrieNova as the only public identity: the operator name appears only where the law needs it', () => {
    const allowed = new Set([text({ title: '', summary: '', draft: false, sections: [businessInfo] })]);
    for (const [key, page] of Object.entries(allPages)) {
      for (const sec of page.sections) {
        const body = text({ title: '', summary: '', draft: false, sections: [sec] });
        if (!body.includes(OPERATOR.name)) continue;
        const ok = allowed.has(body) || (key === 'privacy' && sec.heading === 'Who is responsible');
        expect(ok, `${key} › ${sec.heading}`).toBe(true);
      }
    }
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
