import React from 'react';
import { useLanguage } from '../../contexts/useLanguage';

/** Static pages under `client/res/legal/`; regenerate from `docs/legal/*.md` via `npm run build:legal-html` (from `client/`). */
export const AuthLegalFooterLinks: React.FC = () => {
    const { language, t } = useLanguage();
    const base = import.meta.env.BASE_URL || '/';
    const suffix = language === 'zh' ? 'zh-CN' : 'en';
    const privacyHref = `${base}res/legal/privacy-policy.${suffix}.html`;
    const termsHref = `${base}res/legal/user-agreement.${suffix}.html`;

    return (
        <nav
            className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-xs text-gray-500"
            aria-label={t('auth.legal.navLabel')}
        >
            <a
                href={privacyHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-gray-600 underline-offset-2 hover:text-gray-800 hover:underline"
            >
                {t('auth.legal.privacy')}
            </a>
            <span className="text-gray-300 select-none" aria-hidden>
                |
            </span>
            <a
                href={termsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-gray-600 underline-offset-2 hover:text-gray-800 hover:underline"
            >
                {t('auth.legal.terms')}
            </a>
        </nav>
    );
}
