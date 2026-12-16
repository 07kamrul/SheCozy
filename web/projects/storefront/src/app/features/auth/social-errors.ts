import { ApiFailure } from '../../core/api';

export const UNVERIFIED_ACCOUNT_NOTICE =
  'An account with this email exists. Sign in with your password or phone code, then connect from your account.';

/** Friendly inline message for social-login conflicts, or null when the error is not one of them. */
export function socialLoginNotice(err: unknown): string | null {
  return err instanceof ApiFailure && err.code === 'SOCIAL_EMAIL_UNVERIFIED_ACCOUNT'
    ? UNVERIFIED_ACCOUNT_NOTICE
    : null;
}
