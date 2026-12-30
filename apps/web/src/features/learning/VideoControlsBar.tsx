import { Check, Keyboard, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { cn } from '@/lib/cn';
import { formatTimestamp, PLAYBACK_SPEEDS, savePlaybackSpeed, type PlaybackSpeed } from './lessonNotes';

type LockableOrientation = ScreenOrientation & { lock?: (to: 'landscape') => Promise<void> };
type IosVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * Full screen for the whole player "stage" (video + the controls on it), so speed, skip and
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
    if (stage?.requestFullscreen) {
      // Phones turn sideways for the film where the browser allows it (Android); elsewhere this is refused quietly.
      void stage.requestFullscreen()
        .then(() => (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape'))
        .catch(() => {});
    }
    else (videoRef.current as IosVideo | null)?.webkitEnterFullscreen?.();
  }, [stageRef, videoRef]);

  return { isFullscreen, toggle };
}

/** Moves by `delta` seconds, never past either end. */
export function seekBy(el: HTMLVideoElement, delta: number) {
  const cap = Number.isFinite(el.duration) ? el.duration : el.currentTime + Math.max(0, delta);
  el.currentTime = Math.max(0, Math.min(cap, el.currentTime + delta));
}

/**
 * Keyboard shortcuts for lesson & library video players:
 * Space/K play/pause · J/L ±10s · ←/→ ±5s · [/] playback speed · M mute · F full screen (whole stage when given).
 */
export function useVideoShortcuts(
  videoRef: RefObject<HTMLVideoElement | null>,
  speed: PlaybackSpeed,
  onSpeed: (next: PlaybackSpeed) => void,
  enabled = true,
  toggleFullscreen?: () => void,
  /** Told about each jump, so the player can show it. */
  onSkip?: (delta: number) => void,
) {
  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = videoRef.current;
      if (!el) return;
      // An open dialog owns the keyboard, unless the video is playing inside it (the admin previews).
      const dialogs = document.querySelectorAll('dialog[open]');
      if (dialogs.length && !dialogs[dialogs.length - 1]!.contains(el)) return;
      const target = e.target as HTMLElement | null;
      // The timeline and volume sliders keep the letter shortcuts; only typing fields block them.
      if (target?.closest('input:not([type="range"]), textarea, select, [contenteditable="true"]')) return;
      const skip = (delta: number) => { seekBy(el, delta); onSkip?.(delta); };

      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        if (key === ' ' && target?.closest('button, a')) return;
        e.preventDefault();
        if (el.paused) void el.play().catch(() => {});
        else el.pause();
      } else if (key === 'j' || key === 'l') {
        e.preventDefault();
        skip(key === 'j' ? -10 : 10);
      } else if ((key === 'arrowleft' || key === 'arrowright') && !target?.closest('input, [role="tablist"], [role="radiogroup"]')) {
        e.preventDefault();
        skip(key === 'arrowleft' ? -5 : 5);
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
  }, [videoRef, speed, onSpeed, enabled, toggleFullscreen, onSkip]);
}

const ICON_BUTTON =
  'inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-white pointer-coarse:size-11';
const PANEL = 'motion-pop absolute right-0 bottom-full mb-2 rounded-xl border border-white/15 bg-[#0b0d11]/95 p-1.5 text-white shadow-2xl';
const KBD = 'rounded border border-white/25 bg-white/10 px-1 font-mono text-[10px] text-white';

/**
 * Shows the shortcut for one control, only while that control is hovered (fine pointers)
 * or focused from the keyboard. The button itself carries `aria-keyshortcuts`.
 */
function KeyHint({ label, keys, align = 'center', children }: { label: string; keys: string[]; align?: 'start' | 'center' | 'end'; children: ReactNode }) {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute bottom-full z-10 mb-2 flex items-center gap-1 whitespace-nowrap rounded-md bg-[#0b0d11]/95 px-2 py-1 text-xs text-white opacity-0 transition-opacity duration-(--dur-fast) ease-(--ease-out) group-has-aria-expanded/tip:hidden group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100 motion-reduce:transition-none pointer-coarse:hidden',
          // Controls at either end sit at the edge of the picture: anchor their hints inwards.
          align === 'end' ? 'right-0' : align === 'start' ? 'left-0' : 'left-1/2 -translate-x-1/2',
        )}
      >
        {label}
        {keys.map((k) => <kbd key={k} className={KBD}>{k}</kbd>)}
      </span>
    </span>
  );
}

function SkipButton({ delta, onSkip, className, big }: { delta: -10 | 10; onSkip: (delta: number) => void; className?: string; big?: boolean }) {
  const Icon = delta < 0 ? RotateCcw : RotateCw;
  return (
    <button type="button" onClick={() => onSkip(delta)} aria-label={delta < 0 ? 'Rewind 10 seconds' : 'Forward 10 seconds'} aria-keyshortcuts={delta < 0 ? 'J' : 'L'}
      className={cn(ICON_BUTTON, 'relative', big && 'size-13 bg-black/45 pointer-coarse:size-13', className)}>
      <Icon aria-hidden strokeWidth={1.6} className={big ? 'size-8' : 'size-6.5'} />
      <span aria-hidden className={cn('absolute font-semibold tabular', big ? 'text-[10px]' : 'text-[8px]')}>10</span>
    </button>
  );
}

