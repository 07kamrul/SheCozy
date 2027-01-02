import { Message } from '../../core/i18n/message';

/** For the sign-in page, its password and social parts, and the password card of the profile. */
export const AUTH_TEXT = {
  pageTitle: { en: 'Log in', bn: 'সাইন ইন' },
  welcomeBack: { en: 'Welcome back', bn: 'আবার স্বাগতম' },
  createTitle: { en: 'Create your account', bn: 'নতুন অ্যাকাউন্ট তৈরি করুন' },
  signInTab: { en: 'Login', bn: 'সাইন ইন' },
  signUpTab: { en: 'Sign Up', bn: 'সাইন আপ' },
  signInIntro: {
    en: 'Enter your Bangladesh mobile number to receive a one-time code.',
    bn: 'মোবাইল নম্বর লিখুন, আমরা একটি কোড পাঠাব।',
  },
  signUpIntro: {
    en: 'Sign up with your Bangladesh mobile number or email.',
    bn: 'মোবাইল নম্বর বা ইমেইল দিয়ে অ্যাকাউন্ট তৈরি করুন।',
  },
  useCode: { en: 'Use Phone OTP Instead', bn: 'এর বদলে মোবাইলে কোড নিন' },
  usePasswordToSignIn: {
    en: 'Or Use Email / Password to Login',
    bn: 'অথবা ইমেইল ও পাসওয়ার্ড দিয়ে সাইন ইন করুন',
  },
  usePasswordToSignUp: {
    en: 'Or Use Email / Password for Sign Up',
    bn: 'অথবা ইমেইল ও পাসওয়ার্ড দিয়ে সাইন আপ করুন',
  },
  terms: {
    en: 'By continuing you agree to our terms and privacy policy. We use your number only to sign you in and for your orders.',
    bn: 'এগিয়ে গেলে আপনি আমাদের শর্তাবলি ও প্রাইভেসি পলিসি মেনে নিচ্ছেন। আপনার নম্বর শুধু সাইন ইন ও অর্ডারের কাজে ব্যবহার করা হয়।',
  },
  welcome: { en: 'Welcome to {store}!', bn: '{store}-এ স্বাগতম!' },

  identifier: { en: 'Mobile number or email', bn: 'মোবাইল নম্বর বা ইমেইল' },
  fullName: { en: 'Full name', bn: 'পুরো নাম' },
  nameIfNew: { en: 'Your name (for new accounts)', bn: 'আপনার নাম (নতুন অ্যাকাউন্ট হলে)' },
  change: { en: 'Change', bn: 'বদলান' },
  changeDetails: { en: 'Change details', bn: 'তথ্য বদলান' },

  sendCode: { en: 'Send code', bn: 'কোড পাঠান' },
  sendNewCode: { en: 'Send a new code', bn: 'নতুন কোড পাঠান' },
  sending: { en: 'Sending…', bn: 'পাঠানো হচ্ছে…' },
  sendingCode: { en: 'Sending code…', bn: 'কোড পাঠানো হচ্ছে…' },
  codeSentTo: { en: 'Code sent to', bn: 'কোড পাঠানো হয়েছে:' },
  code: { en: '6-digit code', bn: '৬ সংখ্যার কোড' },
  needsCode: { en: 'Enter the code we sent by SMS.', bn: 'এসএমএসে পাঠানো কোডটি লিখুন।' },
  verifying: { en: 'Verifying…', bn: 'যাচাই করা হচ্ছে…' },
  continue: { en: 'Continue', bn: 'এগিয়ে যান' },

  password: { en: 'Password', bn: 'পাসওয়ার্ড' },
  choosePassword: { en: 'Password (8+ characters)', bn: 'পাসওয়ার্ড (অন্তত ৮টি অক্ষর)' },
  chooseNewPassword: {
    en: 'New password (8+ characters)',
    bn: 'নতুন পাসওয়ার্ড (অন্তত ৮টি অক্ষর)',
  },
  signIn: { en: 'Sign in', bn: 'সাইন ইন করুন' },
  signingIn: { en: 'Signing in…', bn: 'সাইন ইন হচ্ছে…' },
  createAccount: { en: 'Create account', bn: 'অ্যাকাউন্ট তৈরি করুন' },
  creating: { en: 'Creating…', bn: 'তৈরি হচ্ছে…' },
  haveAccount: { en: 'I already have an account', bn: 'আমার অ্যাকাউন্ট আছে' },
  forgot: { en: 'Forgot password?', bn: 'পাসওয়ার্ড ভুলে গেছেন?' },
  forgotIntro: {
    en: 'Enter your mobile number and we will text you a 6-digit code to set a new password.',
    bn: 'আপনার মোবাইল নম্বর লিখুন। নতুন পাসওয়ার্ড দিতে এসএমএসে ৬ সংখ্যার একটি কোড পাঠাব।',
  },
  backToSignIn: { en: 'Back to sign in', bn: 'সাইন ইনে ফিরে যান' },
  setPassword: { en: 'Set new password', bn: 'নতুন পাসওয়ার্ড সেভ করুন' },
  saving: { en: 'Saving…', bn: 'সেভ হচ্ছে…' },
  passwordSet: {
    en: 'Password updated. Please sign in.',
    bn: 'পাসওয়ার্ড বদলানো হয়েছে। এবার সাইন ইন করুন।',
  },

  orWith: { en: 'or continue with', bn: 'অথবা এগুলো দিয়ে এগিয়ে যান' },
  withFacebook: { en: 'Continue with Facebook', bn: 'ফেসবুক দিয়ে এগিয়ে যান' },
  facebookDown: {
    en: 'Facebook sign-in is unavailable right now.',
    bn: 'ফেসবুক দিয়ে এখন সাইন ইন করা যাচ্ছে না।',
  },

  changePassword: { en: 'Change password', bn: 'পাসওয়ার্ড বদলান' },
  newPassword: { en: 'New password', bn: 'নতুন পাসওয়ার্ড' },
  passwordLength: { en: 'At least 8 characters', bn: 'অন্তত ৮টি অক্ষর' },
  updatePassword: { en: 'Update password', bn: 'পাসওয়ার্ড বদলান' },
  confirmByCode: {
    en: 'We will text a 6-digit code to your mobile number to confirm it is you.',
    bn: 'এটি আপনিই কি না নিশ্চিত হতে আপনার মোবাইল নম্বরে ৬ সংখ্যার একটি কোড পাঠাব।',
  },
  passwordUpdated: { en: 'Password updated', bn: 'পাসওয়ার্ড বদলানো হয়েছে' },
  signInAgain: {
    en: 'Your password was changed. Please log in again with the new one.',
    bn: 'আপনার পাসওয়ার্ড বদলানো হয়েছে। নতুনটি দিয়ে আবার সাইন ইন করুন।',
  },
} as const satisfies Record<string, Message>;
