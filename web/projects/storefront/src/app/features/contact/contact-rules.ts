export interface ContactForm {
  name: string;
  phone: string;
  email: string;
  message: string;
}

export type ContactErrors = Partial<Record<keyof ContactForm, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?\d{10,15}$/;

export function validateContact(form: ContactForm): ContactErrors {
  const name = form.name.trim();
  const phone = form.phone.replace(/[\s-]/g, '');
  const email = form.email.trim();
  const message = form.message.trim();
  return {
    ...(name.length < 2 || name.length > 120 ? { name: 'Please enter your name.' } : {}),
    ...(!PHONE_RE.test(phone) ? { phone: 'Enter a valid mobile number (10-16 digits).' } : {}),
    ...(email && !EMAIL_RE.test(email) ? { email: 'Enter a valid email address or leave it empty.' } : {}),
    ...(message.length < 5 || message.length > 2000 ? { message: 'Please write a message (5-2000 characters).' } : {}),
  };
}

/** Request body for POST /contact (optional email omitted when blank). */
export function toContactInput(form: ContactForm) {
  const email = form.email.trim();
  return {
    name: form.name.trim(),
    phone: form.phone.replace(/[\s-]/g, ''),
    ...(email ? { email } : {}),
    message: form.message.trim(),
  };
}
