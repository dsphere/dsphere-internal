
import React from 'react';
import { Building2, Upload, Phone, FileText, Mail, Globe, ImageIcon } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import PlainTextInput from '../uicontrols/PlainTextInput';

interface CompanySettingsProps {
    settings: Record<string, string>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleLogoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    isUploadingLogo: boolean;
    className?: string;
}

const cardClass = 'rounded-xl border border-gray-200 bg-white p-5 shadow-sm';
const cardHeaderClass = 'flex items-center gap-2 mb-4 pb-3 border-b border-gray-100';
const cardTitleClass = 'text-base font-semibold text-gray-800';
const fieldLabelClass = 'block text-sm font-medium text-gray-700 mb-1';

export default function CompanySettings({
    settings,
    handleChange,
    handleLogoUpload,
    isUploadingLogo,
    className
}: CompanySettingsProps) {
    const { t } = useLanguage();

    const inputClassName =
        'w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm text-gray-800';
    const inputWithIconClass = `${inputClassName} pl-9 bg-white`;

    return (
        <div className={`space-y-6 animate-fade-in ${className || ''}`.trim()}>
            <div className={cardClass}>
                <div className={cardHeaderClass}>
                    <Building2 className="text-blue-600 shrink-0" size={20} aria-hidden />
                    <h3 className={cardTitleClass}>{t('settings.company.title') || 'Company Details'}</h3>
                </div>
                <p className="text-sm text-gray-600 mb-4">
                    {t('settings.company.subtitle') || 'These details will appear on official documents (Quotes, Invoices).'}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                        <label className={fieldLabelClass}>{t('settings.company.name')}</label>
                        <PlainTextInput
                            name="company_name"
                            value={settings.company_name || ''}
                            onChange={handleChange}
                            className={inputClassName}
                            placeholder={t('settings.company.placeholder.name') || 'My Company Ltd.'}
                        />
                    </div>
                    <div>
                        <label className={fieldLabelClass}>{t('settings.company.shortName')}</label>
                        <PlainTextInput
                            name="company_short_name"
                            value={settings.company_short_name || ''}
                            onChange={handleChange}
                            className={inputClassName}
                            placeholder={t('settings.company.placeholder.shortName') || 'My Company'}
                        />
                    </div>
                    <div>
                        <label className={fieldLabelClass}>{t('settings.company.taxId')}</label>
                        <div className="relative">
                            <FileText size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" aria-hidden />
                            <PlainTextInput
                                name="company_tax_id"
                                value={settings.company_tax_id || ''}
                                onChange={handleChange}
                                className={inputWithIconClass}
                                placeholder={t('settings.company.placeholder.taxId') || 'US-12345678'}
                            />
                        </div>
                    </div>
                    <div className="md:col-span-2">
                        <label className={fieldLabelClass}>{t('settings.company.address')}</label>
                        <PlainTextInput
                            name="company_address"
                            value={settings.company_address || ''}
                            onChange={handleChange}
                            className={inputClassName}
                            placeholder={t('settings.company.placeholder.address') || '123 Business Blvd, Tech City'}
                        />
                    </div>
                </div>
            </div>

            <div className={cardClass}>
                <div className={cardHeaderClass}>
                    <ImageIcon className="text-indigo-600 shrink-0" size={20} aria-hidden />
                    <h3 className={cardTitleClass}>{t('settings.company.card.branding') || 'Logo & Branding'}</h3>
                </div>
                <div className="flex flex-col sm:flex-row items-start gap-6">
                    <div className="w-24 h-24 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-center overflow-hidden shrink-0">
                        {settings.company_logo ? (
                            <img src={settings.company_logo} alt={t('settings.company.logo') || 'Logo'} className="w-full h-full object-contain" />
                        ) : (
                            <Building2 size={32} className="text-gray-400" aria-hidden />
                        )}
                    </div>
                    <div className="flex-1 min-w-0">
                        <label className={fieldLabelClass}>{t('settings.company.logo')}</label>
                        <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-2 px-4 py-2.5 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700">
                                {isUploadingLogo ? (
                                    <span className="animate-spin w-4 h-4 border-2 border-gray-500 border-t-transparent rounded-full" />
                                ) : (
                                    <Upload size={16} aria-hidden />
                                )}
                                {settings.company_logo ? t('settings.company.replaceLogo') : t('settings.company.uploadLogo')}
                                {/* eslint-disable-next-line no-restricted-syntax -- hidden file input for image upload; no file PlainTextInput equivalent */}
                                <input type="file" className="hidden" accept="image/*" onChange={handleLogoUpload} disabled={isUploadingLogo} />
                            </label>
                        </div>
                        <p className="text-xs text-gray-500 mt-2">{t('settings.company.logoHint')}</p>
                    </div>
                </div>
            </div>

            <div className={cardClass}>
                <div className={cardHeaderClass}>
                    <Phone className="text-emerald-600 shrink-0" size={20} aria-hidden />
                    <h3 className={cardTitleClass}>{t('settings.company.card.contact') || 'Contact'}</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                        <label className={fieldLabelClass}>{t('settings.company.phone')}</label>
                        <div className="relative">
                            <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" aria-hidden />
                            <PlainTextInput
                                name="company_phone"
                                value={settings.company_phone || ''}
                                onChange={handleChange}
                                type="tel"
                                className={inputWithIconClass}
                                placeholder={t('settings.company.placeholder.phone') || '+1 234 567 890'}
                            />
                        </div>
                    </div>
                    <div>
                        <label className={fieldLabelClass}>{t('settings.company.email')}</label>
                        <div className="relative">
                            <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" aria-hidden />
                            <PlainTextInput
                                name="company_email"
                                value={settings.company_email || ''}
                                onChange={handleChange}
                                type="email"
                                className={inputWithIconClass}
                                placeholder={t('settings.company.placeholder.email') || 'contact@mycompany.com'}
                            />
                        </div>
                    </div>
                    <div className="md:col-span-2">
                        <label className={fieldLabelClass}>{t('settings.company.website')}</label>
                        <div className="relative">
                            <Globe size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" aria-hidden />
                            <PlainTextInput
                                name="company_website"
                                value={settings.company_website || ''}
                                onChange={handleChange}
                                type="url"
                                className={inputWithIconClass}
                                placeholder={t('settings.company.placeholder.website') || 'www.mycompany.com'}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
