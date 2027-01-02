import { translate } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { normalizeDigits } from '../../core/i18n/message';

export interface ContactForm {
  name: string;
  phone: string;
  email: string;
  message: string;
}

export type ContactErrors = Partial<Record<keyof ContactForm, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?\d{10,15}$/;

const compactPhone = (raw: string): string => normalizeDigits(raw).replace(/[\s-]/g, '');

type Translate = (key: MessageKey) => string;
const inEnglish: Translate = (key) => translate('en', key);

export function validateContact(form: ContactForm, t: Translate = inEnglish): ContactErrors {
  const name = form.name.trim();
  const phone = compactPhone(form.phone);
  const email = form.email.trim();
  const message = form.message.trim();
  return {
    ...(name.length < 2 || name.length > 120 ? { name: t('contact.needsName') } : {}),
    ...(!PHONE_RE.test(phone) ? { phone: t('contact.needsPhone') } : {}),
    ...(email && !EMAIL_RE.test(email) ? { email: t('contact.wrongEmail') } : {}),
    ...(message.length < 5 || message.length > 2000 ? { message: t('contact.needsMessage') } : {}),
  };
}

/** Request body for POST /contact (optional email omitted when blank). */
export function toContactInput(form: ContactForm) {
  const email = form.email.trim();
  return {
    name: form.name.trim(),
    phone: compactPhone(form.phone),
    ...(email ? { email } : {}),
    message: form.message.trim(),
  };
}
