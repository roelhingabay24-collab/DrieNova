/**
 * The instructor, as shown on the landing page. Fill these in; the section adapts while they are empty
 * (no name: it shows the principles only; no photo: it shows initials).
 *
 * Keep the bio factual and education-focused. Do not add performance claims (returns, win rates,
 * profit screenshots): see docs/legal/compliance-assessment.md §4.
 */
export const MENTOR: {
  name: string | null;
  role: string;
  /** Path under apps/web/public, e.g. '/instructor.jpg' (square, at least 480×480). */
  photo: string | null;
  bio: string[];
} = {
  name: null,
  role: 'Founder and instructor',
  photo: null,
  bio: [],
};

export const PRINCIPLES: { title: string; body: string }[] = [
  { title: 'Risk first', body: 'Every idea starts with where it is wrong, and how much that would cost.' },
  { title: 'Plan before you trade', body: 'Every lesson writes the plan first: the entry, the stop and the reason, before any order.' },
  { title: 'No hype, no signals', body: 'You learn to read the market yourself. There is nothing to copy and no promised return.' },
  { title: 'One idea per lesson', body: 'Short recorded tutorials, each with one concept and one chart, so you can rewatch exactly what you need.' },
];
