import { Message } from '../core/i18n/message';
import { IconName } from '../shared/icon';

export interface SocialLink {
  name: Message;
  icon: IconName;
  url: string;
}

const NETWORKS: readonly { key: string; name: Message; icon: IconName }[] = [
  { key: 'facebook', name: { en: 'Facebook', bn: 'ফেসবুক' }, icon: 'facebook' },
  { key: 'instagram', name: { en: 'Instagram', bn: 'ইনস্টাগ্রাম' }, icon: 'instagram' },
  { key: 'youtube', name: { en: 'YouTube', bn: 'ইউটিউব' }, icon: 'youtube' },
  { key: 'tiktok', name: { en: 'TikTok', bn: 'টিকটক' }, icon: 'tiktok' },
];

/** Configured social links in a fixed order; non-http(s) values are dropped (no javascript: urls). */
export function socialLinkList(links: Readonly<Record<string, string>>): SocialLink[] {
  return NETWORKS.filter((n) => /^https?:\/\//i.test(links[n.key] ?? '')).map((n) => ({
    name: n.name,
    icon: n.icon,
    url: links[n.key],
  }));
}
