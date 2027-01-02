import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';

import { FIXED_LOCALE } from '@shecozy/core/i18n.store';
import { provideMissingPhotoPlaceholder } from '@shecozy/core/missing-photos';

import { AdminAuth } from './core/admin-auth';
import { adminAuthInterceptor } from './core/admin-interceptor';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([adminAuthInterceptor])),
    provideMissingPhotoPlaceholder(),
    { provide: FIXED_LOCALE, useValue: 'en' },
    // Restore the staff session from the refresh cookie before the first route guard runs.
    provideAppInitializer(() => inject(AdminAuth).restore()),
  ],
};
