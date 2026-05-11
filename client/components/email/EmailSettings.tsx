import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, AlertCircle, Loader2, Mail, Lock, Timer, Plus, Trash2, Edit2, Save, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import ConfirmDialog, { CONFIRM_DIALOG_OVERLAY_CLASSNAME } from '../uicontrols/ConfirmDialog';
// import { useToast } from '../../hooks/useToast'; // Assuming there is a toast or notification system. App.tsx used alert or console.
// App.tsx uses specialized components or just local state. I see showNotification in previous turn summary?
// Let's rely on passing a notification callback or just local state for now.

interface EmailConfig {
    id?: number;
    profileName: string;
    isDefault?: boolean;
    hasImapPassword?: boolean;
    hasSmtpPassword?: boolean;
    imapHost: string;
    imapPort: number;
    imapTls: boolean;
    smtpHost: string;
    smtpPort: number;
    smtpTls: boolean;
    emailAddress: string;
    senderName: string;
    emailPassword?: string; // Shared password for both IMAP and SMTP
    mailAutoSync?: {
        enabled: boolean;
        intervalMinutes: number;
    };
}

const EMAIL_CONFIG_INTERVAL_OPTIONS = [1, 2, 5, 10];

const normalizeEmailConfig = (data: any): EmailConfig => {
    const interval = Number(data?.mailAutoSync?.intervalMinutes);
    return {
        id: Number(data?.id) || undefined,
        profileName: data?.profileName || 'Default',
        isDefault: Boolean(data?.isDefault),
        hasImapPassword: Boolean(data?.hasImapPassword),
        hasSmtpPassword: Boolean(data?.hasSmtpPassword),
        imapHost: data?.imapHost || '',
        imapPort: Number(data?.imapPort) || 993,
        imapTls: data?.imapTls !== undefined ? Boolean(data.imapTls) : true,
        smtpHost: data?.smtpHost || '',
        smtpPort: Number(data?.smtpPort) || 465,
        smtpTls: data?.smtpTls !== undefined ? Boolean(data.smtpTls) : true,
        emailAddress: data?.emailAddress || '',
        senderName: data?.senderName || '',
        emailPassword: '',
        mailAutoSync: {
            enabled: Boolean(data?.mailAutoSync?.enabled),
            intervalMinutes: EMAIL_CONFIG_INTERVAL_OPTIONS.includes(interval) ? interval : 2
        }
    };
};

const hasPersistedProfileData = (data: any): boolean => {
    const id = Number(data?.id);
    if (Number.isFinite(id) && id > 0) return true;
    return Boolean(
        String(data?.emailAddress || '').trim() ||
        String(data?.imapHost || '').trim() ||
        String(data?.smtpHost || '').trim()
    );
};

const buildEmailConfigPayload = (config: EmailConfig) => {
    const payload: Record<string, any> = {
        profileName: config.profileName || 'Default',
        isDefault: Boolean(config.isDefault),
        imapHost: config.imapHost,
        imapPort: Number(config.imapPort) || 993,
        imapTls: Boolean(config.imapTls),
        smtpHost: config.smtpHost,
        smtpPort: Number(config.smtpPort) || 465,
        smtpTls: Boolean(config.smtpTls),
        emailAddress: config.emailAddress,
        senderName: config.senderName,
        mailAutoSync: {
            enabled: Boolean(config.mailAutoSync?.enabled),
            intervalMinutes: EMAIL_CONFIG_INTERVAL_OPTIONS.includes(Number(config.mailAutoSync?.intervalMinutes))
                ? Number(config.mailAutoSync?.intervalMinutes)
                : 2
        }
    };
    if (config.emailPassword?.trim()) {
        payload.emailPassword = config.emailPassword.trim();
    }
    return payload;
};

interface EmailSettingsProps {
    onConfigured?: () => void;
    onDisconnected?: () => void;
    hideInlineActions?: boolean;
    onRegisterActions?: (handlers: { save: () => void; test: () => void }) => void;
    onActionStateChange?: (state: { loading: boolean; testing: boolean; disconnecting: boolean }) => void;
    activeTab?: 'connection' | 'autosync';
}

