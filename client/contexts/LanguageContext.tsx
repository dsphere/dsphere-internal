
import React, { createContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { translations, Language } from '../utils/translations';
import { syncApiErrorLanguage } from '../utils/apiErrorLocale';
import { api } from '../services/api';
import { useAuth } from './useAuth';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

export const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

interface LanguageProviderProps {
  children: ReactNode;
  className?: string;
}

export const LanguageProvider: React.FC<LanguageProviderProps> = ({ children, className }) => {
  const { user } = useAuth();
  const [language, setLanguageState] = useState<Language>(() => {
    const cached = String(localStorage.getItem('dsphere_language') || '').trim();
    if (cached === 'zh' || cached === 'en') return cached;
    return 'zh';
  });

  // Sync language from user profile on login / user-object refresh only.
  // Must NOT depend on `language` — otherwise a user-initiated toggle gets
  // immediately reverted because the stale user.preferred_language overwrites
  // the new value before the API round-trip completes.
  useEffect(() => {
    const preferred = String((user as { preferred_language?: string } | null)?.preferred_language || '').trim();
    if (preferred !== 'zh' && preferred !== 'en') return;
    setLanguageState(preferred as Language);
    localStorage.setItem('dsphere_language', preferred);
  }, [user]);

  const setLanguage = async (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('dsphere_language', lang);
    // Persist to database
    try {
      if (user) {
        await api.updateUserLanguage(lang);
      }
    } catch (error) {
      console.error('Failed to save language preference:', error);
    }
  };

  const t = useCallback((key: string): string => {
    const translation = translations[language][key as keyof typeof translations['en']];
    return translation || key;
  }, [language]);

  useEffect(() => {
    syncApiErrorLanguage(language);
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }} className={className}>
      {children}
    </LanguageContext.Provider>
  );
};
