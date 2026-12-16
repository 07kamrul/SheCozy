import { describe, expect, it } from 'vitest';

import { cacheControlFor } from './cache-control';

describe('cacheControlFor', () => {
  it.each(['/ngsw.json', '/ngsw-worker.js', '/index.csr.html', '/safety-worker.js'])('revalidates %s', (p) => {
    expect(cacheControlFor(p)).toBe('no-cache');
  });

  it('keeps long caching for hashed assets', () => {
    expect(cacheControlFor('/main-ABC123.js')).toBe('public, max-age=31536000, immutable');
  });
});
