import { Play } from 'lucide-react';
import { useRef, useState } from 'react';

const LABEL = 'DrieNova introduction video, 42 seconds, with captions';

// The owner-approved 42-second intro, shown as the landing hero's media.
// - The poster (the fully annotated chart frame at 17.7 s) paints immediately.
// - preload="none" keeps the 5 MB file off the network until someone presses play.
// - It never autoplays. Silent since 2026-12-19: the TTS narration was removed (licence unclear); captions carry the words.
// - Captions are burned into the picture and also offered as a track.
// - No download affordance: controlsList="nodownload" removes Chromium's menu item, and the context menu
//   ("Save video as…", every browser) is suppressed on the player. This is a deterrent, not protection:
//   any video a browser can play can be captured. Play, pause, seek, volume, captions and full screen stay.
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  function start() {
    const video = ref.current;
    if (!video) return;
    setStarted(true);
    void video.play().catch(() => { /* playback refused (e.g. data saver); the native controls stay available */ });
  }

  return (
    <figure className="motion-rise" style={{ ['--i' as string]: 2 }}>
      <div className="group relative overflow-hidden rounded-xl border border-black/10 bg-chart-bg shadow-2xl shadow-shade/25 dark:border-white/10 dark:shadow-shade/40">
        <video ref={ref} controls={started} preload="none" playsInline width={1920} height={1080}
          controlsList="nodownload" onContextMenu={(e) => e.preventDefault()}
          poster="/media/drienova-intro-poster.jpg" aria-label={LABEL}
          onPlay={() => setStarted(true)}
          className="block aspect-video h-auto w-full bg-chart-bg">
          <source src="/media/drienova-intro.mp4" type="video/mp4" />
          <track kind="captions" src="/media/drienova-intro.en.vtt" srcLang="en" label="English" />
        </video>
        {!started && (
          <button type="button" onClick={start} aria-label="Play the 42-second introduction"
            className="absolute inset-0 flex cursor-pointer items-center justify-center scrim-bottom outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white">
            <span aria-hidden className="inline-flex size-16 items-center justify-center rounded-full bg-white/95 text-[#0b111b] shadow-xl shadow-shade/40 ring-8 ring-white/15 hover-zoom-strong sm:size-20">
              <Play className="ml-1 size-7 fill-current sm:size-8" />
            </span>
            <span aria-hidden className="absolute bottom-3 left-3 inline-flex items-center gap-2 rounded-md bg-black/60 px-2.5 py-1 text-[13px] font-medium text-white backdrop-blur-sm sm:bottom-4 sm:left-4">
              Watch the intro <span className="font-mono text-white/80">0:42</span>
            </span>
          </button>
        )}
      </div>
      <figcaption className="mt-3 text-xs text-muted">Product preview with sample content and an illustrative chart. Education only, not financial advice.</figcaption>
    </figure>
  );
}
