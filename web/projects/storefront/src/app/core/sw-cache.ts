/** Angular service-worker data caches look like `ngsw:<scope>:data:<group>:cache`. */
export function isSwDataCache(name: string): boolean {
  return name.startsWith('ngsw:') && name.includes(':data:');
}

interface CacheStorageLike {
  keys(): Promise<string[]>;
  delete(name: string): Promise<boolean>;
}

/**
 * Drops the service worker's cached API responses (defence in depth on logout, so a shared
 * device never replays the previous user's data). Browser-only; failures are ignored.
 */
export async function clearServiceWorkerDataCaches(
  storage: CacheStorageLike | undefined = typeof caches === 'undefined' ? undefined : caches,
): Promise<void> {
  if (!storage) return;
  try {
    const names = (await storage.keys()).filter(isSwDataCache);
    await Promise.all(names.map((n) => storage.delete(n).catch(() => false)));
  } catch {
    // Cache API unavailable (private mode / insecure context): nothing to clear.
  }
}
