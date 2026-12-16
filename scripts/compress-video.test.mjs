import { describe, expect, it } from 'vitest';
import { DEFAULT_QUALITY, defaultOutput, ffmpegArgs } from './compress-video.mjs';

describe('compress-video', () => {
  it('writes a .web.mp4 copy next to the original, never over it', () => {
    expect(defaultOutput('D:/videos/lesson 1.mov').replaceAll('\\', '/')).toBe('D:/videos/lesson 1.web.mp4');
    expect(ffmpegArgs('a.mp4', 'b.mp4')).toContain('-n');
  });
  it('uses the tested settings: H.264 CRF 28 capped at 720p, 64 kbps mono, fast start', () => {
    const args = ffmpegArgs('a.mp4', 'b.mp4').join(' ');
    expect(DEFAULT_QUALITY).toBe(28);
    expect(args).toContain('-c:v libx264 -preset slow -crf 28');
    expect(args).toContain("min(1280,iw)':'min(720,ih)'");
    expect(args).toContain('-b:a 64k -ac 1');
    expect(args).toContain('-movflags +faststart');
    expect(args).toContain('-map 0:a:0?');
  });
});
