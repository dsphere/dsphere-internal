import type { LocaleMap } from './types';

export const otp: { en: LocaleMap; zh: LocaleMap } = {
  en: {
    'otp.description': 'We will email a 6-digit code to your operation platform address. Click Send code, then enter the code to confirm.',
    'otp.sendCode': 'Send code',
    'otp.sending': 'Sending…',
    'otp.resendCode': 'Resend code',
    'otp.codeSent': 'Code sent. Check your email.',
    'otp.codeLabel': '6-digit code',
    'otp.confirming': 'Confirming…',
  },
  zh: {
    'otp.description': '我们将向您的运营平台邮箱发送一个 6 位验证码。点击发送验证码，然后输入验证码以确认。',
    'otp.sendCode': '发送验证码',
    'otp.sending': '发送中…',
    'otp.resendCode': '重新发送',
    'otp.codeSent': '验证码已发送，请查收邮件。',
    'otp.codeLabel': '6 位验证码',
    'otp.confirming': '确认中…',
  },
};
