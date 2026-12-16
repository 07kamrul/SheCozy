/** Lazy loaders for the Google Identity Services and Facebook JS SDKs (browser only). */
interface GoogleId {
  initialize(config: { client_id: string; callback: (r: { credential?: string }) => void }): void;
  renderButton(el: HTMLElement, options: Record<string, unknown>): void;
}
interface FacebookSdk {
  init(config: { appId: string; version: string; cookie: boolean; xfbml: boolean }): void;
  login(cb: (r: { authResponse?: { accessToken?: string } | null }) => void, opts: { scope: string }): void;
}
interface SdkWindow {
  google?: { accounts?: { id?: GoogleId } };
  FB?: FacebookSdk;
  fbAsyncInit?: () => void;
}

const GOOGLE_SRC = 'https://accounts.google.com/gsi/client';
const FACEBOOK_SRC = 'https://connect.facebook.net/en_US/sdk.js';
const FACEBOOK_VERSION = 'v19.0';
const sdkWindow = (): SdkWindow => window as unknown as SdkWindow;

const pending = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const cached = pending.get(src);
  if (cached) return cached;
  const promise = new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      pending.delete(src);
      reject(new Error('Could not load ' + src));
    };
    document.head.appendChild(el);
  });
  pending.set(src, promise);
  return promise;
}

let googleCallback: ((idToken: string) => void) | null = null;
let googleInit: Promise<GoogleId> | null = null;
let facebookInit: Promise<void> | null = null;

function initGoogle(clientId: string): Promise<GoogleId> {
  googleInit ??= loadScript(GOOGLE_SRC)
    .then(() => {
      const id = sdkWindow().google?.accounts?.id;
      if (!id) throw new Error('Google sign-in unavailable');
      id.initialize({ client_id: clientId, callback: (r) => r.credential && googleCallback?.(r.credential) });
      return id;
    })
    .catch((err) => {
      googleInit = null;
      throw err;
    });
  return googleInit;
}

/** Renders Google's own button; `onCredential` receives the ID token. */
export async function renderGoogleButton(
  host: HTMLElement,
  clientId: string,
  onCredential: (idToken: string) => void,
): Promise<void> {
  const id = await initGoogle(clientId);
  googleCallback = onCredential;
  id.renderButton(host, { theme: 'outline', size: 'large', width: host.clientWidth || 280, text: 'continue_with' });
}

/** Loads the SDK and calls `FB.init` exactly once, however many callers race. */
export function loadFacebook(appId: string): Promise<void> {
  facebookInit ??= loadScript(FACEBOOK_SRC)
    .then(() => sdkWindow().FB?.init({ appId, version: FACEBOOK_VERSION, cookie: false, xfbml: false }))
    .catch((err) => {
      facebookInit = null;
      throw err;
    });
  return facebookInit;
}

/** Opens the Facebook login popup; resolves with an access token or null if cancelled. */
export function facebookLogin(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const fb = sdkWindow().FB;
    if (!fb) return reject(new Error('Facebook sign-in unavailable'));
    fb.login((r) => resolve(r.authResponse?.accessToken ?? null), { scope: 'public_profile,email' });
  });
}
