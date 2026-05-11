
import React, { useState, useEffect } from 'react';
import { Mail, Server, Lock, Globe, Check, AlertTriangle, Loader2, Folder, RefreshCw, Play } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';

interface InvoiceEmailConfigModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const InvoiceEmailConfigModal: React.FC<InvoiceEmailConfigModalProps> = ({ isOpen, onClose }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const tt = (key: string, fallback: string) => {
        const value = t(key);
        return !value || value === key ? fallback : value;
    };

    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [runningMonitor, setRunningMonitor] = useState(false);
    const [loadingFolders, setLoadingFolders] = useState(false);
    const [folders, setFolders] = useState<Array<{ id: number; path: string }>>([]);

    // Config state
    const [config, setConfig] = useState({
        emailAddress: '',
        emailPassword: '', // Shared password
        senderName: '',

        imapHost: '',
        imapPort: 993,
        imapTls: true,

        smtpHost: '',
        smtpPort: 465,
        smtpTls: true,
        invoiceFolder: 'INBOX',
        invoiceAutomation: {
            enabled: false,
            autoParse: true,
            senderIncludes: '',
            subjectIncludes: ''
        }
    });

    useEffect(() => {
        if (isOpen) {
            loadConfig();
            void loadFolders();
        }
    }, [isOpen]);

    const loadConfig = async () => {
        setLoading(true);
        try {
            const data = await api.getEmailConfig();
            if (data) {
                setConfig(prev => ({
                    ...prev,
                    emailAddress: data.emailAddress || '',
                    // Password is not returned by API for security
                    emailPassword: '',
                    senderName: data.senderName || '',

                    imapHost: data.imapHost || '',
                    imapPort: data.imapPort || 993,
                    imapTls: data.imapTls !== undefined ? data.imapTls : true,

                    smtpHost: data.smtpHost || '',
                    smtpPort: data.smtpPort || 465,
                    smtpTls: data.smtpTls !== undefined ? data.smtpTls : true,
                    invoiceFolder: data.invoiceFolder || 'INBOX',
                    invoiceAutomation: {
                        enabled: Boolean(data?.invoiceAutomation?.enabled),
                        autoParse: data?.invoiceAutomation?.autoParse !== false,
                        senderIncludes: data?.invoiceAutomation?.senderIncludes || '',
                        subjectIncludes: data?.invoiceAutomation?.subjectIncludes || ''
                    }
                }));
            }
        } catch (error) {
            console.error('Failed to load email config:', error);
            showNotification(tt('expense.invoiceEmail.loadConfigFailed', 'Failed to load email configuration'), 'error');
        } finally {
            setLoading(false);
        }
    };

    const loadFolders = async () => {
        setLoadingFolders(true);
        try {
            const data = await api.getEmailFolders();
            const list = Array.isArray(data) ? data : [];
            setFolders(list.map((f: any) => ({ id: f.id, path: f.path })));
        } catch {
            setFolders([]);
        } finally {
            setLoadingFolders(false);
        }
    };

    const syncFolders = async () => {
        setLoadingFolders(true);
        try {
            const result = await api.syncEmailFolders();
            const list = Array.isArray(result?.folders) ? result.folders : [];
            setFolders(list.map((f: any) => ({ id: f.id, path: f.path || f.fullPath || f.name })));
            showNotification(tt('expense.invoiceEmail.syncFoldersSuccess', 'Folders synchronized successfully'), 'success');
        } catch (error: any) {
            showNotification(error?.message || tt('expense.invoiceEmail.syncFoldersFailed', 'Failed to sync folders'), 'error');
        } finally {
            setLoadingFolders(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        const checked = (e.target as HTMLInputElement).checked;
        if (name.startsWith('invoiceAutomation.')) {
            const key = name.replace('invoiceAutomation.', '');
            setConfig(prev => ({
                ...prev,
                invoiceAutomation: {
                    ...prev.invoiceAutomation,
                    [key]: type === 'checkbox' ? checked : value
                }
            }));
            return;
        }
        setConfig(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value
        }));
    };

    const handleTestConnection = async () => {
        if (!config.emailAddress || !config.emailPassword || !config.imapHost) {
            showNotification(tt('expense.invoiceEmail.fillRequiredForTest', 'Please fill in email, password and IMAP server details'), 'warning');
            return;
        }

        setTesting(true);
        try {
            const result = await api.testEmailConnection(config);
            if (result.success) {
                showNotification(tt('expense.invoiceEmail.connectionSuccess', 'Connection successful!'), 'success');
            } else {
                showNotification(`${tt('expense.invoiceEmail.connectionFailed', 'Connection failed')}: ${result.error}`, 'error');
            }
        } catch (error: any) {
            showNotification(error.message || tt('expense.invoiceEmail.connectionTestFailed', 'Connection test failed'), 'error');
        } finally {
            setTesting(false);
        }
    };

    const handleSave = async () => {
        if (!config.emailAddress || !config.imapHost) {
            showNotification(tt('expense.invoiceEmail.requiredEmailAndImap', 'Email address and IMAP host are required'), 'warning');
            return;
        }

        setSaving(true);
        try {
            // If password is empty, don't send it (keep existing)
            // But for new config it might be needed. Backend handles this logic.
            // Wait, if I don't send password, backend sees empty string or undefined?
            // api.saveEmailConfig expects object.

            const payload = { ...config };
            if (!payload.emailPassword) {
                delete (payload as any).emailPassword;
            }
            await api.saveEmailConfig(payload, { scope: 'invoice' });
            showNotification(tt('expense.invoiceEmail.saveConfigSuccess', 'Email configuration saved successfully'), 'success');
            onClose();
        } catch (error: any) {
            console.error('Save error:', error);
            showNotification(error.message || tt('expense.invoiceEmail.saveConfigFailed', 'Failed to save configuration'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const runMonitorNow = async () => {
        setRunningMonitor(true);
        try {
            const result = await api.runInvoiceMonitor(30);
            if (result?.skipped) {
                showNotification(result?.reason || tt('expense.invoiceEmail.monitorSkipped', 'Monitoring is disabled for this user'), 'info');
                return;
            }
            const s = result?.summary || {};
            showNotification(
                tt('expense.invoiceEmail.monitorRunResult', `Monitor done: imported ${s.imported || 0}, parsed ${s.parsed || 0}, skipped ${s.skipped || 0}`),
                'success'
            );
        } catch (error: any) {
            showNotification(error?.message || tt('expense.invoiceEmail.monitorRunFailed', 'Failed to run invoice monitor'), 'error');
        } finally {
            setRunningMonitor(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={tt('expense.invoiceEmail.title', 'Invoice Mail Configuration')}
            subtitle={tt('expense.invoiceEmail.subtitleDrawer', 'Configure IMAP settings for invoice retrieval')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<Mail size={22} />}
            footerLeftActions={[
                {
                    label: tt('expense.invoiceEmail.testConnection', 'Test Connection'),
                    onClick: handleTestConnection,
                    icon: testing ? <Loader2 size={16} className="animate-spin" /> : <Server size={16} />,
                    disabled: testing || loading || !config.emailAddress || !config.emailPassword,
                    variant: 'secondary'
                },
                {
                    label: tt('expense.invoiceEmail.runMonitorNow', 'Run Monitor Now'),
                    onClick: runMonitorNow,
                    icon: runningMonitor ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />,
                    disabled: runningMonitor || loading,
                    variant: 'secondary'
                }
            ]}
            footerRightActions={[
                { label: tt('common.cancel', 'Cancel'), onClick: onClose, variant: 'secondary' },
                {
                    label: tt('expense.invoiceEmail.saveConfiguration', 'Save Configuration'),
                    onClick: handleSave,
                    icon: saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />,
                    disabled: saving || loading,
                    variant: 'primary'
                }
            ]}
        >
            {loading ? (
                <div className="flex justify-center py-12">
                    <Loader2 className="animate-spin text-blue-600" size={32} />
                </div>
            ) : (
                <div className="space-y-6">
                    <section className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2"><Lock size={16} className="text-blue-500" />{tt('expense.invoiceEmail.accountCredentials', 'Account Credentials')}</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="md:col-span-2">
                                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.emailAddress', 'Email Address')}</label>
                                <input type="email" name="emailAddress" value={config.emailAddress} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={tt('expense.invoiceEmail.emailPlaceholder', 'invoices@company.com')} />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.password', 'Password')}</label>
                                <input type="password" name="emailPassword" value={config.emailPassword} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={config.emailPassword ? '••••••••' : tt('expense.invoiceEmail.enterPassword', 'Enter password')} />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.senderNameOptional', 'Sender Name (Optional)')}</label>
                                <input type="text" name="senderName" value={config.senderName} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={tt('expense.invoiceEmail.senderPlaceholder', 'Finance Department')} />
                            </div>
                        </div>
                    </section>

                    <section className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2"><Folder size={16} className="text-yellow-500" />{tt('expense.invoiceEmail.folderConfiguration', 'Folder Configuration')}</h3>
                            <button type="button" onClick={syncFolders} disabled={loadingFolders} className="text-xs flex items-center gap-1 text-blue-600 hover:text-blue-700 disabled:opacity-50"><RefreshCw size={12} className={loadingFolders ? 'animate-spin' : ''} />{tt('expense.invoiceEmail.syncFolders', 'Sync Folders')}</button>
                        </div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.invoiceSourceFolder', 'Invoice Source Folder')}</label>
                        <StandardCombox
                            options={[
                                { value: 'INBOX', label: tt('expense.invoiceEmail.inboxDefault', 'INBOX (Default)') },
                                ...folders
                                    .filter((f) => f.path !== 'INBOX')
                                    .map((f) => ({ value: f.path, label: f.path }))
                            ]}
                            value={config.invoiceFolder}
                            onChange={(next) => {
                                if (typeof next === 'string') {
                                    setConfig((prev) => ({ ...prev, invoiceFolder: next }));
                                }
                            }}
                            disabled={loadingFolders}
                        />
                    </section>

                    <section className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-800">{tt('expense.invoiceEmail.automationTitle', 'Automation Parsing Logic')}</h3>
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                            <input type="checkbox" name="invoiceAutomation.enabled" checked={config.invoiceAutomation.enabled} onChange={handleChange} className="w-4 h-4 text-blue-600 rounded" />
                            {tt('expense.invoiceEmail.monitorEnabled', 'Enable invoice monitoring for this user')}
                        </label>
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                            <input type="checkbox" name="invoiceAutomation.autoParse" checked={config.invoiceAutomation.autoParse} onChange={handleChange} className="w-4 h-4 text-blue-600 rounded" />
                            {tt('expense.invoiceEmail.autoParseEnabled', 'Auto parse imported invoice attachments')}
                        </label>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.senderFilter', 'Sender Contains (Optional)')}</label>
                                <input type="text" name="invoiceAutomation.senderIncludes" value={config.invoiceAutomation.senderIncludes} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="billing@" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.subjectFilter', 'Subject Contains (Optional)')}</label>
                                <input type="text" name="invoiceAutomation.subjectIncludes" value={config.invoiceAutomation.subjectIncludes} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="invoice" />
                            </div>
                        </div>
                    </section>

                    <section className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2"><Server size={16} className="text-purple-500" />{tt('expense.invoiceEmail.incomingImap', 'Incoming Mail (IMAP)')}</h3>
                        <div className="grid grid-cols-12 gap-4">
                            <div className="col-span-8"><label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.imapHost', 'IMAP Host')}</label><input type="text" name="imapHost" value={config.imapHost} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={tt('expense.invoiceEmail.imapHostPlaceholder', 'imap.example.com')} /></div>
                            <div className="col-span-4"><label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.port', 'Port')}</label><input type="number" name="imapPort" value={config.imapPort} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" /></div>
                            <label className="col-span-12 flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" name="imapTls" checked={config.imapTls} onChange={handleChange} className="w-4 h-4 text-blue-600 rounded" />{tt('expense.invoiceEmail.useTlsSsl', 'Use TLS/SSL')}</label>
                        </div>
                    </section>

                    <section className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2"><Globe size={16} className="text-green-500" />{tt('expense.invoiceEmail.outgoingSmtp', 'Outgoing Mail (SMTP)')}</h3>
                        <div className="grid grid-cols-12 gap-4">
                            <div className="col-span-8"><label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.smtpHost', 'SMTP Host')}</label><input type="text" name="smtpHost" value={config.smtpHost} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={tt('expense.invoiceEmail.smtpHostPlaceholder', 'smtp.example.com')} /></div>
                            <div className="col-span-4"><label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.port', 'Port')}</label><input type="number" name="smtpPort" value={config.smtpPort} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" /></div>
                            <label className="col-span-12 flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" name="smtpTls" checked={config.smtpTls} onChange={handleChange} className="w-4 h-4 text-blue-600 rounded" />{tt('expense.invoiceEmail.useTlsSsl', 'Use TLS/SSL')}</label>
                        </div>
                    </section>

                    <div className="bg-yellow-50 p-3 rounded-md flex items-start gap-2 text-yellow-700 text-xs">
                        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                        <p>{tt('expense.invoiceEmail.helpText', 'Make sure your email provider allows IMAP/SMTP access. For Gmail, you may need to use an "App Password".')}</p>
                    </div>
                </div>
            )}
        </StandardDrawer>
    );
};

export default InvoiceEmailConfigModal;
