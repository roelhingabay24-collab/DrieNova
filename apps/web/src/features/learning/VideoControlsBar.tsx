import { Gauge, Keyboard, RotateCcw, RotateCw } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { cn } from '@/lib/cn';
import { PLAYBACK_SPEEDS, savePlaybackSpeed, type PlaybackSpeed } from './lessonNotes';

/**
 * Keyboard shortcuts for lesson & library video players:
 * Space/K play/pause · J/L ±10s · [/] playback speed · M mute · F fullscreen.
 */
export function useVideoShortcuts(
  videoRef: RefObject<HTMLVideoElement | null>,
  speed: PlaybackSpeed,
  onSpeed: (next: PlaybackSpeed) => void,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const el = videoRef.current;
      if (!el) return;

      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        if (key === ' ' && target?.closest('button, a')) return;
        e.preventDefault();
        if (el.paused) void el.play().catch(() => {});
        else el.pause();
      } else if (key === 'j') {
        e.preventDefault();
        el.currentTime = Math.max(0, el.currentTime - 10);
      } else if (key === 'l') {
        e.preventDefault();
        const cap = Number.isFinite(el.duration) ? el.duration : el.currentTime + 10;
        el.currentTime = Math.min(cap, el.currentTime + 10);
      } else if (key === 'm') {
        e.preventDefault();
        el.muted = !el.muted;
      } else if (key === 'f') {
        e.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        else void el.requestFullscreen?.().catch(() => {});
      } else if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const idx = PLAYBACK_SPEEDS.indexOf(speed);
        const nextIdx = e.key === '[' ? Math.max(0, idx - 1) : Math.min(PLAYBACK_SPEEDS.length - 1, idx + 1);
        const next = PLAYBACK_SPEEDS[nextIdx]!;
        if (next !== speed) {
          onSpeed(next);
          savePlaybackSpeed(next);
          el.playbackRate = next;
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [videoRef, speed, onSpeed, enabled]);
}

export function VideoControlsBar({
  videoRef,
  speed,
  onSpeed,
  className,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  speed: PlaybackSpeed;
  onSpeed: (next: PlaybackSpeed) => void;
  className?: string;
}) {
  const [showLegend, setShowLegend] = useState(false);

  function chooseSpeed(next: PlaybackSpeed) {
    onSpeed(next);
    savePlaybackSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  }

  function seekBy(delta: number) {
    const el = videoRef.current;
    if (!el) return;
    const cap = Number.isFinite(el.duration) ? el.duration : el.currentTime + Math.max(0, delta);
    el.currentTime = Math.max(0, Math.min(cap, el.currentTime + delta));
  }

  return (
    <div className={cn('mt-2.5 rounded-lg border border-line bg-surface-2/35 px-3 py-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <Gauge aria-hidden className="size-3.5" />
            <span className="sr-only sm:not-sr-only">Speed</span>
          </span>
          <div role="group" aria-label="Playback speed" className="inline-flex flex-wrap items-center gap-1">
            {PLAYBACK_SPEEDS.map((rate) => {
              const active = speed === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseSpeed(rate)}
                  className={cn(
                    'min-h-7 cursor-pointer rounded-md border px-2 font-mono text-xs tabular transition-colors pointer-coarse:min-h-9',
                    active
                      ? 'border-accent/40 bg-accent-soft font-semibold text-accent-text'
                      : 'border-transparent text-muted hover:border-line hover:bg-surface hover:text-ink',
                  )}
                >
                  {rate}×
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => seekBy(-10)}
            aria-label="Rewind 10 seconds"
            className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-line bg-surface px-2 text-xs text-muted transition-colors hover:text-ink pointer-coarse:min-h-9"
          >
            <RotateCcw aria-hidden className="size-3" />
            <span>10s</span>
          </button>
          <button
            type="button"
            onClick={() => seekBy(10)}
            aria-label="Forward 10 seconds"
            className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-line bg-surface px-2 text-xs text-muted transition-colors hover:text-ink pointer-coarse:min-h-9"
          >
            <span>10s</span>
            <RotateCw aria-hidden className="size-3" />
          </button>
          <button
            type="button"
            aria-expanded={showLegend}
            onClick={() => setShowLegend((v) => !v)}
            className={cn(
              'hidden min-h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs transition-colors sm:inline-flex',
              showLegend ? 'border-accent/40 bg-accent-soft text-accent-text' : 'border-line bg-surface text-muted hover:text-ink',
            )}
          >
            <Keyboard aria-hidden className="size-3.5" />
            Shortcuts
          </button>
        </div>
      </div>

      {showLegend && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line/70 pt-2 text-xs text-muted">
          <span><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">Space</kbd> / <kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">K</kbd> Play/pause</span>
          <span><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">J</kbd> / <kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">L</kbd> −10s / +10s</span>
          <span><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">[</kbd> / <kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">]</kbd> Speed</span>
          <span><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">M</kbd> Mute</span>
          <span><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink">F</kbd> Fullscreen</span>
        </div>
      )}
    </div>
  );
}
