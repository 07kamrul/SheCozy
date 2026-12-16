import { AppNotification } from '../../core/api.types';

/** Where tapping a notification should take the shopper (in-app path), or null. */
export function notificationLink(n: AppNotification): string | null {
  const data = n.data ?? {};
  const explicit = data['link_url'] || data['link'] || data['url'];
  if (explicit) return toInternalPath(explicit);
  const code = data['code'];
  return code ? `/account/orders/${encodeURIComponent(code)}` : null;
}

function isSafePath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\');
}

/** Absolute storefront URLs (built server-side from STOREFRONT_URL) become router paths. */
function toInternalPath(raw: string): string | null {
  if (isSafePath(raw)) return raw;
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    const path = `${url.pathname}${url.search}${url.hash}`;
    return isSafePath(path) ? path : null;
  } catch {
    return null;
  }
}
