import { describe, expect, it } from 'vitest';

import { INSTALL_SNOOZE_MS, shouldShowInstallPrompt } from './pwa-install.store';

describe('shouldShowInstallPrompt', () => {
  const now = 1_000_000_000_000;

  it('stays hidden until the browser says the app is installable', () => {
    expect(shouldShowInstallPrompt(false, null, now)).toBe(false);
  });

  it('shows when installable and never dismissed', () => {
    expect(shouldShowInstallPrompt(true, null, now)).toBe(true);
  });

  it('remembers a dismissal for the snooze window, then shows again', () => {
    expect(shouldShowInstallPrompt(true, now - 1000, now)).toBe(false);
    expect(shouldShowInstallPrompt(true, now - INSTALL_SNOOZE_MS, now)).toBe(true);
  });
});
