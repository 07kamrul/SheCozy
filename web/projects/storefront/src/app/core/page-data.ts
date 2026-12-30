import { isPlatformBrowser } from '@angular/common';
import {
  ApplicationRef,
  Injectable,
  PLATFORM_ID,
  TransferState,
  afterNextRender,
  inject,
  makeStateKey,
} from '@angular/core';
import { Observable, defer, of, tap } from 'rxjs';

/**
 * Takes what the server loaded for a page along to the browser. The page then stays as the server drew it, and
 * nothing is requested twice. Only for data that is the same for every visitor, because it becomes part of the
 * page's HTML. (Angular's own transfer cache leaves out our API requests, as they are sent with credentials.)
 */
@Injectable({ providedIn: 'root' })
export class PageData {
  private readonly state = inject(TransferState);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private isStarting = this.isBrowser;

  constructor() {
    if (!this.isBrowser) return;
    // An answer nobody asked for while the page started would be out of date later.
    void inject(ApplicationRef)
      .whenStable()
      .then(() => (this.isStarting = false));
  }

  /** On the server: runs `load` and remembers the answer. In the browser: gives that answer, once, at once. */
  handOver<T>(name: string, load: Observable<T>): Observable<T> {
    const key = makeStateKey<T>(name);
    if (!this.isBrowser) return load.pipe(tap((answer) => this.state.set(key, answer)));
    return defer(() => {
      if (!this.isStarting || !this.state.hasKey(key)) return load;
      const answer = this.state.get(key, null as T);
      this.state.remove(key);
      return of(answer);
    });
  }
}

/**
 * The `id` of an rxResource whose value comes along from the server, under the same rule as above. Without
 * removing it after the first drawing, a second product opened right away would show the first one.
 */
export function onceFromServer(name: string): string {
  const state = inject(TransferState);
  if (isPlatformBrowser(inject(PLATFORM_ID))) {
    afterNextRender(() => state.remove(makeStateKey(name)));
  }
  return name;
}
