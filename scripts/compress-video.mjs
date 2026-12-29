#!/usr/bin/env node
// Makes a smaller copy of a lesson or library video before it is uploaded, to save Supabase
// storage and egress (every play downloads the whole file). The original is never changed.
//
//   npm run video:compress -- "D:/videos/lesson 1.mov"            writes "lesson 1.web.mp4" beside it
//   npm run video:compress -- in.mp4 --out D:/upload/in.mp4 --quality 30
//
// Settings were checked on a real 8-minute 720p chart lesson (2026-12-15): 32.3 MB became 10.0 MB
// with no visible difference. Needs ffmpeg on PATH (winget install Gyan.FFmpeg).
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_QUALITY = 28; // x264 CRF: lower is sharper and larger; 23–30 is sensible
const UPLOAD_LIMIT = 50 * 1024 * 1024; // Supabase Free, per file; keep in step with apps/web/src/features/admin/uploadLimits.ts

/** ffmpeg arguments: H.264 at no more than 1280×720, voice-grade AAC, playable while it downloads. */
export function ffmpegArgs(input, output, quality = DEFAULT_QUALITY) {
  return [
    '-hide_banner', '-loglevel', 'error', '-stats', '-n', '-i', input,
    '-map', '0:v:0', '-map', '0:a:0?', // drop extra streams such as camera metadata
    '-vf', "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(quality), '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '64k', '-ac', '1',
    '-movflags', '+faststart',
    output,
  ];
}

export function defaultOutput(input) {
  return join(dirname(input), `${basename(input, extname(input))}.web.mp4`);
}

const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

function main(argv) {
  const opts = { quality: DEFAULT_QUALITY, out: null, input: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--quality') opts.quality = Number(argv[++i]);
    else if (argv[i] === '--out') opts.out = argv[++i];
    else opts.input = argv[i];
  }
  if (!opts.input) return fail('name the video: npm run video:compress -- "path/to/video.mp4"');
  if (!Number.isInteger(opts.quality) || opts.quality < 18 || opts.quality > 35) return fail('--quality must be a whole number from 18 to 35');
  const input = resolve(opts.input);
  if (!existsSync(input)) return fail(`not found: ${input}`);
  const output = resolve(opts.out ?? defaultOutput(input));
  if (existsSync(output)) return fail(`already exists, not overwriting: ${output}`);
  if (spawnSync('ffmpeg', ['-version']).status !== 0) return fail('ffmpeg was not found. Install it with: winget install Gyan.FFmpeg');

  console.log(`Compressing ${basename(input)} (${mb(statSync(input).size)}) …`);
  const r = spawnSync('ffmpeg', ffmpegArgs(input, output, opts.quality), { stdio: 'inherit' });
  if (r.status !== 0) return fail('ffmpeg failed; the original is unchanged');

  const before = statSync(input).size;
  const after = statSync(output).size;
  console.log(`\n${mb(before)} → ${mb(after)} (${Math.round((1 - after / before) * 100)}% smaller)\n${output}`);
  if (after >= before) console.log('The copy is not smaller; upload the original instead.');
  if (after > UPLOAD_LIMIT) console.log('Still over the 50 MB upload limit: split the video or use --quality 30.');
  console.log('Watch and listen to the copy before you upload it.');
}

function fail(message) {
  console.error(`video:compress: ${message}`);
  process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
