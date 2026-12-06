/**
 * The mentor, as shown on the landing page. Fill these in; the section adapts while they are empty
 * (no name: it shows the principles only; no photo: it shows initials).
 *
 * Keep the bio factual and education-focused. Do not add performance claims (returns, win rates,
 * profit screenshots): see docs/legal/compliance-assessment.md §4.
 */
export const MENTOR: {
  name: string | null;
  role: string;
  /** Path under apps/web/public, e.g. '/mentor.jpg' (square, at least 480×480). */
  photo: string | null;
  bio: string[];
} = {
  name: null,
  role: 'Founder and mentor',
  photo: null,
  bio: [],
};

export const PRINCIPLES: { title: string; body: string }[] = [
  { title: 'Risk first', body: 'Every idea starts with where it is wrong, and how much that would cost.' },
  { title: 'Show every outcome', body: 'The journal keeps wins and losses alike. Nothing is deleted after the fact.' },
  { title: 'No hype, no signals', body: 'You learn to read the market yourself. There is nothing to copy and no promised return.' },
  { title: 'Small by design', body: 'Membership is by invitation, so the community stays focused and the mentor stays reachable.' },
];
