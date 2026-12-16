import { Gauge, Keyboard, Maximize, Minimize, RotateCcw, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode, type RefObject } from 'react';
import { cn } from '@/lib/cn';
import { PLAYBACK_SPEEDS, savePlaybackSpeed, type PlaybackSpeed } from './lessonNotes';

type IosVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * Full screen for the whole player "stage" (video + controls bar), so speed, skip and
 * shortcut controls stay usable. iPhone Safari cannot full-screen an element, so it falls
 * back to the native video full screen there.
 */
export function useStageFullscreen(
  stageRef: RefObject<HTMLElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setIsFullscreen(!!stageRef.current && document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [stageRef]);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    const stage = stageRef.current;
    if (stage?.requestFullscreen) void stage.requestFullscreen().catch(() => {});
    else (videoRef.current as IosVideo | null)?.webkitEnterFullscreen?.();
  }, [stageRef, videoRef]);

  return { isFullscreen, toggle };
}

/**
 * Keyboard shortcuts for lesson & library video players:
 * Space/K play/pause · J/L ±10s · [/] playback speed · M mute · F full screen (whole stage when given).
 */
export function useVideoShortcuts(
  videoRef: RefObject<HTMLVideoElement | null>,
  speed: PlaybackSpeed,
  onSpeed: (next: PlaybackSpeed) => void,
  enabled = true,
  toggleFullscreen?: () => void,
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
        if (toggleFullscreen) toggleFullscreen();
        else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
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
  }, [videoRef, speed, onSpeed, enabled, toggleFullscreen]);
}

const BAR_BUTTON =
  'inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-line bg-surface px-2 text-xs text-muted transition-colors hover:text-ink pointer-coarse:min-h-9';
const KBD = 'rounded border border-line bg-surface px-1 font-mono text-[10px] text-ink';

/**
 * Shows the shortcut for one control, only while that control is hovered (fine pointers)
 * or focused from the keyboard. The button itself carries `aria-keyshortcuts`.
 */
function KeyHint({ label, keys, end, children }: { label: string; keys: string[]; end?: boolean; children: ReactNode }) {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute bottom-full z-10 mb-1.5 flex items-center gap-1 whitespace-nowrap rounded-md border border-line bg-surface px-1.5 py-1 text-[11px] text-muted opacity-0 shadow-sm transition-opacity duration-(--dur-fast) ease-(--ease-out) group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100 motion-reduce:transition-none',
          // The last control sits at the screen edge in full screen: anchor its hint to the right.
          end ? 'right-0' : 'left-1/2 -translate-x-1/2',
        )}
      >
        {label}
        {keys.map((k) => <kbd key={k} className={KBD}>{k}</kbd>)}
      </span>
    </span>
  );
}

export function VideoControlsBar({
  videoRef,
  speed,
  onSpeed,
  fullscreen,
  className,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  speed: PlaybackSpeed;
  onSpeed: (next: PlaybackSpeed) => void;
  /** From `useStageFullscreen`; adds the full-screen button. */
  fullscreen?: { isFullscreen: boolean; toggle: () => void };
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
    <div className={cn('video-stage-bar mt-2.5 rounded-lg border border-line bg-surface-2/35 px-3 py-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <Gauge aria-hidden className="size-3.5" />
            <span className="sr-only sm:not-sr-only">Speed</span>
          </span>
          <KeyHint label="Slower / faster" keys={['[', ']']}>
          <div role="group" aria-label="Playback speed" className="inline-flex flex-wrap items-center gap-1">
            {PLAYBACK_SPEEDS.map((rate) => {
              const active = speed === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={active}
                  aria-keyshortcuts="[ ]"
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
          </KeyHint>
        </div>

        <div className="flex items-center gap-1.5">
          <KeyHint label="Back 10s" keys={['J']}>
            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              aria-keyshortcuts="J"
              className={BAR_BUTTON}
            >
              <RotateCcw aria-hidden className="size-3" />
              <span>10s</span>
            </button>
          </KeyHint>
          <KeyHint label="Forward 10s" keys={['L']}>
            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              aria-keyshortcuts="L"
              className={BAR_BUTTON}
            >
              <span>10s</span>
              <RotateCw aria-hidden className="size-3" />
            </button>
          </KeyHint>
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
          {fullscreen && (
            <KeyHint end label={fullscreen.isFullscreen ? 'Exit full screen' : 'Full screen'} keys={fullscreen.isFullscreen ? ['F', 'Esc'] : ['F']}>
              <button
                type="button"
                onClick={fullscreen.toggle}
                aria-label={fullscreen.isFullscreen ? 'Exit full screen' : 'Full screen'}
                aria-keyshortcuts="F"
                className={BAR_BUTTON}
              >
                {fullscreen.isFullscreen ? <Minimize aria-hidden className="size-3.5" /> : <Maximize aria-hidden className="size-3.5" />}
              </button>
            </KeyHint>
          )}
        </div>
      </div>

      {showLegend && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line/70 pt-2 text-xs text-muted">
          <span><kbd className={KBD}>Space</kbd> / <kbd className={KBD}>K</kbd> Play/pause</span>
          <span><kbd className={KBD}>J</kbd> / <kbd className={KBD}>L</kbd> −10s / +10s</span>
          <span><kbd className={KBD}>[</kbd> / <kbd className={KBD}>]</kbd> Speed</span>
          <span><kbd className={KBD}>M</kbd> Mute</span>
          <span><kbd className={KBD}>F</kbd> Full screen</span>
          <span><kbd className={KBD}>Esc</kbd> Leave full screen</span>
        </div>
      )}
    </div>
  );
}
