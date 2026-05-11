
import React from 'react';
import { Server, Lock } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

interface MailSettingsProps {
    settings: Record<string, string>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    showTabs?: boolean;
    className?: string;
}

export default function MailSettings({
    settings,
    handleChange,
    showTabs = true,
    className
}: MailSettingsProps) {
    const { t } = useLanguage();

    return (
        <div className="space-y-6 animate-fade-in">
            <div className={`${showTabs ? 'bg-white shadow-md border border-gray-200 overflow-hidden rounded-b-xl rounded-tr-xl' : ''}`}>
                {/* Customer Registration Tab */}
                    <div className={`${showTabs ? 'p-6' : 'p-1'} animate-fade-in`}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.host')}</label>
                                <div className="relative">
                                    <Server size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        name="cust_reg_imap_host"
                                        value={settings.cust_reg_imap_host || ''}
                                        onChange={handleChange}
                                        className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder={t('settings.mail.placeholder.registrationImapHost')}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.port')}</label>
                                <input
                                    name="cust_reg_imap_port"
                                    value={settings.cust_reg_imap_port || ''}
                                    onChange={handleChange}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder="993"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.user')}</label>
                                <input
                                    name="cust_reg_imap_user"
                                    value={settings.cust_reg_imap_user || ''}
                                    onChange={handleChange}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder={t('settings.mail.placeholder.registrationUser')}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.password')}</label>
                                <div className="relative">
                                    <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        type="password"
                                        name="cust_reg_imap_pass"
                                        value={settings.cust_reg_imap_pass || ''}
                                        onChange={handleChange}
                                        className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder="••••••••"
                                    />
                                </div>
                            </div>

                            <div className="md:col-span-2 border-t border-gray-100 pt-4 mt-2">
                                <h4 className="text-sm font-medium text-gray-800 mb-3 flex items-center gap-2">
                                    {t('settings.mail.parsing.title')}
                                    <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{t('settings.mail.parsing.badge')}</span>
                                </h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="md:col-span-2">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.mail.folderName')}</label>
                                        <div className="relative">
                                            <Server size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                            <input
                                                name="cust_reg_mail_folder"
                                                value={settings.cust_reg_mail_folder || ''}
                                                onChange={handleChange}
                                                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                                placeholder={t('settings.mail.placeholder.folderName')}
                                            />
                                        </div>
                                        <p className="text-xs text-gray-500 mt-1">{t('settings.mail.folderName.help')}</p>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.mail.subjectFilter')}</label>
                                        <input
                                            name="cust_reg_subject_filter"
                                            value={settings.cust_reg_subject_filter || ''}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={t('settings.mail.placeholder.subjectFilter')}
                                        />
                                        <p className="text-xs text-gray-500 mt-1">{t('settings.mail.subjectFilter.help')}</p>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.mail.contentKeywords')}</label>
                                        <input
                                            name="cust_reg_content_keywords"
                                            value={settings.cust_reg_content_keywords || ''}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={t('settings.mail.placeholder.contentKeywords')}
                                        />
                                        <p className="text-xs text-gray-500 mt-1">{t('settings.mail.contentKeywords.help')}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
            </div>
        </div>
    );
};
