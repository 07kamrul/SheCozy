export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Password must be at most ${PASSWORD_MAX} characters.`;
  return null;
}

export interface RegisterForm {
  fullName: string;
  phone: string;
  email: string;
  password: string;
}

/** First problem with the register form, or null when it can be submitted. `phone` must already be normalised. */
export function registerProblem(form: RegisterForm, phoneOk: boolean): string | null {
  if (form.fullName.trim().length < 2) return 'Please enter your full name.';
  if (!phoneOk) return 'Enter a valid Bangladeshi mobile number (01XXXXXXXXX).';
  if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) return 'Enter a valid email address or leave it empty.';
  return passwordProblem(form.password);
}

export function loginProblem(identifier: string, password: string): string | null {
  if (identifier.trim().length < 3) return 'Enter your mobile number or email.';
  return password ? null : 'Enter your password.';
}

export function codeProblem(code: string): string | null {
  return /^\d{6}$/.test(code.trim()) ? null : 'Enter the 6-digit code we sent by SMS.';
}

/** Reset needs the 6-digit SMS code and a valid new password. */
export function resetProblem(code: string, newPassword: string): string | null {
  return codeProblem(code) ?? passwordProblem(newPassword);
}

/** Phones are normalised for the API; emails are passed through. */
export function isEmail(identifier: string): boolean {
  return EMAIL_RE.test(identifier.trim());
}
