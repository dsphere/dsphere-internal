
import React from 'react';
import { Mail, Server, Lock, Globe, UserPlus } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

interface CustomerRegistrationSettingsProps {
    settings: Record<string, string>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    className?: string;
}

export default function CustomerRegistrationSettings({ settings, handleChange, className }: CustomerRegistrationSettingsProps) {
    const { t } = useLanguage();

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Customer Registration Mail Configuration */}
            <div className="bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex items-center gap-2">
                    <UserPlus className="text-green-600" size={20} />
                    <h3 className="font-semibold text-gray-800">Customer Registration Mail Configuration (IMAP)</h3>
                </div>
                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.host')}</label>
                        <div className="relative">
                            <Server size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                name="cust_reg_imap_host"
                                value={settings.cust_reg_imap_host || ''}
                                onChange={handleChange}
                                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                placeholder="imap.example.com"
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
                            placeholder="registrations@example.com"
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
                            Parsing Rules
                            <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">Automated Registration</span>
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="md:col-span-2">
                                <label className="block text-sm font-medium text-gray-700 mb-1">Mail Folder Name</label>
                                <div className="relative">
                                    <Server size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        name="cust_reg_mail_folder"
                                        value={settings.cust_reg_mail_folder || ''}
                                        onChange={handleChange}
                                        className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder="INBOX"
                                    />
                                </div>
                                <p className="text-xs text-gray-500 mt-1">Specify which folder to monitor (e.g., INBOX, Junk, or a custom label). Default is INBOX.</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Subject Filter (Contains)</label>
                                <input
                                    name="cust_reg_subject_filter"
                                    value={settings.cust_reg_subject_filter || ''}
                                    onChange={handleChange}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder="e.g. New Customer Registration"
                                />
                                <p className="text-xs text-gray-500 mt-1">Only emails with subjects containing this text will be processed.</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Content Keywords (Comma separated)</label>
                                <input
                                    name="cust_reg_content_keywords"
                                    value={settings.cust_reg_content_keywords || ''}
                                    onChange={handleChange}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder="e.g. Company Name, Contact Person, Phone"
                                />
                                <p className="text-xs text-gray-500 mt-1">Keywords to look for when parsing the email body.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
