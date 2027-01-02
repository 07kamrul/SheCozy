import { Message, localDigits } from '../../core/i18n/message';
import { normalizeCode } from '../checkout/checkout.logic';

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TOO_SHORT: Message = {
  en: `Password must be at least ${PASSWORD_MIN} characters.`,
  bn: `পাসওয়ার্ড অন্তত ${localDigits(PASSWORD_MIN, 'bn')} অক্ষরের হতে হবে।`,
};
const TOO_LONG: Message = {
  en: `Password must be at most ${PASSWORD_MAX} characters.`,
  bn: `পাসওয়ার্ড সর্বোচ্চ ${localDigits(PASSWORD_MAX, 'bn')} অক্ষরের হতে পারে।`,
};
const NEEDS_NAME: Message = { en: 'Please enter your full name.', bn: 'আপনার পুরো নাম লিখুন।' };
const WRONG_EMAIL: Message = {
  en: 'Enter a valid email address or leave it empty.',
  bn: 'সঠিক ইমেইল লিখুন, অথবা ঘরটি খালি রাখুন।',
};
const NEEDS_IDENTIFIER: Message = {
  en: 'Enter your mobile number or email.',
  bn: 'আপনার মোবাইল নম্বর বা ইমেইল লিখুন।',
};
const NEEDS_PASSWORD: Message = { en: 'Enter your password.', bn: 'আপনার পাসওয়ার্ড লিখুন।' };
const NEEDS_CODE: Message = {
  en: 'Enter the 6-digit code we sent by SMS.',
  bn: 'এসএমএসে পাঠানো ৬ সংখ্যার কোডটি লিখুন।',
};
export const WRONG_PHONE: Message = {
  en: 'Enter a valid Bangladeshi mobile number (01XXXXXXXXX).',
  bn: 'সঠিক মোবাইল নম্বর লিখুন (01XXXXXXXXX)।',
};

export function passwordProblem(password: string): Message | null {
  if (password.length < PASSWORD_MIN) return TOO_SHORT;
  return password.length > PASSWORD_MAX ? TOO_LONG : null;
}

export interface RegisterForm {
  fullName: string;
  phone: string;
  email: string;
  password: string;
}

/** First problem with the register form, or null when it can be submitted. `phone` must already be normalised. */
export function registerProblem(form: RegisterForm, phoneOk: boolean): Message | null {
  if (form.fullName.trim().length < 2) return NEEDS_NAME;
  if (!phoneOk) return WRONG_PHONE;
  if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) return WRONG_EMAIL;
  return passwordProblem(form.password);
}

export function loginProblem(identifier: string, password: string): Message | null {
  if (identifier.trim().length < 3) return NEEDS_IDENTIFIER;
  return password ? null : NEEDS_PASSWORD;
}

export function codeProblem(code: string): Message | null {
  return /^\d{6}$/.test(normalizeCode(code)) ? null : NEEDS_CODE;
}

/** Reset needs the 6-digit SMS code and a valid new password. */
export function resetProblem(code: string, newPassword: string): Message | null {
  return codeProblem(code) ?? passwordProblem(newPassword);
}

/** Phones are normalised for the API; emails are passed through. */
export function isEmail(identifier: string): boolean {
  return EMAIL_RE.test(identifier.trim());
}
