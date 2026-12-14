const DEFAULT_RETURN = '/account';

/** Only allow same-origin, path-absolute return URLs (blocks open redirects like //evil.com or /\evil.com). */
export function safeReturnUrl(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\'))
    return DEFAULT_RETURN;
  if (raw.startsWith('/login')) return DEFAULT_RETURN;
  return raw;
}
