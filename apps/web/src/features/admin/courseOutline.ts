/** The order of a course without its introduction, which is always first and cannot move. */
export type Outline = { id: string; lessons: string[] }[];

const swap = <T,>(list: T[], a: number, b: number) => list.map((item, i) => (i === a ? list[b]! : i === b ? list[a]! : item));

/** The outline with one chapter moved up (-1) or down (1), or null when it is already at the end. */
export function moveChapter(outline: Outline, id: string, by: -1 | 1): Outline | null {
  const from = outline.findIndex((ch) => ch.id === id);
  return from < 0 || !outline[from + by] ? null : swap(outline, from, from + by);
}

/** The same for a lesson. Past the first or last lesson of a chapter it goes into the next chapter. */
export function moveLesson(outline: Outline, id: string, by: -1 | 1): Outline | null {
  const from = outline.findIndex((ch) => ch.lessons.includes(id));
  if (from < 0) return null;
  const { lessons } = outline[from]!;
  const at = lessons.indexOf(id);
  if (lessons[at + by]) return outline.map((ch, i) => (i === from ? { ...ch, lessons: swap(lessons, at, at + by) } : ch));
  if (!outline[from + by]) return null;
  return outline.map((ch, i) => i === from ? { ...ch, lessons: lessons.filter((l) => l !== id) }
    : i === from + by ? { ...ch, lessons: by === 1 ? [id, ...ch.lessons] : [...ch.lessons, id] } : ch);
}

/** Move just this lesson into the destination chapter at the chosen overall position. */
export function placeLesson(outline: Outline, id: string, target: string): Outline | null {
  const ids = outline.flatMap((ch) => ch.lessons);
  const from = ids.indexOf(id);
  const to = ids.indexOf(target);
  if (from < 0 || to < 0 || from === to) return null;
  return outline.map((ch) => {
    const lessons = ch.lessons.filter((item) => item !== id);
    const at = lessons.indexOf(target);
    if (at !== -1) lessons.splice(at + (from < to ? 1 : 0), 0, id);
    return { ...ch, lessons };
  });
}

/** "01_what-is-risk.mp4" becomes "What is risk": a starting point for the title. */
export function titleFromFile(name: string): string {
  const text = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/^\s*\d+[.)]?\s+/, '').trim().slice(0, 120);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const messages: Record<string, string> = {
  intro_exists: 'This course already has an introduction. Open it and replace its video instead.',
  outline_changed: 'The course changed since you opened this page. The list is now up to date, so try again.',
  video_missing: 'That video has no file. Choose another one.',
  chapter_not_found: 'That chapter no longer exists. Refresh the page.',
  course_not_found: 'That course no longer exists.',
  title_invalid: 'Write a title of 1 to 120 characters.',
};
/** A plain explanation for the course editor's own error codes, or null for any other error. */
export function courseError(error: unknown): string | null {
  const text = String((error as { message?: unknown } | null)?.message ?? '');
  return Object.entries(messages).find(([code]) => text.includes(code))?.[1] ?? null;
}
