export interface SocialLink {
  name: string;
  glyph: string;
  url: string;
}

const NETWORKS: readonly { key: string; name: string; glyph: string }[] = [
  { key: 'facebook', name: 'Facebook', glyph: 'f' },
  { key: 'instagram', name: 'Instagram', glyph: 'ig' },
  { key: 'youtube', name: 'YouTube', glyph: '▶' },
  { key: 'tiktok', name: 'TikTok', glyph: '♪' },
];

/** Configured social links in a fixed order; non-http(s) values are dropped (no javascript: urls). */
export function socialLinkList(links: Readonly<Record<string, string>>): SocialLink[] {
  return NETWORKS.filter((n) => /^https?:\/\//i.test(links[n.key] ?? '')).map((n) => ({
    name: n.name,
    glyph: n.glyph,
    url: links[n.key],
  }));
}
