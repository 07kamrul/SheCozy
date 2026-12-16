import { describe, expect, it } from 'vitest';

import { clearServiceWorkerDataCaches, isSwDataCache } from './sw-cache';

function fakeCaches(names: string[], failOn?: string) {
  const deleted: string[] = [];
  return {
    deleted,
    storage: {
      keys: async () => names,
      delete: async (n: string) => {
        if (n === failOn) throw new Error('boom');
        deleted.push(n);
        return true;
      },
    },
  };
}

describe('sw-cache', () => {
  it('recognises only ngsw data caches', () => {
    expect(isSwDataCache('ngsw:/:data:api-freshness:cache')).toBe(true);
    expect(isSwDataCache('ngsw:/:1:assets:app-shell:cache')).toBe(false);
    expect(isSwDataCache('other:data:x')).toBe(false);
  });

  it('deletes only data caches', async () => {
    const f = fakeCaches(['ngsw:/:data:api:cache', 'ngsw:/:1:assets:x:cache', 'app']);
    await clearServiceWorkerDataCaches(f.storage);
    expect(f.deleted).toEqual(['ngsw:/:data:api:cache']);
  });

  it('swallows errors and does nothing without CacheStorage', async () => {
    const f = fakeCaches(['ngsw:/:data:a:cache', 'ngsw:/:data:b:cache'], 'ngsw:/:data:a:cache');
    await expect(clearServiceWorkerDataCaches(f.storage)).resolves.toBeUndefined();
    expect(f.deleted).toEqual(['ngsw:/:data:b:cache']);
    await expect(clearServiceWorkerDataCaches(undefined)).resolves.toBeUndefined();
  });
});
