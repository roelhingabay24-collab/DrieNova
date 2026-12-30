import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, uploadSizeError } from '@/features/admin/uploadLimits';

describe('upload size limit (Supabase Free: 50 MB per file)', () => {
  it('accepts a file of exactly the limit', () => {
    expect(uploadSizeError({ size: MAX_UPLOAD_BYTES, type: 'video/mp4' })).toBeNull();
  });
  it('refuses one byte more, and never calls it 50.0 MB', () => {
    expect(uploadSizeError({ size: MAX_UPLOAD_BYTES + 1, type: 'video/mp4' })).toContain('This file is 50.1 MB. The limit is 50 MB.');
  });
  it('names the size and the fix for the 97.9 MB video that Supabase refused', () => {
    expect(uploadSizeError({ size: 102_663_922, type: 'video/mp4' })).toMatch(/98\.0 MB.*video:compress/);
  });
  it('does not suggest the video tool for a PDF', () => {
    expect(uploadSizeError({ size: MAX_UPLOAD_BYTES * 2, type: 'application/pdf' })).not.toContain('video:compress');
  });
});
