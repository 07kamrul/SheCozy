import { renderGoogleButton } from './social-sdk';

describe('renderGoogleButton', () => {
  const google = { initialize: vi.fn(), renderButton: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('google', { accounts: { id: google } });
    // The script of Google counts as loaded as soon as the page asks for it.
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      queueMicrotask(() => (node as HTMLScriptElement).onload?.(new Event('load')));
      return node;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks Google for a button in the language of the shopper', async () => {
    const host = document.createElement('div');
    await renderGoogleButton(host, 'client-1', 'bn', () => undefined);
    expect(google.renderButton).toHaveBeenLastCalledWith(
      host,
      expect.objectContaining({ locale: 'bn' }),
    );

    await renderGoogleButton(host, 'client-1', 'en', () => undefined);
    expect(google.renderButton).toHaveBeenLastCalledWith(
      host,
      expect.objectContaining({ locale: 'en' }),
    );
  });

  it('hands over the token of the chosen account', async () => {
    const onCredential = vi.fn();
    await renderGoogleButton(document.createElement('div'), 'client-1', 'bn', onCredential);

    const { client_id, callback } = google.initialize.mock.lastCall![0];
    callback({ credential: 'id-token' });
    expect(client_id).toBe('client-1');
    expect(onCredential).toHaveBeenCalledExactlyOnceWith('id-token');
  });
});
