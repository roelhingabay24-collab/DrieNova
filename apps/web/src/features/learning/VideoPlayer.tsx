import { LoaderCircle, Play, RotateCcw, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject, type VideoHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { loadPlaybackSpeed, type PlaybackSpeed } from './lessonNotes';
import { seekBy, useStageFullscreen, useVideoShortcuts, VideoControlsBar, type PlayerPanel, type PlayerState } from './VideoControlsBar';

const HIDE_AFTER_MS = 3000;
const DOUBLE_TAP_MS = 300;
const idleState: PlayerState = { playing: false, time: 0, duration: 0, buffered: 0, volume: 1, muted: false };

function bufferedEnd(el: HTMLVideoElement) {
  for (let i = 0; i < el.buffered.length; i++) {
    if (el.buffered.start(i) <= el.currentTime + 0.5 && el.buffered.end(i) >= el.currentTime) return el.buffered.end(i);
  }
  return 0;
}

/**
 * The one video player: controls lie on the picture and fade out while it plays (ADR 0019).
 * They stay while the video is paused, a panel is open or a control has keyboard focus.
 * Mouse: click plays or pauses, double-click is full screen. Touch: tap shows the controls, double-tap a side skips 10 s.
 * The frame stays mounted while `src` changes, so full screen survives moving to the next lesson.
 */
export function VideoPlayer({ videoRef, src, title, fallback, overlay, next, children, className, onLoadedMetadata, ...video }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  src?: string;
  title: string;
  /** Shown in the frame instead of the video: loading, locked or failed. */
  fallback?: ReactNode;
  /** Lies over everything, such as the "up next" countdown. */
  overlay?: ReactNode;
  next?: { title: string; go: () => void };
} & Omit<VideoHTMLAttributes<HTMLVideoElement>, 'src' | 'title' | 'controls'>) {
  const stageRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef(0);
  const flashTimer = useRef(0);
  const lastTap = useRef({ at: 0, x: 0 });
  const [state, setState] = useState(idleState);
  const [speed, setSpeed] = useState<PlaybackSpeed>(() => loadPlaybackSpeed());
  const [awake, setAwake] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [panel, setPanel] = useState<PlayerPanel>(null);
  const [flash, setFlash] = useState<{ delta: number; id: number } | null>(null);
  const fullscreen = useStageFullscreen(stageRef, videoRef);

  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setAwake(false), HIDE_AFTER_MS);
  }, []);
  const flashSkip = useCallback((delta: number) => {
    wake();
    setFlash((f) => ({ delta, id: (f?.id ?? 0) + 1 }));
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 600);
  }, [wake]);
  useEffect(() => () => { window.clearTimeout(hideTimer.current); window.clearTimeout(flashTimer.current); }, []);
  useEffect(() => { setState(idleState); setWaiting(false); setPanel(null); }, [src]);
  useVideoShortcuts(videoRef, speed, setSpeed, Boolean(src), fullscreen.toggle, flashSkip);

  // A tap or click anywhere else closes the open panel.
  useEffect(() => {
    if (!panel) return;
    const close = (e: PointerEvent) => { if (!(e.target as Element).closest?.('[data-controls]')) setPanel(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [panel]);

  const sync = (el: HTMLVideoElement) => setState({
    playing: !el.paused && !el.ended, time: el.currentTime, duration: Number.isFinite(el.duration) ? el.duration : 0,
    buffered: bufferedEnd(el), volume: el.volume, muted: el.muted,
  });
  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
    wake();
  };
  const skip = (delta: number) => { if (videoRef.current) { seekBy(videoRef.current, delta); flashSkip(delta); } };

  const shown = awake || !state.playing || panel !== null;

  function onTap(x: number) {
    const now = Date.now();
    const box = stageRef.current!.getBoundingClientRect();
    const side = (x - box.left) / box.width;
    const again = now - lastTap.current.at < DOUBLE_TAP_MS && Math.abs(x - lastTap.current.x) < 60;
    lastTap.current = { at: again ? 0 : now, x };
    if (again && side < 0.4) skip(-10);
    else if (again && side > 0.6) skip(10);
    else if (shown && state.playing) setAwake(false);
    else wake();
  }

  return (
    <div ref={stageRef} data-shown={shown || undefined}
      className={cn('video-stage @container relative isolate aspect-video w-full overflow-hidden rounded-xl bg-black select-none', className)}
      onPointerMove={(e) => { if (e.pointerType === 'mouse') wake(); }}
      onKeyDown={wake} onFocus={wake}
      onMouseLeave={() => { if (state.playing) setAwake(false); }}>
      {src ? (
        <>
          <video key={src} ref={videoRef} src={src} playsInline preload="metadata" aria-label={title} {...video} className="size-full bg-black object-contain"
            onLoadedMetadata={(e) => { e.currentTarget.playbackRate = speed; onLoadedMetadata?.(e); sync(e.currentTarget); }}
            onPlay={(e) => { video.onPlay?.(e); sync(e.currentTarget); wake(); }}
            onPause={(e) => { video.onPause?.(e); sync(e.currentTarget); setWaiting(false); }}
            onEnded={(e) => { video.onEnded?.(e); sync(e.currentTarget); }}
            onTimeUpdate={(e) => { video.onTimeUpdate?.(e); sync(e.currentTarget); }}
            onSeeking={(e) => sync(e.currentTarget)} onProgress={(e) => sync(e.currentTarget)}
            onDurationChange={(e) => sync(e.currentTarget)} onVolumeChange={(e) => sync(e.currentTarget)}
            onWaiting={() => setWaiting(true)} onPlaying={() => setWaiting(false)} onCanPlay={() => setWaiting(false)}
            onPointerUp={(e) => { if (e.pointerType === 'mouse') { if (e.button === 0 && !panel) togglePlay(); } else onTap(e.clientX); }}
            onDoubleClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType !== 'touch') fullscreen.toggle(); }}>
            {children}
          </video>
          {/* Mouse presses keep keyboard focus where it was, so Space still plays after clicking a control. */}
          <div className="player-chrome pointer-events-none absolute inset-0" onMouseDown={(e) => { if (!(e.target as Element).closest('input')) e.preventDefault(); }}>
            {fullscreen.isFullscreen && <p className="absolute inset-x-0 top-0 truncate px-5 pt-[max(1rem,env(safe-area-inset-top))] text-base font-semibold text-white @4xl:text-xl">{title}</p>}
            {!state.playing && !waiting && (
              <button type="button" tabIndex={-1} aria-hidden onClick={togglePlay} data-controls
                className="absolute top-1/2 left-1/2 hidden size-20 -translate-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white transition-transform hover:scale-105 motion-reduce:transition-none @xl:flex">
                <Play aria-hidden className="size-9 translate-x-0.5 fill-current" />
              </button>
            )}
            <VideoControlsBar videoRef={videoRef} state={state} speed={speed} onSpeed={setSpeed} onSkip={skip} onTogglePlay={togglePlay}
              fullscreen={fullscreen} panel={panel} onPanel={setPanel} next={next} />
          </div>
          {waiting && <LoaderCircle role="status" aria-label="Loading video" className="pointer-events-none absolute top-1/2 left-1/2 size-12 -translate-1/2 text-white motion-safe:animate-spin @max-xl:size-20" />}
          {flash && (
            <span key={flash.id} aria-hidden className={cn('motion-pop pointer-events-none absolute top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 rounded-full bg-black/60 px-4 py-3 text-sm font-semibold text-white tabular', flash.delta < 0 ? 'left-[8%]' : 'right-[8%]')}>
              {flash.delta < 0 ? <RotateCcw className="size-5" /> : <RotateCw className="size-5" />}{Math.abs(flash.delta)}s
            </span>
          )}
        </>
      ) : fallback}
      {overlay}
    </div>
  );
}
