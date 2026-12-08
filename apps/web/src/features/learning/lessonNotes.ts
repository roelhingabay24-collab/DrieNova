export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export const MAX_LESSON_NOTES = 50;
export const MAX_NOTE_LENGTH = 500;

export interface LessonNote {
  id: string;
  seconds: number;
  text: string;
  createdAt: string;
}

const SPEED_KEY = 'drienova-playback-speed';

export function notesStorageKey(userId: string | null, lessonId: string) {
  return `drienova-lesson-notes:${userId || 'anon'}:${lessonId}`;
}

/** Formats seconds as MM:SS or H:MM:SS for lesson note chips. */
export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function loadPlaybackSpeed(): PlaybackSpeed {
  try {
    const raw = Number(window.localStorage.getItem(SPEED_KEY));
    if (PLAYBACK_SPEEDS.includes(raw as PlaybackSpeed)) return raw as PlaybackSpeed;
  } catch {
    // Ignore restricted storage
  }
  return 1;
}

export function savePlaybackSpeed(speed: PlaybackSpeed): void {
  try {
    window.localStorage.setItem(SPEED_KEY, String(speed));
  } catch {
    // Ignore restricted storage
  }
}

export function loadLessonNotes(userId: string | null, lessonId: string): LessonNote[] {
  try {
    const raw = window.localStorage.getItem(notesStorageKey(userId, lessonId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: LessonNote[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : null;
      const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, MAX_NOTE_LENGTH) : '';
      const seconds = typeof rec.seconds === 'number' && Number.isFinite(rec.seconds) && rec.seconds >= 0 ? Math.floor(rec.seconds) : 0;
      if (!id || !text) continue;
      valid.push({
        id,
        seconds,
        text,
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      });
      if (valid.length >= MAX_LESSON_NOTES) break;
    }
    return valid.sort((a, b) => a.seconds - b.seconds || a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export function saveLessonNotes(userId: string | null, lessonId: string, notes: LessonNote[]): boolean {
  try {
    const ordered = [...notes]
      .sort((a, b) => a.seconds - b.seconds || a.createdAt.localeCompare(b.createdAt))
      .slice(0, MAX_LESSON_NOTES);
    window.localStorage.setItem(notesStorageKey(userId, lessonId), JSON.stringify(ordered));
    return true;
  } catch {
    return false;
  }
}