const getErrorMessage = (error: unknown, fallback: string): string => {
    if (error && typeof error === 'object') {
        const candidate = error as { message?: string; error?: string };
        if (candidate.error) return candidate.error;
        if (candidate.message) return candidate.message;
    }
    return fallback;
};

const EmailSettings: React.FC<EmailSettingsProps> = ({
    onConfigured,
    onDisconnected,
    hideInlineActions = false,
    onRegisterActions,
    onActionStateChange,
    activeTab = 'connection'
}) => {
    const { t } = useLanguage();
    const isConnectionTab = activeTab === 'connection';
    const isAutoSyncTab = activeTab === 'autosync';

    const [config, setConfig] = useState<EmailConfig>({
        profileName: 'Default',
        isDefault: true,
        imapHost: '',
        imapPort: 993,
        imapTls: true,
        smtpHost: '',
        smtpPort: 465,
        smtpTls: true,
        emailAddress: '',
        senderName: '',
        emailPassword: '',
        mailAutoSync: {
            enabled: true,
            intervalMinutes: 2
        }
    });

    const [loading, setLoading] = useState(false);
    const [testing, setTesting] = useState(false);
    const [disconnecting, setDisconnecting] = useState(false);
    const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false);
    const [disconnectTargetProfile, setDisconnectTargetProfile] = useState<EmailConfig | null>(null);
    const [status, setStatus] = useState<{ type: 'success' | 'error' | null, message: string }>({ type: null, message: '' });
    const [profiles, setProfiles] = useState<EmailConfig[]>([]);
    const [isCreatingProfile, setIsCreatingProfile] = useState(false);
    const [isFormOpen, setIsFormOpen] = useState(false);

    useEffect(() => {
        loadConfig();
    }, []);

    const applyProfiles = (rows: any[]) => {
        const normalizedProfiles = Array.isArray(rows) ? rows.map((row) => normalizeEmailConfig(row)) : [];
        setProfiles(normalizedProfiles);
        const defaultProfile = normalizedProfiles.find((item) => item.isDefault) || normalizedProfiles[0];
        if (defaultProfile) {
            setConfig(defaultProfile);
        }
        setIsCreatingProfile(false);
        setIsFormOpen(false);
    };

    const loadConfig = async () => {
        try {
            setLoading(true);
            const profileResponse = await api.getEmailConfigs();
            const profileRows = Array.isArray(profileResponse?.configs) ? profileResponse.configs : [];
            if (profileRows.length > 0) {
                applyProfiles(profileRows);
                return;
            }
            const data = await api.getEmailConfig();
            if (hasPersistedProfileData(data)) {
                const normalized = normalizeEmailConfig(data);
                setConfig(normalized);
                setProfiles([normalized]);
            } else {
                setProfiles([]);
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value, type, checked } = e.target;
        setConfig(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value
        }));
    };
    const handlePickProfile = (profile: EmailConfig) => {
        setIsCreatingProfile(false);
        setIsFormOpen(true);
        setConfig(normalizeEmailConfig(profile));
    };
    const handleCreateNewProfile = () => {
        setIsCreatingProfile(true);
        setIsFormOpen(true);
        setConfig({
            id: undefined,
            profileName: `Profile ${profiles.length + 1}`,
            isDefault: false,
            hasImapPassword: false,
            hasSmtpPassword: false,
            imapHost: '',
            imapPort: 993,
            imapTls: true,
            smtpHost: '',
            smtpPort: 465,
            smtpTls: true,
            emailAddress: '',
            senderName: '',
            emailPassword: '',
            mailAutoSync: {
                enabled: true,
                intervalMinutes: 2
            }
        });
    };
    const handleCancelProfileForm = () => {
        setIsCreatingProfile(false);
        setIsFormOpen(false);
        const defaultProfile = profiles.find((item) => item.isDefault) || profiles[0];
        if (defaultProfile) {
            setConfig(defaultProfile);
        }
    };
    const handleAutoSyncToggle = (enabled: boolean) => {
        setConfig((prev) => ({
            ...prev,
            mailAutoSync: {
                enabled,
                intervalMinutes: prev.mailAutoSync?.intervalMinutes || 2
            }
        }));
    };
    const handleAutoSyncIntervalChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const next = Number(e.target.value);
        setConfig((prev) => ({
            ...prev,
            mailAutoSync: {
                enabled: prev.mailAutoSync?.enabled ?? true,
                intervalMinutes: [1, 2, 5, 10].includes(next) ? next : 2
            }
        }));
    };

    const validateRequiredFields = (): string | null => {
        if (!config.profileName?.trim()) return t('email.page.profileNameRequired');
        if (!config.emailAddress?.trim()) return t('email.page.emailRequired');
        if (!config.imapHost?.trim()) return t('email.page.imapRequired');
        if (!config.smtpHost?.trim()) return t('email.page.smtpRequired');
        return null;
    };

    const saveConfiguration = useCallback(async () => {
        if (isConnectionTab && !isFormOpen) {
            return;
        }
        const validationError = validateRequiredFields();
        if (validationError) {
            setStatus({ type: 'error', message: validationError });
            return;
        }
        try {
            setLoading(true);
            const payload = buildEmailConfigPayload(config);
            if (isCreatingProfile || !config.id) {
                await api.createEmailConfig(payload);
            } else {
                await api.updateEmailConfig(config.id, payload);
            }
            const nextProfiles = await api.getEmailConfigs();
            applyProfiles(nextProfiles?.configs || []);
            setStatus({ type: 'success', message: t('email.settings.configSaved') });
            onConfigured?.();
        } catch (error: unknown) {
            setStatus({ type: 'error', message: getErrorMessage(error, t('email.settings.failedToSave')) });
        } finally {
            setLoading(false);
            setTimeout(() => setStatus({ type: null, message: '' }), 3000);
        }
    }, [config, isConnectionTab, isCreatingProfile, isFormOpen, onConfigured]);

    const handleTest = useCallback(async () => {
        const validationError = validateRequiredFields();
        if (validationError) {
            setStatus({ type: 'error', message: validationError });
            return;
        }
        if (!config.emailPassword?.trim()) {
            setStatus({ type: 'error', message: t('email.page.passwordRequired') });
            return;
        }
        try {
            setTesting(true);
            const result = await api.testEmailConnection(config);
            if (result.success) {
                setStatus({ type: 'success', message: t('email.settings.connectionSuccess') });
            } else {
                setStatus({ type: 'error', message: t('email.settings.connectionFailed', { error: result.error }) });
            }
        } catch (error: unknown) {
            setStatus({ type: 'error', message: getErrorMessage(error, t('email.settings.testFailed')) });
        } finally {
            setTesting(false);
        }
    }, [config]);

    const handleDisconnect = useCallback(async () => {
        try {
            setDisconnecting(true);
            const targetProfile = disconnectTargetProfile || config;
            if (targetProfile?.id) {
                await api.deleteEmailConfig(targetProfile.id);
            } else {
                await api.disconnectEmailConfig();
            }
            const nextProfiles = await api.getEmailConfigs();
            const nextProfileRows = Array.isArray(nextProfiles?.configs) ? nextProfiles.configs : [];
            applyProfiles(nextProfileRows);

            if (nextProfileRows.length === 0) {
                setStatus({ type: 'success', message: t('email.settings.emailDisconnected') });
                onDisconnected?.();
            } else {
                setStatus({ type: 'success', message: t('email.settings.profileRemoved') });
            }
            setShowDisconnectConfirm(false);
            setDisconnectTargetProfile(null);
        } catch (error: unknown) {
            setStatus({ type: 'error', message: getErrorMessage(error, t('email.settings.failedToDisconnect')) });
        } finally {
            setDisconnecting(false);
        }
    }, [applyProfiles, config, disconnectTargetProfile, onDisconnected]);

    const handleSetDefaultProfile = useCallback(async () => {
        if (!config.id) return;
        try {
            setLoading(true);
            await api.switchEmailConfig(config.id);
            const nextProfiles = await api.getEmailConfigs();
            applyProfiles(nextProfiles?.configs || []);
            setStatus({ type: 'success', message: t('email.settings.defaultSwitched') });
            onConfigured?.();
        } catch (error: unknown) {
            setStatus({ type: 'error', message: getErrorMessage(error, t('email.settings.failedToSwitchDefault')) });
        } finally {
            setLoading(false);
        }
    }, [config.id, onConfigured]);

    const handleDeleteProfile = useCallback(async () => {
        if (!config.id) return;
        try {
            setLoading(true);
            await api.deleteEmailConfig(config.id);
            const nextProfiles = await api.getEmailConfigs();
            const nextProfileRows = Array.isArray(nextProfiles?.configs) ? nextProfiles.configs : [];
            applyProfiles(nextProfileRows);
            if (nextProfileRows.length === 0) {
                setStatus({ type: 'success', message: t('email.settings.emailDisconnected') });
                onDisconnected?.();
            } else {
                setStatus({ type: 'success', message: t('email.settings.profileDeleted') });
            }
        } catch (error: unknown) {
            setStatus({ type: 'error', message: getErrorMessage(error, t('email.settings.failedToDeleteProfile')) });
        } finally {
            setLoading(false);
        }
    }, [applyProfiles, config.id, onDisconnected]);

    useEffect(() => {
        onActionStateChange?.({ loading, testing, disconnecting });
    }, [loading, testing, disconnecting, onActionStateChange]);

    useEffect(() => {
        onRegisterActions?.({
            save: () => { void saveConfiguration(); },
            test: () => { void handleTest(); }
        });
    }, [handleTest, onRegisterActions, saveConfiguration]);

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        void saveConfiguration();
    };

    return (
        <div className="p-6 space-y-6">
            <form id="email-config-form" onSubmit={handleSave} className="space-y-5">
                {isConnectionTab ? (
                    <>
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">{t('email.settings.profileSettings')}</h3>
                            {!isFormOpen ? (
                                <button
                                    type="button"
                                    onClick={handleCreateNewProfile}
                                    className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors flex items-center justify-center gap-2 font-medium"
                                >
                                    <Plus size={18} />
                                    {t('email.settings.addNewProfile')}
                                </button>
                            ) : null}

                            {isFormOpen ? (
                                <div className="bg-gray-50 p-4 rounded-xl border border-blue-200 animate-fade-in shadow-sm">
                                    <div className="flex justify-between items-center mb-3">
                                        <h4 className="font-semibold text-gray-800">{config.id ? t('email.settings.editProfile') : t('email.settings.newProfile')}</h4>
                                        <button type="button" onClick={handleCancelProfileForm} className="text-gray-400 hover:text-gray-600">
                                            <X size={18} />
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('email.page.profileName')}</label>
                                            <input
                                                type="text"
                                                name="profileName"
                                                value={config.profileName}
                                                onChange={handleChange}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                                placeholder={t('email.settings.profileNamePlaceholder')}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('email.page.yourName')}</label>
                                            <input
                                                type="text"
                                                name="senderName"
                                                value={config.senderName}
                                                onChange={handleChange}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                                placeholder={t('email.settings.yourNamePlaceholder')}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('email.page.emailAddress')}</label>
                                            <input
                                                type="email"
                                                name="emailAddress"
                                                value={config.emailAddress}
                                                onChange={handleChange}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                                placeholder={t('email.settings.emailAddressPlaceholder')}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('email.page.emailPassword')}</label>
                                            <div className="relative">
                                                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                                <input
                                                    type="password"
                                                    name="emailPassword"
                                                    value={config.emailPassword}
                                                    onChange={handleChange}
                                                    className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                                    placeholder={t('email.settings.passwordPlaceholder')}
                                                />
                                            </div>
                                        </div>
                                        <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-5">
                                            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                                    <Mail size={16} /> {t('email.settings.incomingMail')}
                                                </h3>
                                                <div className="grid grid-cols-3 gap-4">
                                                    <div className="col-span-2">
                                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('email.page.imapHost')}</label>
                                                        <input
                                                            type="text"
                                                            name="imapHost"
                                                            value={config.imapHost}
                                                            onChange={handleChange}
                                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                                            placeholder="imap.example.com"
                                                        />
                                                    </div>
                                                    <div className="col-span-1">
                                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('email.page.port')}</label>
                                                        <input
                                                            type="number"
                                                            name="imapPort"
                                                            value={config.imapPort}
                                                            onChange={handleChange}
                                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                                            placeholder="993"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="checkbox"
                                                        id="imapTls"
                                                        name="imapTls"
                                                        checked={config.imapTls}
                                                        onChange={handleChange}
                                                        className="rounded text-blue-600 focus:ring-blue-500"
                                                    />
                                                    <label htmlFor="imapTls" className="text-sm text-gray-600">{t('email.settings.useSslTls')}</label>
                                                </div>
                                            </div>

                                            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                                    <Mail size={16} /> {t('email.settings.outgoingMail')}
                                                </h3>
                                                <div className="grid grid-cols-3 gap-4">
                                                    <div className="col-span-2">
                                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('email.page.smtpHost')}</label>
                                                        <input
                                                            type="text"
                                                            name="smtpHost"
                                                            value={config.smtpHost}
                                                            onChange={handleChange}
                                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                                            placeholder="smtp.example.com"
                                                        />
                                                    </div>
                                                    <div className="col-span-1">
                                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('email.page.port')}</label>
                                                        <input
                                                            type="number"
                                                            name="smtpPort"
                                                            value={config.smtpPort}
                                                            onChange={handleChange}
                                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                                            placeholder="465"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="checkbox"
                                                        id="smtpTls"
                                                        name="smtpTls"
                                                        checked={config.smtpTls}
                                                        onChange={handleChange}
                                                        className="rounded text-blue-600 focus:ring-blue-500"
                                                    />
                                                    <label htmlFor="smtpTls" className="text-sm text-gray-600">{t('email.settings.useSslTls')}</label>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="pt-3 flex justify-end gap-2">
                                        <button
                                            type="button"
                                            onClick={handleCancelProfileForm}
                                            className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-200 rounded-lg"
                                        >
                                            {t('email.settings.cancel')}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={loading || testing}
                                            onClick={() => { void saveConfiguration(); }}
                                            className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50"
                                        >
                                            {loading ? t('email.settings.saving') : <><Save size={14} /> {t('email.settings.save')}</>}
                                        </button>
                                        {config.id ? (
                                            <button
                                                type="button"
                                                onClick={() => { void handleSetDefaultProfile(); }}
                                                disabled={Boolean(config.isDefault) || loading}
                                                className="px-3 py-1.5 text-sm bg-white text-gray-700 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
                                            >
                                                {t('email.settings.setDefault')}
                                            </button>
                                        ) : null}
                                        {config.id ? (
                                            <button
                                                type="button"
                                                onClick={() => { void handleDeleteProfile(); }}
                                                disabled={loading}
                                                className="px-3 py-1.5 text-sm bg-red-50 text-red-700 rounded-lg hover:bg-red-100 border border-red-200 inline-flex items-center gap-1.5 disabled:opacity-50"
                                            >
                                                <Trash2 size={14} />
                                                {t('email.settings.delete')}
                                            </button>
                                        ) : null}
                                    </div>
                                </div>
                            ) : null}

                            {profiles.length === 0 ? (
                                <div className="text-center py-10 bg-white rounded-xl border border-dashed border-gray-300">
                                    <p className="text-gray-500">{t('email.settings.noProfiles')}</p>
                                </div>
                            ) : (
                                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left border-collapse">
                                            <thead>
                                                <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                                                    <th className="px-4 py-3 font-medium">{t('email.settings.profile')}</th>
                                                    <th className="px-4 py-3 font-medium">{t('email.settings.mailbox')}</th>
                                                    <th className="px-4 py-3 font-medium">{t('email.settings.server')}</th>
                                                    <th className="px-4 py-3 font-medium">{t('email.settings.status')}</th>
                                                    <th className="px-4 py-3 font-medium">{t('email.settings.actions')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {profiles.map((profile) => (
                                                    <tr key={profile.id || profile.profileName} className="hover:bg-blue-50/20 transition-colors group">
                                                        <td className="px-4 py-3">
                                                            <div className="text-sm font-semibold text-gray-800">{profile.profileName || '-'}</div>
                                                            <div className="text-xs text-gray-500">{profile.senderName || '-'}</div>
                                                        </td>
                                                        <td className="px-4 py-3 text-sm text-gray-700">{profile.emailAddress || '-'}</td>
                                                        <td className="px-4 py-3 text-sm text-gray-700">{profile.imapHost || '-'}:{profile.imapPort || 993}</td>
                                                        <td className="px-4 py-3">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span
                                                                    className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${profile.isDefault ? 'bg-green-50 text-green-700 border-green-100' : 'bg-gray-100 text-gray-600 border-gray-200'
                                                                        }`}
                                                                >
                                                                    {profile.isDefault ? t('email.settings.default') : t('email.settings.secondary')}
                                                                </span>
                                                                <span
                                                                    className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${profile.hasImapPassword
                                                                        ? 'bg-blue-50 text-blue-700 border-blue-100'
                                                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                                                        }`}
                                                                >
                                                                    {profile.hasImapPassword ? t('email.settings.hasPassword') : t('email.settings.missingPassword')}
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handlePickProfile(profile)}
                                                                    disabled={!profile.id}
                                                                    className="p-1.5 bg-white text-blue-600 border border-gray-200 rounded shadow-sm hover:bg-blue-50 hover:border-blue-200 transition-colors disabled:opacity-50"
                                                                    title={t('email.settings.edit')}
                                                                >
                                                                    <Edit2 size={14} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setDisconnectTargetProfile(profile);
                                                                        setShowDisconnectConfirm(true);
                                                                    }}
                                                                    disabled={disconnecting || !profile.id}
                                                                    className="p-1.5 bg-white text-red-600 border border-gray-200 rounded shadow-sm hover:bg-red-50 hover:border-red-200 transition-colors disabled:opacity-50"
                                                                    title={t('email.settings.disconnect')}
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>

                    </>
                ) : null}

                {isAutoSyncTab ? (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <Timer size={16} /> {t('email.settings.mailAutoSync')}
                        </h3>
                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                            <div className="text-sm text-gray-600">
                                {t('email.settings.autoSyncEnabled')}
                            </div>
                            <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                                <input
                                    type="checkbox"
                                    checked={Boolean(config.mailAutoSync?.enabled)}
                                    onChange={(e) => handleAutoSyncToggle(e.target.checked)}
                                    className="rounded text-blue-600 focus:ring-blue-500"
                                />
                                {t('email.settings.enableAutoSync')}
                            </label>
                        </div>
                        <div className="max-w-[220px]">
                            <label className="block text-xs font-medium text-gray-500 mb-1">{t('email.settings.interval')}</label>
                            <select
                                value={String(config.mailAutoSync?.intervalMinutes || 2)}
                                onChange={handleAutoSyncIntervalChange}
                                disabled={!config.mailAutoSync?.enabled}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white disabled:bg-gray-100 disabled:text-gray-400"
                            >
                                <option value="1">{t('email.settings.oneMinute')}</option>
                                <option value="2">{t('email.settings.twoMinutes')}</option>
                                <option value="5">{t('email.settings.fiveMinutes')}</option>
                                <option value="10">{t('email.settings.tenMinutes')}</option>
                            </select>
                        </div>
                    </div>
                ) : null}

                {status.message && (
                    <div className={`p-4 rounded-lg flex items-center gap-2 ${status.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                        {status.type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />}
                        <span>{status.message}</span>
                    </div>
                )}
            </form>
            <ConfirmDialog
                isOpen={showDisconnectConfirm}
                title={t('email.settings.disconnectAccount')}
                message={t('email.settings.confirmDisconnect', { email: disconnectTargetProfile?.emailAddress?.trim() || config.emailAddress?.trim() || t('email.settings.thisMailbox') })}
                onConfirm={() => { void handleDisconnect(); }}
                onCancel={() => {
                    setShowDisconnectConfirm(false);
                    setDisconnectTargetProfile(null);
                }}
                variant="danger"
                confirmText={t('email.settings.disconnectConfirm')}
                cancelText={t('email.settings.cancelConfirm')}
                overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
                isLoading={disconnecting}
            />
        </div>
    );
};

export default EmailSettings;
