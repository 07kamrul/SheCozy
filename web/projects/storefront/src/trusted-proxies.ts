/** Named ranges Express understands: loopback, link-local and private networks (Traefik, Docker). */
const PRIVATE_NETWORKS = ['loopback', 'linklocal', 'uniquelocal'];

/**
 * Proxies whose X-Forwarded-For is believed when working out a shopper's address. Anything further left in
 * the header was sent by the shopper and can be forged. `extra` is SC_TRUSTED_PROXIES (comma-separated CIDRs).
 */
export function trustedProxies(extra = ''): string[] {
  const configured = extra
    .split(',')
    .map((range) => range.trim())
    .filter(Boolean);
  return [...PRIVATE_NETWORKS, ...configured];
}
