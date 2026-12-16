import { describe, expect, it } from 'vitest';

import { parseVideoUrl } from './video-embed';

describe('parseVideoUrl', () => {
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  ])('turns %s into a privacy-friendly embed', (url) => {
    expect(parseVideoUrl(url)).toEqual({
      kind: 'embed',
      provider: 'youtube',
      src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
    });
  });

  it('turns a Vimeo url into a do-not-track player embed', () => {
    expect(parseVideoUrl('https://vimeo.com/123456789')).toEqual({
      kind: 'embed',
      provider: 'vimeo',
      src: 'https://player.vimeo.com/video/123456789?dnt=1',
    });
  });

  it('plays direct mp4/webm files natively', () => {
    expect(parseVideoUrl('https://cdn.example.com/clip.mp4')).toEqual({ kind: 'file', src: 'https://cdn.example.com/clip.mp4' });
  });

  it('rejects unknown hosts, non-https, javascript urls and bad ids', () => {
    expect(parseVideoUrl('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseVideoUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseVideoUrl('javascript:alert(1)')).toBeNull();
    expect(parseVideoUrl('https://www.youtube.com/watch?v="><script>')).toBeNull();
    expect(parseVideoUrl('https://example.com/page.html')).toBeNull();
    expect(parseVideoUrl(null)).toBeNull();
  });
});
