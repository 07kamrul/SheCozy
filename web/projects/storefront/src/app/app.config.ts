import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  provideClientHydration,
  withEventReplay,
  withIncrementalHydration,
} from '@angular/platform-browser';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';

import { routes } from './app.routes';
import { AuthStore } from './core/auth.store';
import { CartStore } from './core/cart.store';
import { apiOriginInterceptor, authInterceptor } from './core/interceptors';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withViewTransitions(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
    ),
    provideHttpClient(withFetch(), withInterceptors([apiOriginInterceptor, authInterceptor])),
    provideClientHydration(withEventReplay(), withIncrementalHydration()),
    provideAppInitializer(async () => {
      // Browser-only (both no-op on the server): restore session, then load the cart.
      const auth = inject(AuthStore);
      const cart = inject(CartStore);
      await auth.restore();
      void cart.load();
    }),
  ],
};
