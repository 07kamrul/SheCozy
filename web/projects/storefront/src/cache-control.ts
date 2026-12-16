const REVALIDATE = new Set(['/ngsw.json', '/ngsw-worker.js', '/safety-worker.js', '/index.csr.html']);

/** Service-worker control files and the app shell must always revalidate; hashed assets are immutable. */
export function cacheControlFor(path: string): string {
  return REVALIDATE.has(path) ? 'no-cache' : 'public, max-age=31536000, immutable';
}
