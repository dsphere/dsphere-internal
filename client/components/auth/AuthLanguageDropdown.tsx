import React from 'react';
import UiButton from '../uicontrols/UiButton';
import { useLanguage } from '../../contexts/useLanguage';
import type { Language } from '../../utils/translations';

/**
 * Compact language toggle (EN / 中文) for auth footers; uses LanguageContext + localStorage.
 */
export const AuthLanguageDropdown: React.FC = () => {
    const { language, setLanguage, t } = useLanguage();

    const chip = (code: Language, label: string) => {
        const active = language === code;
        return (
            <UiButton
                type="button"
                onClick={() => void setLanguage(code)}
                aria-pressed={active}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                        ? 'border border-blue-200 bg-blue-50 text-blue-700'
                        : 'border border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-800'
                }`}
            >
                {label}
            </UiButton>
        );
    };

    return (
        <div className="flex w-full justify-center">
            <div className="flex items-center gap-1.5" role="group" aria-label={t('auth.language.label')}>
                {chip('en', t('auth.language.optionEn'))}
                {chip('zh', t('auth.language.optionZh'))}
            </div>
        </div>
    );
};
