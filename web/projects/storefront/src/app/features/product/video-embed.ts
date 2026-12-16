/** Parses a product video URL into something safe to embed. Unknown hosts are rejected. */
export type VideoSource =
  | { kind: 'embed'; src: string; provider: 'youtube' | 'vimeo' }
  | { kind: 'file'; src: string };

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
const YOUTUBE_ID = /^[\w-]{11}$/;
const VIMEO_ID = /^\d{5,12}$/;
const FILE_EXTENSION = /\.(mp4|webm)$/i;

function youtubeId(url: URL): string | null {
  if (url.hostname === 'youtu.be') return url.pathname.split('/')[1] ?? null;
  if (!YOUTUBE_HOSTS.has(url.hostname)) return null;
  if (url.pathname === '/watch') return url.searchParams.get('v');
  const match = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(url.pathname);
  return match ? match[1] : null;
}

function vimeoId(url: URL): string | null {
  if (!VIMEO_HOSTS.has(url.hostname)) return null;
  const match = /^(?:\/video)?\/(\d+)/.exec(url.pathname);
  return match ? match[1] : null;
}

export function parseVideoUrl(raw: string | null | undefined): VideoSource | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;

  const yt = youtubeId(url);
  if (yt !== null) {
    return YOUTUBE_ID.test(yt)
      ? { kind: 'embed', provider: 'youtube', src: `https://www.youtube-nocookie.com/embed/${yt}?rel=0` }
      : null;
  }
  const vimeo = vimeoId(url);
  if (vimeo !== null) {
    return VIMEO_ID.test(vimeo)
      ? { kind: 'embed', provider: 'vimeo', src: `https://player.vimeo.com/video/${vimeo}?dnt=1` }
      : null;
  }
  return FILE_EXTENSION.test(url.pathname) ? { kind: 'file', src: url.toString() } : null;
}
