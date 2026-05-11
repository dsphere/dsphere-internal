import React, { useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Globe, Shield, Loader2 } from 'lucide-react';
import { authService } from '../services/authService';
import type { OpUser } from '../services/authService';
import UiButton from '../../components/uicontrols/UiButton';
import PlainTextInput from '../../components/uicontrols/PlainTextInput';
import { useLanguage } from '../i18n/useLanguage';

interface Props {
  onLogin: (user: OpUser) => void;
}

type LoginStep = 'email' | 'code' | 'password';

const SEND_COOLDOWN_SEC = 60;

export default function LoginPage({ onLogin }: Props) {
  const { language, setLanguage, t } = useLanguage();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<LoginStep>('email');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [checkingInit, setCheckingInit] = useState(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const toggleLanguage = () => setLanguage(language === 'en' ? 'zh' : 'en');

  useEffect(() => {
    async function checkInitStatus() {
      try {
        const res = await fetch('/api/setup/status');
        if (res.ok) {
          const data = await res.json();
          if (data.needsInit) {
            navigate('/admin/setup');
            return;
          }
        }
      } catch {
        // Ignore errors, stay on login page
      } finally {
        setCheckingInit(false);
      }
    }
    checkInitStatus();
  }, [navigate]);

  const startCountdown = () => {
    setCountdown(SEND_COOLDOWN_SEC);
    timerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          timerRef.current = null;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) { setError(t('login.error.emailRequired')); return; }
    setSending(true);
    setError(null);
    try {
      await authService.sendCode(trimmed);
      setStep('code');
      startCountdown();
    } catch (err: any) {
      setError(err?.message || t('login.error.sendFailed'));
    } finally {
      setSending(false);
    }
  };

  const handleResend = async () => {
    if (countdown > 0) return;
    setSending(true);
    setError(null);
    try {
      await authService.sendCode(email.trim());
      startCountdown();
    } catch (err: any) {
      setError(err?.message || t('login.error.resendFailed'));
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCode = code.trim();
    if (!trimmedCode) { setError(t('login.error.codeRequired')); return; }
    setVerifying(true);
    setError(null);
    try {
      const { user } = await authService.verifyCode(email.trim(), trimmedCode);
      onLogin(user);
    } catch (err: any) {
      setError(err?.message || t('login.error.invalidCode'));
    } finally {
      setVerifying(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(t('login.error.emailRequired'));
      return;
    }
    setSending(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Login failed');
      }
      onLogin(data.user);
    } catch (err: any) {
      setError(err?.message || t('login.error.loginFailed'));
    } finally {
      setSending(false);
    }
  };

  if (checkingInit) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="text-center">
          <Loader2 size={32} className="animate-spin text-blue-600 mx-auto mb-2" />
          <p className="text-gray-500 text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  const switchToPassword = () => {
    setStep('password');
    setCode('');
    setError(null);
  };

  const switchToEmailCode = () => {
    setStep('email');
    setPassword('');
    setCode('');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
        <div className="bg-slate-900 px-8 py-8 text-center relative">
          <div className="absolute top-4 right-4">
            <UiButton
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white bg-transparent border border-slate-600 hover:border-slate-400 rounded-lg px-2.5 py-1 text-xs transition-colors cursor-pointer"
            >
              <Globe size={12} />
              <span>{language === 'en' ? t('app.language.zh') : t('app.language.en')}</span>
            </UiButton>
          </div>
          <div className="flex justify-center mb-4">
            <div className="w-14 h-14 bg-blue-600 rounded-2xl flex items-center justify-center shadow-lg">
              <Shield size={28} color="white" />
            </div>
          </div>
          <h1 className="text-xl font-bold text-white leading-tight">{t('login.title')}</h1>
          <p className="text-blue-300 text-xs mt-1.5 uppercase tracking-wider font-medium">{t('login.subtitle')}</p>
        </div>

        {step === 'email' && (
          <form onSubmit={handleSendCode} className="px-8 py-8 space-y-5">
            <p className="text-sm text-gray-600 text-center">
              {t('login.emailPrompt')}
            </p>
            <div className="space-y-1">
              <label className="block text-sm font-medium text-gray-700">{t('login.emailLabel')}</label>
              <PlainTextInput
                type="email"
                className="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                autoFocus
                disabled={sending}
              />
            </div>
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
            <UiButton
              type="submit"
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-sm"
              disabled={sending || !email.trim()}
            >
              {sending ? (
                <><Loader2 size={16} className="animate-spin" /> {t('login.sending')}</>
              ) : t('login.sendCode')}
            </UiButton>
            <div className="text-center">
              <button
                type="button"
                onClick={switchToPassword}
                className="text-sm text-blue-600 hover:underline"
              >
                {t('login.usePassword') || 'Use password login'}
              </button>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleVerify} className="px-8 py-8 space-y-5">
            <p className="text-sm text-gray-600 text-center">
              {t('login.codeSentTo')} <strong className="text-gray-800">{email}</strong>
            </p>
            <div className="space-y-1">
              <label className="block text-sm font-medium text-gray-700">{t('login.codeLabel')}</label>
              <PlainTextInput
                type="text"
                className="w-full border border-gray-300 rounded-lg px-4 py-4 text-3xl font-bold text-center tracking-[0.5em] tabular-nums focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                disabled={verifying}
              />
            </div>
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
            <UiButton
              type="submit"
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-sm"
              disabled={verifying || code.trim().length !== 6}
            >
              {verifying ? (
                <><Loader2 size={16} className="animate-spin" /> {t('login.verifying')}</>
              ) : t('login.signIn')}
            </UiButton>
            <div className="flex justify-between items-center">
              <UiButton
                type="button"
                className="text-sm text-blue-600 hover:text-blue-700 font-medium bg-transparent border-none cursor-pointer"
                onClick={switchToPassword}
              >
                {t('login.usePassword') || 'Use password login'}
              </UiButton>
              <UiButton
                type="button"
                className="text-sm text-blue-600 hover:text-blue-700 font-medium bg-transparent border-none cursor-pointer disabled:text-gray-400 disabled:cursor-not-allowed"
                onClick={handleResend}
                disabled={countdown > 0 || sending}
              >
                {countdown > 0 ? `${t('login.resendIn')} ${countdown}s` : t('login.resendCode')}
              </UiButton>
            </div>
          </form>
        )}

        {step === 'password' && (
          <form onSubmit={handlePasswordLogin} className="px-8 py-8 space-y-5">
            <p className="text-sm text-gray-600 text-center">
              {t('login.emailPrompt')}
            </p>
            <div className="space-y-1">
              <label className="block text-sm font-medium text-gray-700">{t('login.emailLabel')}</label>
              <PlainTextInput
                type="email"
                className="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                autoFocus
                disabled={sending}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-sm font-medium text-gray-700">{t('login.passwordLabel')}</label>
              <PlainTextInput
                type="password"
                className="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                disabled={sending}
              />
            </div>
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
            <UiButton
              type="submit"
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-sm"
              disabled={sending || !email.trim() || !password}
            >
              {sending ? (
                <><Loader2 size={16} className="animate-spin" /> Logging in...</>
              ) : t('login.signIn')}
            </UiButton>
            <div className="text-center">
              <button
                type="button"
                onClick={switchToEmailCode}
                className="text-sm text-blue-600 hover:underline"
              >
                {t('login.useEmailCode') || 'Use email verification code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
