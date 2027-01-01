import { Play } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { trailerUrl, type Trailer } from './queries';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * A trailer that only a person can start (owner, 2027-01-02): a still picture and a play button. The video is not even
 * on the page before the tap, so nothing downloads. It plays once, then the still returns.
 */
export function TrailerPlayer({ trailer, name, still }: { trailer: Trailer; /** What the trailer is for, for screen readers. */ name: string; /** Shown when the trailer has no picture of its own. */ still: ReactNode }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const poster = trailerUrl(trailer.poster_path);
  useEffect(() => {
    // A browser may still refuse; the controls then let the person press play.
    if (playing) { video.current?.focus(); void video.current?.play().catch(() => undefined); }
  }, [playing]);
  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl border border-line bg-black">
      {playing ? (
        <video ref={video} src={trailerUrl(trailer.video_path)!} poster={poster ?? undefined} controls playsInline tabIndex={0} aria-label={`Trailer: ${name}`}
          className="size-full object-contain" onEnded={() => setPlaying(false)} onError={() => { setPlaying(false); setFailed(true); }} />
      ) : (
        <button type="button" aria-label={`Play trailer, ${clock(trailer.duration_seconds)}: ${name}`} onClick={() => { setFailed(false); setPlaying(true); }} className="group block size-full cursor-pointer">
          {poster ? <img src={poster} alt="" className="size-full object-cover" /> : still}
          <span aria-hidden className="absolute inset-0 m-auto grid size-16 place-items-center rounded-full bg-white text-black transition-transform duration-150 group-hover:scale-105"><Play className="ml-1 size-7 fill-current" /></span>
          <span aria-hidden className="absolute bottom-2.5 left-2.5 rounded bg-black/75 px-2 py-1 text-[13px] font-medium text-white">Play trailer, {clock(trailer.duration_seconds)}</span>
        </button>
      )}
      {failed && <p role="alert" className="absolute inset-x-0 top-0 bg-black/80 px-3 py-2 text-center text-sm text-white">The trailer could not be played. Tap to try again.</p>}
    </div>
  );
}
