import React, { useState, useEffect } from 'react';
import { Mail, Server, Lock, Globe, Check, AlertTriangle, Loader2, Folder, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';

interface InvoiceEmailConfigDrawerProps {
    isOpen: boolean;
    onClose: () => void;
}

const InvoiceEmailConfigDrawer: React.FC<InvoiceEmailConfigDrawerProps> = ({ isOpen, onClose }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const tt = (key: string, fallback: string) => {
        const value = t(key);
        return !value || value === key ? fallback : value;
    };

    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [loadingFolders, setLoadingFolders] = useState(false);
    const [folders, setFolders] = useState<any[]>([]);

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

        invoiceFolder: 'INBOX'
    });

    useEffect(() => {
        if (isOpen) {
            loadConfig();
            loadFolders();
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

                    invoiceFolder: data.invoiceFolder || 'INBOX'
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
            setFolders(data || []);
        } catch (error) {
            console.error('Failed to load email folders:', error);
            // Don't show error notification here to avoid annoyance if sync is needed first
        } finally {
            setLoadingFolders(false);
        }
    };

    const handleSyncFolders = async () => {
        setLoadingFolders(true);
        try {
            const result = await api.syncEmailFolders();
            if (result.success) {
                setFolders(result.folders);
                showNotification(tt('expense.invoiceEmail.syncFoldersSuccess', 'Folders synchronized successfully'), 'success');
            }
        } catch (error: any) {
            showNotification(error.message || tt('expense.invoiceEmail.syncFoldersFailed', 'Failed to sync folders'), 'error');
        } finally {
            setLoadingFolders(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        const checked = (e.target as HTMLInputElement).checked;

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
                // Refresh folders after successful connection if empty
                if (folders.length === 0) {
                    handleSyncFolders();
                }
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

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={() => {
                if (!saving) onClose();
            }}
            title={tt('expense.invoiceEmail.title', 'Invoice Mail Configuration')}
            subtitle={tt('expense.invoiceEmail.subtitleDrawer', 'Configure IMAP settings for invoice retrieval')}
            widthClass="w-full NormalDrawerWidth"
            headerIcon={<Mail size={22} />}
            footerLeftActions={[
                {
                    id: 'test-connection',
                    label: tt('expense.invoiceEmail.testConnection', 'Test Connection'),
                    onClick: handleTestConnection,
                    variant: 'secondary',
                    disabled: testing || loading || !config.emailAddress || !config.emailPassword,
                    icon: testing ? <Loader2 size={16} className="animate-spin" /> : <Server size={16} />
                }
            ]}
            footerRightActions={[
                {
                    id: 'cancel',
                    label: tt('common.cancel', 'Cancel'),
                    onClick: onClose,
                    variant: 'secondary'
                },
                {
                    id: 'save',
                    label: tt('expense.invoiceEmail.saveConfiguration', 'Save Configuration'),
                    onClick: handleSave,
                    variant: 'primary',
                    disabled: saving || loading,
                    icon: saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />
                }
            ]}
        >
                <div className="space-y-6">
                    {loading ? (
                        <div className="flex justify-center py-12">
                            <Loader2 className="animate-spin text-blue-600" size={32} />
                        </div>
                    ) : (
                        <>
                            {/* Account Info */}
                            <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2 pb-2 border-b border-gray-100">
                                    <Lock size={16} className="text-blue-500" /> {tt('expense.invoiceEmail.accountCredentials', 'Account Credentials')}
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="col-span-2">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.emailAddress', 'Email Address')}</label>
                                        <div className="relative">
                                            <Mail className="absolute left-3 top-2.5 text-gray-400" size={16} />
                                            <input
                                                type="email"
                                                name="emailAddress"
                                                value={config.emailAddress}
                                                onChange={handleChange}
                                                className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                                                placeholder={tt('expense.invoiceEmail.emailPlaceholder', 'invoices@company.com')}
                                            />
                                        </div>
                                    </div>
                                    <div className="col-span-2 md:col-span-1">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {tt('expense.invoiceEmail.password', 'Password')}
                                            <span className="text-xs font-normal text-gray-500 ml-2">{tt('expense.invoiceEmail.passwordSharedHint', '(Shared for IMAP & SMTP)')}</span>
                                        </label>
                                        <div className="relative">
                                            <Lock className="absolute left-3 top-2.5 text-gray-400" size={16} />
                                            <input
                                                type="password"
                                                name="emailPassword"
                                                value={config.emailPassword}
                                                onChange={handleChange}
                                                className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                                                placeholder={config.emailPassword ? '••••••••' : tt('expense.invoiceEmail.enterPassword', 'Enter password')}
                                            />
                                        </div>
                                    </div>
                                    <div className="col-span-2 md:col-span-1">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.senderNameOptional', 'Sender Name (Optional)')}</label>
                                        <input
                                            type="text"
                                            name="senderName"
                                            value={config.senderName}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                                            placeholder={tt('expense.invoiceEmail.senderPlaceholder', 'Finance Department')}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Folder Settings */}
                            <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <div className="flex justify-between items-center pb-2 border-b border-gray-100">
                                    <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                                        <Folder size={16} className="text-yellow-500" /> {tt('expense.invoiceEmail.folderConfiguration', 'Folder Configuration')}
                                    </h3>
                                    <button
                                        onClick={handleSyncFolders}
                                        disabled={loadingFolders || !config.emailAddress}
                                        className="text-xs flex items-center gap-1 text-blue-600 hover:text-blue-700 disabled:opacity-50"
                                    >
                                        <RefreshCw size={12} className={loadingFolders ? "animate-spin" : ""} />
                                        {tt('expense.invoiceEmail.syncFolders', 'Sync Folders')}
                                    </button>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.invoiceSourceFolder', 'Invoice Source Folder')}</label>
                                    <p className="text-xs text-gray-500 mb-2">{tt('expense.invoiceEmail.invoiceSourceFolderHelp', 'Select the folder where invoices are received. Default is INBOX.')}</p>

                                    <div>
                                        <StandardCombox
                                            options={[
                                                { value: 'INBOX', label: tt('expense.invoiceEmail.inboxDefault', 'INBOX (Default)') },
                                                ...folders
                                                    .filter((f) => f.path !== 'INBOX')
                                                    .map((folder) => ({ value: folder.path, label: folder.path }))
                                            ]}
                                            value={config.invoiceFolder}
                                            onChange={(next) => {
                                                if (typeof next === 'string') {
                                                    setConfig((prev) => ({ ...prev, invoiceFolder: next }));
                                                }
                                            }}
                                            disabled={loadingFolders}
                                        />
                                    </div>
                                    {folders.length === 0 && !loadingFolders && (
                                        <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
                                            <AlertTriangle size={12} />
                                            {tt('expense.invoiceEmail.noFoldersFound', 'No folders found. Try syncing folders or test connection first.')}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* IMAP Settings */}
                            <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2 pb-2 border-b border-gray-100">
                                    <Server size={16} className="text-purple-500" /> {tt('expense.invoiceEmail.incomingImap', 'Incoming Mail (IMAP)')}
                                </h3>
                                <div className="grid grid-cols-12 gap-4">
                                    <div className="col-span-8">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.imapHost', 'IMAP Host')}</label>
                                        <input
                                            type="text"
                                            name="imapHost"
                                            value={config.imapHost}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={tt('expense.invoiceEmail.imapHostPlaceholder', 'imap.example.com')}
                                        />
                                    </div>
                                    <div className="col-span-4">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.port', 'Port')}</label>
                                        <input
                                            type="number"
                                            name="imapPort"
                                            value={config.imapPort}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder="993"
                                        />
                                    </div>
                                    <div className="col-span-12">
                                        <label className="flex items-center gap-2 cursor-pointer p-2 hover:bg-gray-50 rounded-lg transition-colors">
                                            <input
                                                type="checkbox"
                                                name="imapTls"
                                                checked={config.imapTls}
                                                onChange={handleChange}
                                                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                                            />
                                            <span className="text-sm text-gray-700">{tt('expense.invoiceEmail.useTlsSslEncryption', 'Use TLS/SSL Encryption')}</span>
                                        </label>
                                    </div>
                                </div>
                            </div>

                            {/* SMTP Settings */}
                            <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2 pb-2 border-b border-gray-100">
                                    <Globe size={16} className="text-green-500" /> {tt('expense.invoiceEmail.outgoingSmtp', 'Outgoing Mail (SMTP)')}
                                </h3>
                                <div className="grid grid-cols-12 gap-4">
                                    <div className="col-span-8">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.smtpHost', 'SMTP Host')}</label>
                                        <input
                                            type="text"
                                            name="smtpHost"
                                            value={config.smtpHost}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={tt('expense.invoiceEmail.smtpHostPlaceholder', 'smtp.example.com')}
                                        />
                                    </div>
                                    <div className="col-span-4">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('expense.invoiceEmail.port', 'Port')}</label>
                                        <input
                                            type="number"
                                            name="smtpPort"
                                            value={config.smtpPort}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder="465"
                                        />
                                    </div>
                                    <div className="col-span-12">
                                        <label className="flex items-center gap-2 cursor-pointer p-2 hover:bg-gray-50 rounded-lg transition-colors">
                                            <input
                                                type="checkbox"
                                                name="smtpTls"
                                                checked={config.smtpTls}
                                                onChange={handleChange}
                                                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                                            />
                                            <span className="text-sm text-gray-700">{tt('expense.invoiceEmail.useTlsSslEncryption', 'Use TLS/SSL Encryption')}</span>
                                        </label>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3">
                                <div className="bg-blue-100 p-1.5 rounded-full text-blue-600 mt-0.5">
                                    <AlertTriangle size={16} />
                                </div>
                                <div>
                                    <h5 className="text-sm font-medium text-blue-800 mb-1">{tt('expense.invoiceEmail.configurationHelp', 'Configuration Help')}</h5>
                                    <p className="text-xs text-blue-700 leading-relaxed">
                                        {tt('expense.invoiceEmail.configurationHelpText', 'Ensure your email provider allows IMAP/SMTP access. For Gmail, Google Workspace, or Outlook, you may need to generate an "App Password" if 2FA is enabled.')}
                                    </p>
                                </div>
                            </div>
                        </>
                    )}
                </div>
        </StandardDrawer>
    );
};

export default InvoiceEmailConfigDrawer;