export type PlayerState = { playing: boolean; time: number; duration: number; buffered: number; volume: number; muted: boolean };
export type PlayerPanel = 'speed' | 'keys' | null;

/** The controls that lie on the picture: timeline, transport, volume, speed, next and full screen. */
export function VideoControlsBar({ videoRef, state, speed, onSpeed, onSkip, onTogglePlay, fullscreen, panel, onPanel, next }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  state: PlayerState;
  speed: PlaybackSpeed;
  onSpeed: (next: PlaybackSpeed) => void;
  onSkip: (delta: number) => void;
  onTogglePlay: () => void;
  /** From `useStageFullscreen`. */
  fullscreen: { isFullscreen: boolean; toggle: () => void };
  /** Which small panel is open; the player keeps the controls on screen meanwhile. */
  panel: PlayerPanel;
  onPanel: (panel: PlayerPanel) => void;
  next?: { title: string; go: () => void };
}) {
  const [hover, setHover] = useState<{ x: number; seconds: number } | null>(null);
  const { playing, time, duration, buffered, muted } = state;
  const volume = muted ? 0 : state.volume;
  const VolumeIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const part = (n: number) => `${duration > 0 ? Math.min(100, (n / duration) * 100) : 0}%`;
  const PlayIcon = playing ? Pause : Play;

  function chooseSpeed(to: PlaybackSpeed) {
    onSpeed(to);
    savePlaybackSpeed(to);
    if (videoRef.current) videoRef.current.playbackRate = to;
    onPanel(null);
  }
  function chooseVolume(to: number) {
    const el = videoRef.current;
    if (!el) return;
    el.volume = to;
    el.muted = to === 0;
  }

  return (
    <>
      {/* Phones and narrow players: large transport buttons in the middle of the picture, within thumb reach. */}
      <div data-controls className="absolute top-1/2 left-1/2 flex -translate-1/2 items-center gap-7 @xl:hidden">
        <SkipButton big delta={-10} onSkip={onSkip} />
        <button type="button" onClick={onTogglePlay} aria-label={playing ? 'Pause' : 'Play'} aria-keyshortcuts="K"
          className="inline-flex size-16 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white focus-visible:outline-white">
          <PlayIcon aria-hidden className={cn('size-8 fill-current', !playing && 'translate-x-0.5')} />
        </button>
        <SkipButton big delta={10} onSkip={onSkip} />
      </div>

      <div data-controls className="absolute inset-x-0 bottom-0 px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] @xl:px-4 @xl:pb-3">
        <div className="group/line relative mx-2 flex items-center"
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || !duration) return;
            const box = e.currentTarget.getBoundingClientRect();
            const x = Math.max(0, Math.min(box.width, e.clientX - box.left));
            setHover({ x: (x / box.width) * 100, seconds: (x / box.width) * duration });
          }}
          onPointerLeave={() => setHover(null)}>
          <input type="range" aria-label="Seek" min={0} max={duration || 0} step="any" value={Math.min(time, duration || 0)} disabled={!duration}
            aria-valuetext={`${formatTimestamp(time)} of ${formatTimestamp(duration)}`}
            onChange={(e) => { if (videoRef.current) videoRef.current.currentTime = Number(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              onSkip(e.key === 'ArrowLeft' ? -5 : 5);
            }}
            className="player-range player-line w-full" style={{ '--played': part(time), '--loaded': part(buffered) } as CSSProperties} />
          {hover && (
            <span aria-hidden className="pointer-events-none absolute bottom-full -translate-x-1/2 rounded-md bg-[#0b0d11]/95 px-2 py-1 font-mono text-xs text-white tabular" style={{ left: `clamp(1.5rem, ${hover.x}%, 100% - 1.5rem)` }}>
              {formatTimestamp(hover.seconds)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 @xl:gap-1">
          <span className="hidden @xl:contents">
            <KeyHint align="start" label={playing ? 'Pause' : 'Play'} keys={['K']}>
              <button type="button" onClick={onTogglePlay} aria-label={playing ? 'Pause' : 'Play'} aria-keyshortcuts="K" className={ICON_BUTTON}>
                <PlayIcon aria-hidden className="size-6 fill-current" />
              </button>
            </KeyHint>
            <KeyHint label="Back 10s" keys={['J']}><SkipButton delta={-10} onSkip={onSkip} /></KeyHint>
            <KeyHint label="Forward 10s" keys={['L']}><SkipButton delta={10} onSkip={onSkip} /></KeyHint>
          </span>
          <span className="group/vol flex items-center">
            <KeyHint align="start" label={muted ? 'Unmute' : 'Mute'} keys={['M']}>
              <button type="button" aria-label={muted ? 'Unmute' : 'Mute'} aria-keyshortcuts="M" className={ICON_BUTTON}
                onClick={() => { const el = videoRef.current; if (el) { el.muted = !el.muted; if (!el.muted && el.volume === 0) el.volume = 0.5; } }}>
                <VolumeIcon aria-hidden className="size-5.5" />
              </button>
            </KeyHint>
            {/* Phones set the volume with their own buttons. */}
            <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={volume} aria-valuetext={`${Math.round(volume * 100)}%`}
              onChange={(e) => chooseVolume(Number(e.target.value))}
              className="player-range w-0 opacity-0 transition-[width,opacity] duration-(--dur-base) group-hover/vol:mx-1.5 group-hover/vol:w-20 group-hover/vol:opacity-100 focus-visible:mx-1.5 focus-visible:w-20 focus-visible:opacity-100 motion-reduce:transition-none pointer-coarse:hidden"
              style={{ '--played': `${volume * 100}%`, '--loaded': '0%' } as CSSProperties} />
          </span>
          <span className="px-1.5 text-[13px] whitespace-nowrap text-white tabular">
            {formatTimestamp(time)} <span className="text-white/70">/ {formatTimestamp(duration)}</span>
          </span>

          <div className="relative ml-auto flex items-center gap-0.5 @xl:gap-1"
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || !panel) return;
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
              onPanel(null);
            }}>
            {next && (
              <KeyHint label={next.title} keys={[]}>
                <button type="button" onClick={next.go} aria-label={`Next lesson: ${next.title}`} className={ICON_BUTTON}><SkipForward aria-hidden className="size-5.5" /></button>
              </KeyHint>
            )}
            <KeyHint label="Speed" keys={['[', ']']}>
              <button type="button" aria-label={`Speed: ${speed}×`} aria-expanded={panel === 'speed'} aria-keyshortcuts="[ ]" onClick={() => onPanel(panel === 'speed' ? null : 'speed')}
                className={cn(ICON_BUTTON, 'w-auto min-w-10 px-2 text-sm font-semibold tabular pointer-coarse:w-auto', panel === 'speed' && 'bg-white/15')}>
                {speed}×
              </button>
            </KeyHint>
            <span className="hidden @xl:contents">
              <span className="contents pointer-coarse:hidden">
                <button type="button" aria-label="Shortcuts" aria-expanded={panel === 'keys'} onClick={() => onPanel(panel === 'keys' ? null : 'keys')}
                  className={cn(ICON_BUTTON, 'pointer-coarse:hidden', panel === 'keys' && 'bg-white/15')}>
                  <Keyboard aria-hidden className="size-5.5" />
                </button>
              </span>
            </span>
            <KeyHint align="end" label={fullscreen.isFullscreen ? 'Exit full screen' : 'Full screen'} keys={fullscreen.isFullscreen ? ['F', 'Esc'] : ['F']}>
              <button type="button" onClick={fullscreen.toggle} aria-label={fullscreen.isFullscreen ? 'Exit full screen' : 'Full screen'} aria-keyshortcuts="F" className={ICON_BUTTON}>
                {fullscreen.isFullscreen ? <Minimize aria-hidden className="size-5.5" /> : <Maximize aria-hidden className="size-5.5" />}
              </button>
            </KeyHint>

            {panel === 'speed' && (
              <div role="group" aria-label="Playback speed" className={cn(PANEL, 'grid w-52 grid-cols-3 gap-1')}>
                {PLAYBACK_SPEEDS.map((rate) => (
                  <button key={rate} type="button" aria-pressed={speed === rate} onClick={() => chooseSpeed(rate)}
                    className={cn('flex min-h-10 cursor-pointer items-center justify-center gap-1 rounded-lg text-sm tabular transition-colors focus-visible:outline-white pointer-coarse:min-h-11',
                      speed === rate ? 'bg-white font-semibold text-black' : 'text-white hover:bg-white/15')}>
                    {speed === rate && <Check aria-hidden className="size-3.5" />}{rate}×
                  </button>
                ))}
              </div>
            )}
            {panel === 'keys' && (
              <dl className={cn(PANEL, 'grid w-64 grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 p-3.5 text-[13px]')}>
                {([[['Space', 'K'], 'Play or pause'], [['J', 'L'], 'Back or forward 10s'], [['←', '→'], 'Back or forward 5s'], [['[', ']'], 'Slower or faster'], [['M'], 'Mute'], [['F'], 'Full screen'], [['Esc'], 'Leave full screen']] as [string[], string][]).map(([keys, what]) => (
                  <div key={what} className="contents"><dt className="flex gap-1">{keys.map((k) => <kbd key={k} className={KBD}>{k}</kbd>)}</dt><dd>{what}</dd></div>
                ))}
              </dl>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
