import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadFacebook } from './social-sdk';

describe('loadFacebook', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as unknown as { FB?: unknown }).FB;
  });

  it('loads the script and initialises FB only once for concurrent calls', async () => {
    const init = vi.fn();
    let appended = 0;
    vi.spyOn(document.head, 'appendChild').mockImplementation(((el: HTMLScriptElement) => {
      appended++;
      (window as unknown as { FB: unknown }).FB = { init };
      setTimeout(() => el.onload?.(new Event('load')), 0);
      return el;
    }) as never);
    await Promise.all([loadFacebook('1'), loadFacebook('1'), loadFacebook('1')]);
    expect(appended).toBe(1);
    expect(init).toHaveBeenCalledTimes(1);
  });
});
