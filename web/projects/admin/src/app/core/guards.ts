import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, CanMatchFn, Router } from '@angular/router';

import { errorMessage } from '@shecozy/core/api';
import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from './admin-auth';

/** Shell routes require a staff session. */
export const staffOnly: CanMatchFn = (_route, segments) => {
  if (inject(AdminAuth).isLoggedIn()) return true;
  const returnUrl = '/' + segments.map((s) => s.path).join('/');
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl } });
};

/** For pages that can be in the middle of something: they ask the user before it is given up. */
export interface CanLeave {
  canLeave(): boolean;
}
export const askBeforeLeaving: CanDeactivateFn<CanLeave> = (page) => page.canLeave();

/** Goes along with the way to /login as `info`. It is not part of the address, so no link can log staff out. */
export const LOG_OUT = 'log-out';

/**
 * Logging out happens on the way to the sign-in page: by now the page they leave has agreed (askBeforeLeaving).
 * Staff who open that page while signed in go to the dashboard.
 */
export const logOutOrHome: CanActivateFn = async () => {
  const auth = inject(AdminAuth);
  const router = inject(Router);
  const toasts = inject(Toasts);
  if (!auth.isLoggedIn()) return true;
  if (router.currentNavigation()?.extras.info !== LOG_OUT) return router.createUrlTree(['/']);
  try {
    await auth.logout();
    return true;
  } catch (err) {
    toasts.error(errorMessage(err));
    return false;
  }
};

/** Feature routes declare `data: { permission }`; the API enforces it too. */
export const hasRoutePermission: CanMatchFn = (route) => {
  const permission = route.data?.['permission'] as string | undefined;
  if (inject(AdminAuth).can(permission)) return true;
  inject(Toasts).error("You don't have access to that section.");
  return inject(Router).createUrlTree(['/']);
};
