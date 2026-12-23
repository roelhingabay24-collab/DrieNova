// Cuts the landing hero film from licensed stock clips (sources and licence: docs/design/hero-film-sources.md).
//   node scripts/art/cut-hero-film.mjs        downloads missing clips to output/hero-footage, then writes the web files
// Needs ffmpeg on the PATH. The clips dissolve into each other and the last one into the first, so the loop has no seam.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const RAW = 'output/hero-footage';
const OUT = 'apps/web/public/media/film';
const HOLD = 3.6; // seconds between the starts of two shots
const FADE = 0.8; // length of each dissolve
const FPS = 24;

// from: first second used. crop: part of the 1920x1080 frame, in pixels. shift: how far right the picture sits, as a
// share of the width, so that the subject clears the headline. tall: left edge of the upright crop. gamma lifts the
// dark room so that the trader can be seen. end: where the upright picture is already black, for a shot that would
// otherwise put a bright laptop behind the headline.
const SHOTS = [
  { clip: 'coverr-a-man-analyzing-the-stock-market-5128', from: 11.5, crop: [1920, 1080, 0, 0], shift: 0.14, tall: 560, gamma: 1.3 },
  { clip: 'coverr-a-businessman-working-on-a-stock-market-trading-platform-4862', from: 6, crop: [1920, 1080, 0, 0], shift: 0.36, tall: 280, gamma: 1.05, end: 560 },
  { clip: 'coverr-a-broker-works-with-a-cryptocurrency-candlestick-chart-9867', from: 9.4, crop: [1920, 1080, 0, 0], shift: 0.12, tall: 620, gamma: 1.4 },
  { clip: 'coverr-a-trader-is-working-on-a-stock-market-trading-chart-7209', from: 10.4, crop: [1600, 900, 240, 60], shift: 0.2, tall: 420, gamma: 1.5 },
  { clip: 'coverr-a-trader-making-a-call-with-his-smartphone-1580', from: 9.5, crop: [1920, 1080, 0, 0], shift: 0.36, tall: 100, gamma: 1.2, end: 600 },
];

const run = (args) =>
  new Promise((ok, fail) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
    p.on('exit', (code) => (code ? fail(new Error(`ffmpeg exited with ${code}`)) : ok()));
  });

mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });
await Promise.all(
  SHOTS.filter((s) => !existsSync(`${RAW}/${s.clip}.mp4`)).map(async (s) => {
    const res = await fetch(`https://cdn.coverr.co/videos/${s.clip}/1080p.mp4`);
    if (!res.ok) throw new Error(`${s.clip}: HTTP ${res.status}`);
    writeFileSync(`${RAW}/${s.clip}.mp4`, Buffer.from(await res.arrayBuffer()));
  }),
);

// The room lights are toned down and cooled a little so the screens carry the picture.
const grade = (s) => `eq=gamma=${s.gamma}:contrast=1.05:saturation=0.9,colorbalance=rs=-0.03:bs=0.04:rm=-0.03:bm=0.03`;
// Each picture melts into black through a mask that is drawn once and laid over every frame. `keep` is the share of the
// picture left at X,Y, from 0 to 1.
const mask = (w, h, keep) => `color=black:s=${w}x${h}:r=${FPS}:d=0.04,format=yuva420p,geq=lum=16:cb=128:cr=128:a='255*(1-${keep})'`;
const wide = (s) => {
  const [w, h, x, y] = s.crop;
  const dx = Math.round((1600 * s.shift) / 2) * 2;
  return {
    picture: `crop=${w}:${h}:${x}:${y},scale=1600:900:flags=lanczos,${grade(s)},crop=${1600 - dx}:900:0:0`,
    mask: mask(1600 - dx, 900, 'clip(X/420,0,1)'),
    pad: `pad=1600:900:${dx}:0:black`,
  };
};
const tall = (s) => ({
  picture: `crop=1000:1080:${s.tall}:0,scale=720:778:flags=lanczos,${grade(s)}`,
  mask: mask(720, 778, s.end ? `clip((${s.end}-Y)/130,0,1)` : 'clip((778-Y)/256,0,1)'),
  pad: 'pad=720:1280:0:0:black',
});

async function cut(name, frame, crf) {
  const list = [...SHOTS, SHOTS[0]];
  const inputs = list.flatMap((s) => ['-ss', String(s.from), '-t', String(HOLD + FADE + 0.2), '-i', `${RAW}/${s.clip}.mp4`]);
  const parts = list.flatMap((s, i) => {
    const f = frame(s);
    return [
      `[${i}:v]fps=${FPS},${f.picture}[p${i}]`,
      `${f.mask}[m${i}]`,
      `[p${i}][m${i}]overlay=eof_action=repeat,${f.pad},settb=1/${FPS},setpts=PTS-STARTPTS[s${i}]`,
    ];
  });
  let last = 's0';
  for (let i = 1; i < list.length; i++) {
    parts.push(`[${last}][s${i}]xfade=duration=${FADE}:offset=${(HOLD * i).toFixed(2)}[x${i}]`);
    last = `x${i}`;
  }
  const frames = Math.round(HOLD * SHOTS.length * FPS);
  const start = Math.ceil(FADE * FPS);
  parts.push(`[${last}]trim=start_frame=${start}:end_frame=${start + frames},setpts=PTS-STARTPTS,format=yuv420p[v]`);
  await run([
    ...inputs, '-filter_complex', parts.join(';'), '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-profile:v', 'high', '-g', '48',
    '-movflags', '+faststart', '-map_metadata', '-1', `${OUT}/hero-${name}.mp4`,
  ]);
  await run(['-i', `${OUT}/hero-${name}.mp4`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '80', `${OUT}/hero-poster-${name}.webp`]);
}

await Promise.all([cut('1600', wide, 25), cut('720', tall, 26)]);
