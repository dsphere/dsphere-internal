import React, { useState, useEffect } from 'react';
import { Save, RefreshCw, Plus, Trash2, Folder, Server, Lock, Check, AlertCircle } from 'lucide-react';
import { JobPosting } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface RecruitmentSettingsProps {
    jobs: JobPosting[];
}

interface SettingsData {
    id?: number;
    imap_host: string;
    imap_port: number;
    imap_user: string;
    imap_password?: string;
    is_active: boolean;
    max_emails_per_cycle: number;
    folder_config: FolderConfig[];
}

interface FolderConfig {
    folder: string;
    jobId: number | null;
}

const RecruitmentSettings: React.FC<RecruitmentSettingsProps> = ({ jobs }) => {
    const { t } = useLanguage();
    const [settings, setSettings] = useState<SettingsData>({
        imap_host: '',
        imap_port: 993,
        imap_user: '',
        imap_password: '',
        is_active: false,
        max_emails_per_cycle: 20,
        folder_config: []
    });
    const [loading, setLoading] = useState(false);
    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

    useEffect(() => {
        fetchSettings();
    }, []);

    const fetchSettings = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/recruitment/settings');
            const data = await res.json();
            if (data && Object.keys(data).length > 0) {
                // Ensure array
                if (!data.folder_config) data.folder_config = [];
                // Password comes decrypted or masked.
                setSettings(data);
            }
        } catch (error) {
            console.error("Failed to fetch settings", error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/recruitment/settings', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(settings)
            });
            const data = await res.json();
            if (data.error) {
                setTestResult({ success: false, message: data.error });
            } else {
                setSettings(data);
                setTestResult({ success: true, message: t('recruitment.message.settingsSaved') });
            }
        } catch (error) {
            setTestResult({ success: false, message: t('recruitment.message.error') });
        } finally {
            setLoading(false);
        }
    };

    const handleTestConnection = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const res = await fetch('/api/recruitment/settings/test-connection', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(settings)
            });
            const data = await res.json();
            if (res.ok) {
                setTestResult({ success: true, message: t('recruitment.message.connectionSuccess') });
            } else {
                setTestResult({ success: false, message: data.details || data.error || t('recruitment.message.connectionFailed') });
            }
        } catch (error) {
            setTestResult({ success: false, message: t('recruitment.message.error') });
        } finally {
            setTesting(false);
        }
    };

    const addFolder = () => {
        setSettings({
            ...settings,
            folder_config: [...settings.folder_config, { folder: '', jobId: null }]
        });
    };

    const removeFolder = (index: number) => {
        const newFolders = [...settings.folder_config];
        newFolders.splice(index, 1);
        setSettings({ ...settings, folder_config: newFolders });
    };

    const updateFolder = (index: number, field: keyof FolderConfig, value: any) => {
        const newFolders = [...settings.folder_config];
        newFolders[index] = { ...newFolders[index], [field]: value };
        setSettings({ ...settings, folder_config: newFolders });
    };

    return (
        <div className="max-w-6xl mx-auto p-6">
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <h3 className="text-sm font-semibold text-blue-800 mb-1">{t('recruitment.settings.emailImportTitle')}</h3>
                <p className="text-sm text-blue-600">
                    {t('recruitment.settings.emailImportDesc')}
                </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                    <h2 className="text-xl font-bold text-gray-800 mb-6 flex items-center gap-2">
                        <Server size={24} className="text-purple-600" />
                        {t('recruitment.settings.imapConfig')}
                    </h2>

                    <div className="space-y-4 mb-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.settings.imapHost')}</label>
                                <input
                                    type="text"
                                    value={settings.imap_host || ''}
                                    onChange={e => setSettings({ ...settings, imap_host: e.target.value })}
                                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none"
                                    placeholder="imap.example.com"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.settings.imapPort')}</label>
                                <input
                                    type="number"
                                    value={settings.imap_port || 993}
                                    onChange={e => setSettings({ ...settings, imap_port: parseInt(e.target.value) })}
                                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none"
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.settings.emailUsername')}</label>
                                <input
                                    type="text"
                                    value={settings.imap_user || ''}
                                    onChange={e => setSettings({ ...settings, imap_user: e.target.value })}
                                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none"
                                    placeholder="careers@example.com"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.settings.password')}</label>
                                <div className="relative">
                                    <input
                                        type="password"
                                        value={settings.imap_password || ''}
                                        onChange={e => setSettings({ ...settings, imap_password: e.target.value })}
                                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none"
                                        placeholder={settings.id ? "••••••••" : t('recruitment.settings.enterPassword')}
                                    />
                                    <Lock size={16} className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="mb-6">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('recruitment.settings.maxEmailsPerCycle')}</label>
                        <input
                            type="number"
                            min="1"
                            max="100"
                            value={settings.max_emails_per_cycle || 20}
                            onChange={e => setSettings({ ...settings, max_emails_per_cycle: parseInt(e.target.value) || 20 })}
                            className="w-full md:w-48 px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none"
                        />
                        <p className="text-xs text-gray-500 mt-1">{t('recruitment.settings.maxEmailsHint')}</p>
                    </div>

                    <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                        <div className="flex items-center gap-3">
                            <label className="relative inline-flex items-center cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={settings.is_active || false}
                                    onChange={e => setSettings({ ...settings, is_active: e.target.checked })}
                                    className="sr-only peer"
                                />
                                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-purple-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
                                <span className="ml-3 text-sm font-medium text-gray-700">{t('recruitment.settings.activateMonitor')}</span>
                            </label>
                        </div>

                        <div className="flex items-center gap-3">
                            {testResult && (
                                <div className={`flex items-center gap-2 text-sm px-3 py-1 rounded-full ${testResult.success ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                    {testResult.success ? <Check size={14} /> : <AlertCircle size={14} />}
                                    {testResult.message}
                                </div>
                            )}
                            <button
                                onClick={handleTestConnection}
                                disabled={testing || loading}
                                className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-2 disabled:opacity-50"
                            >
                                {testing ? <RefreshCw className="animate-spin" size={16} /> : <RefreshCw size={16} />}
                                {t('recruitment.settings.testConnection')}
                            </button>
                        </div>
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                    <div className="flex items-center justify-between mb-6">
                        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                            <Folder size={24} className="text-purple-600" />
                            {t('recruitment.settings.folderMonitoring')}
                        </h2>
                        <button
                            onClick={addFolder}
                            className="p-2 bg-purple-50 text-purple-600 rounded-lg hover:bg-purple-100 transition-colors flex items-center gap-2 text-sm font-medium"
                        >
                            <Plus size={16} /> {t('recruitment.settings.addFolder')}
                        </button>
                    </div>

                    <div className="space-y-4">
                        {settings.folder_config && settings.folder_config.length > 0 ? (
                            settings.folder_config.map((folder, idx) => (
                                <div key={idx} className="flex flex-col md:flex-row gap-4 items-start md:items-center p-4 bg-gray-50 rounded-lg border border-gray-100 group">
                                    <div className="flex-1 w-full">
                                        <label className="block text-xs font-semibold text-gray-500 mb-1 uppercase">{t('recruitment.settings.folderName')}</label>
                                        <input
                                            type="text"
                                            value={folder.folder}
                                            onChange={e => updateFolder(idx, 'folder', e.target.value)}
                                            className="w-full px-3 py-2 bg-white border rounded-md focus:ring-1 focus:ring-purple-500 outline-none text-sm"
                                            placeholder="e.g. Inbox/Applications"
                                        />
                                    </div>
                                    <div className="w-8 flex items-center justify-center text-gray-400">
                                        →
                                    </div>
                                    <div className="flex-1 w-full">
                                        <label className="block text-xs font-semibold text-gray-500 mb-1 uppercase">{t('recruitment.settings.linkedJob')}</label>
                                        <select
                                            value={folder.jobId || ''}
                                            onChange={e => updateFolder(idx, 'jobId', e.target.value ? parseInt(e.target.value) : null)}
                                            className="w-full px-3 py-2 bg-white border rounded-md focus:ring-1 focus:ring-purple-500 outline-none text-sm"
                                        >
                                            <option value="">{t('recruitment.settings.noSpecificJob')}</option>
                                            {jobs.map(job => (
                                                <option key={job.id} value={job.id}>{job.title}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="pt-5">
                                        <button
                                            onClick={() => removeFolder(idx)}
                                            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div className="text-center py-8 text-gray-400 border-2 border-dashed border-gray-200 rounded-lg">
                                {t('recruitment.settings.noFoldersConfigured')}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="flex justify-end mt-6">
                <button
                    onClick={handleSave}
                    disabled={loading}
                    className="px-8 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-xl hover:from-purple-700 hover:to-blue-700 transition-all font-bold shadow-lg shadow-purple-200 flex items-center gap-2 disabled:opacity-70"
                >
                    {loading ? <RefreshCw className="animate-spin" size={20} /> : <Save size={20} />}
                    {t('recruitment.settings.saveConfiguration')}
                </button>
            </div>
        </div>
    );
};

export default RecruitmentSettings;
