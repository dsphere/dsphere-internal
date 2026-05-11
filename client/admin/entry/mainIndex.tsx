import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import LoginPage from '../pages/LoginPage';
import { authService } from '../services/authService';
import { LanguageProvider } from '../i18n/LanguageContext';
import { useLanguage } from '../i18n/useLanguage';

interface MainIndexAppProps {
  className?: string;
}

function App({ className }: MainIndexAppProps) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const u = await authService.me();
        if (cancelled) return;
        if (u) {
          window.location.replace(new URL('/admin/overview.html', window.location.origin).toString());
        } else {
          setOk(true);
        }
      } catch {
        if (!cancelled) setOk(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-slate-400 text-sm font-sans">
        {t('app.loading')}
      </div>
    );
  }
  if (!ok) return null;
  return (
    <LoginPage
      onLogin={() => {
        window.location.replace(new URL('/admin/overview.html', window.location.origin).toString());
      }}
    />
  );
}

const r = document.getElementById('root');
if (r) createRoot(r).render(<LanguageProvider><App /></LanguageProvider>);
