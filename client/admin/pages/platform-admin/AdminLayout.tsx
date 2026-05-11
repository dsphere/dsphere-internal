import React, { useState } from 'react';
import { AlertTriangle, Globe, Key, LogOut, Shield, X } from 'lucide-react';
import type { OpUser } from '../../services/authService';
import { authService } from '../../services/authService';
import type { AdminTab } from '../../types';
import UiButton from '../../../components/uicontrols/UiButton';
import PlainTextInput from '../../../components/uicontrols/PlainTextInput';
import { useLanguage } from '../../i18n/useLanguage';
import type { AdminNavItem } from './adminNavConfig';

interface AdminLayoutProps {
  currentUser: OpUser;
  onLogout: () => void;
  nav: AdminNavItem[];
  activeTab: AdminTab;
  error: string | null;
  children: React.ReactNode;
  className?: string;
}

export default function AdminLayout({ currentUser, onLogout, nav, activeTab, error, children, className }: AdminLayoutProps) {
  const { language, setLanguage, t } = useLanguage();
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const toggleLanguage = () => setLanguage(language === 'en' ? 'zh' : 'en');

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError(t('adminUsers.error.passwordTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('adminUsers.error.passwordMismatch'));
      return;
    }

    setChangingPassword(true);
    try {
      await authService.changePassword(newPassword);
      setPasswordSuccess(true);
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordSuccess(false);
      }, 1500);
    } catch (err: any) {
      setPasswordError(err?.message || t('adminUsers.error.changePasswordFailed'));
    } finally {
      setChangingPassword(false);
    }
  };

  const openPasswordModal = () => {
    setShowPasswordModal(true);
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
    setPasswordSuccess(false);
  };

  const closePasswordModal = () => {
    setShowPasswordModal(false);
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
    setPasswordSuccess(false);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-700 shadow-md">
        <div className="max-w-screen-2xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg shrink-0">
              <Shield size={18} />
            </div>
            <div>
              <h1 className="text-white font-bold text-base leading-tight">{t('app.title')}</h1>
              <p className="text-slate-400 text-xs">{t('app.subtitle')}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-2 text-slate-300 text-sm font-medium">
              {currentUser.displayName || t('app.admin')}
              {currentUser.isAdmin && (
                <span className="bg-blue-900/70 text-blue-300 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide">
                  {t('app.admin')}
                </span>
              )}
            </span>
            <UiButton
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white border border-slate-600 hover:border-slate-400 bg-transparent rounded-lg px-3 py-1.5 text-sm transition-colors cursor-pointer"
              title={language === 'en' ? t('app.language.zh') : t('app.language.en')}
            >
              <Globe size={14} />
              <span>{language === 'en' ? t('app.language.zh') : t('app.language.en')}</span>
            </UiButton>
            <UiButton
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white border border-slate-600 hover:border-slate-400 bg-transparent rounded-lg px-3 py-1.5 text-sm transition-colors cursor-pointer"
              title={t('app.logout')}
            >
              <LogOut size={14} />
              <span>{t('app.logout')}</span>
            </UiButton>
            <UiButton
              onClick={openPasswordModal}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white border border-slate-600 hover:border-slate-400 bg-transparent rounded-lg px-3 py-1.5 text-sm transition-colors cursor-pointer"
              title={t('adminUsers.changePassword') || 'Change Password'}
            >
              <Key size={14} />
              <span>{t('adminUsers.changePassword') || 'Password'}</span>
            </UiButton>
          </div>
        </div>
      </header>

      <nav className="sticky top-[65px] z-30 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-screen-2xl mx-auto px-6">
          <div className="flex flex-wrap">
            {nav.map((item) => (
              <a
                key={item.id}
                href={item.href}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === item.id
                    ? 'text-blue-600 border-blue-600'
                    : 'text-gray-500 border-transparent hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </a>
            ))}
          </div>
        </div>
      </nav>

      <main className="max-w-screen-2xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 border border-red-200 bg-red-50 text-red-700 px-4 py-3 rounded-xl mb-5 text-sm">
            <AlertTriangle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {children}
      </main>

      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-slate-900">
              <h2 className="text-lg font-bold text-white">{t('adminUsers.changePassword')}</h2>
              <button
                onClick={closePasswordModal}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="px-6 py-5 space-y-4">
              {passwordSuccess ? (
                <div className="text-center py-6">
                  <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                    <Shield size={24} className="text-green-600" />
                  </div>
                  <p className="text-green-600 font-medium">{t('adminUsers.passwordChangedSuccess')}</p>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700">
                      {t('adminUsers.newPassword')}
                    </label>
                    <PlainTextInput
                      type="password"
                      className="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700">
                      {t('adminUsers.confirmPassword')}
                    </label>
                    <PlainTextInput
                      type="password"
                      className="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                    />
                  </div>
                  {passwordError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      {passwordError}
                    </div>
                  )}
                  <div className="flex gap-3 pt-2">
                    <UiButton
                      type="button"
                      onClick={closePasswordModal}
                      className="flex-1 bg-gray-100 text-gray-700 py-2.5 rounded-lg font-medium hover:bg-gray-200 transition-colors cursor-pointer text-sm"
                    >
                      {t('common.cancel')}
                    </UiButton>
                    <UiButton
                      type="submit"
                      disabled={changingPassword || !newPassword || !confirmPassword}
                      className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-sm"
                    >
                      {changingPassword ? t('adminUsers.saving') : t('adminUsers.savePassword')}
                    </UiButton>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
