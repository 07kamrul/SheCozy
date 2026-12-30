import { IconName } from '../shared/icon';

export interface SocialLink {
  name: string;
  icon: IconName;
  url: string;
}

const NETWORKS: readonly { key: string; name: string; icon: IconName }[] = [
  { key: 'facebook', name: 'Facebook', icon: 'facebook' },
  { key: 'instagram', name: 'Instagram', icon: 'instagram' },
  { key: 'youtube', name: 'YouTube', icon: 'youtube' },
  { key: 'tiktok', name: 'TikTok', icon: 'tiktok' },
];

/** Configured social links in a fixed order; non-http(s) values are dropped (no javascript: urls). */
export function socialLinkList(links: Readonly<Record<string, string>>): SocialLink[] {
  return NETWORKS.filter((n) => /^https?:\/\//i.test(links[n.key] ?? '')).map((n) => ({
    name: n.name,
    icon: n.icon,
    url: links[n.key],
  }));
}
