import React, { useState } from 'react';
import { Download, Upload, AlertTriangle, FileJson, CheckCircle, Mail, Shield } from 'lucide-react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

interface DataMaintenanceSettingsProps {
  className?: string;
}

const DataMaintenanceSettings: React.FC<DataMaintenanceSettingsProps> = ({ className }) => {
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const [importing, setImporting] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [showImportConfirm, setShowImportConfirm] = useState(false);

    // Verification state for export
    const [exportVerificationCode, setExportVerificationCode] = useState('');
    const [exportCodeSent, setExportCodeSent] = useState(false);
    const [sendingExportCode, setSendingExportCode] = useState(false);

    // Verification state for import
    const [importVerificationCode, setImportVerificationCode] = useState('');
    const [importCodeSent, setImportCodeSent] = useState(false);
    const [sendingImportCode, setSendingImportCode] = useState(false);

    const getUserEmail = () => {
        const user = localStorage.getItem('dsphere_user');
        if (user) {
            const parsedUser = JSON.parse(user);
            return parsedUser.email;
        }
        return '';
    };

    const handleSendExportCode = async () => {
        const email = getUserEmail();
        if (!email) {
            showNotification('User email not found. Please log in again.', 'error');
            return;
        }

        setSendingExportCode(true);
        try {
            await api.sendLoginCode(email);
            setExportCodeSent(true);
            showNotification('Verification code sent to your email', 'success');
        } catch (error) {
            console.error(error);
            showNotification('Failed to send verification code', 'error');
        } finally {
            setSendingExportCode(false);
        }
    };

    const handleSendImportCode = async () => {
        const email = getUserEmail();
        if (!email) {
            showNotification('User email not found. Please log in again.', 'error');
            return;
        }

        setSendingImportCode(true);
        try {
            await api.sendLoginCode(email);
            setImportCodeSent(true);
            showNotification('Verification code sent to your email', 'success');
        } catch (error) {
            console.error(error);
            showNotification('Failed to send verification code', 'error');
        } finally {
            setSendingImportCode(false);
        }
    };

    const handleExport = async () => {
        const email = getUserEmail();
        if (!email) {
            showNotification('User email not found. Please log in again.', 'error');
            return;
        }

        if (!exportVerificationCode || exportVerificationCode.length !== 6) {
            showNotification('Please enter a valid 6-digit verification code', 'error');
            return;
        }

        setExporting(true);
        try {
            await api.exportSystemData(email, exportVerificationCode);
            showNotification('System data export started successfully', 'success');
            setExportVerificationCode('');
            setExportCodeSent(false);
        } catch (error) {
            console.error(error);
            showNotification(error.message || 'Failed to export data', 'error');
        } finally {
            setExporting(false);
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setSelectedFile(e.target.files[0]);
        }
    };

    const handleImport = async () => {
        if (!selectedFile) return;

        const email = getUserEmail();
        if (!email) {
            showNotification('User email not found. Please log in again.', 'error');
            return;
        }

        if (!importVerificationCode || importVerificationCode.length !== 6) {
            showNotification('Please enter a valid 6-digit verification code', 'error');
            return;
        }

        setShowImportConfirm(true);
    };

    const confirmImport = async () => {
        if (!selectedFile) return;
        const email = getUserEmail();

        setShowImportConfirm(false);
        setImporting(true);
        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                if (event.target?.result) {
                    const jsonData = JSON.parse(event.target.result as string);
                    await api.importSystemData(jsonData, email, importVerificationCode);
                    showNotification('System data imported successfully and database restored.', 'success');
                    setSelectedFile(null);
                    setImportVerificationCode('');
                    setImportCodeSent(false);
                    // Optionally refresh page or logout
                }
            } catch (error) {
                console.error(error);
                showNotification(`Import failed: ${error.message || 'Unknown error'}`, 'error');
            } finally {
                setImporting(false);
            }
        };
        reader.readAsText(selectedFile);
    };

    return (
        <div className={`space-y-8 animate-fade-in ${className || ''}`}>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                <div className="flex items-start gap-4 mb-6">
                    <div className="p-3 bg-blue-50 text-blue-600 rounded-lg">
                        <Download size={24} />
                    </div>
                    <div className="flex-1">
                        <div className="flex items-center gap-2">
                            <h3 className="text-lg font-semibold text-gray-800">Export System Data</h3>
                            <span className="px-2 py-0.5 bg-blue-100 text-blue-600 text-xs font-bold rounded uppercase tracking-wide flex items-center gap-1">
                                <Shield size={12} />
                                Verified
                            </span>
                        </div>
                        <p className="text-gray-500 text-sm mt-1">
                            Download a full backup of the system database, including customers, orders, quotes, and settings.
                            The file will be in JSON format.
                        </p>
                    </div>
                </div>

                <div className="space-y-4">
                    {/* Verification Code Section */}
                    <div className="bg-blue-50 p-4 rounded-lg border border-blue-100">
                        <div className="flex items-center gap-2 mb-3">
                            <Mail size={16} className="text-blue-600" />
                            <span className="text-sm font-semibold text-blue-900">Email Verification Required</span>
                        </div>

                        <div className="flex gap-3">
                            {!exportCodeSent ? (
                                <button
                                    onClick={handleSendExportCode}
                                    disabled={sendingExportCode}
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-70 disabled:cursor-not-allowed"
                                >
                                    {sendingExportCode ? (
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <Mail size={16} />
                                    )}
                                    {sendingExportCode ? 'Sending...' : 'Send Verification Code'}
                                </button>
                            ) : (
                                <>
                                    <input
                                        type="text"
                                        placeholder="Enter 6-digit code"
                                        value={exportVerificationCode}
                                        onChange={(e) => setExportVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-center text-lg font-mono tracking-widest"
                                        maxLength={6}
                                    />
                                    <button
                                        onClick={handleSendExportCode}
                                        disabled={sendingExportCode}
                                        className="px-4 py-2 text-blue-600 hover:text-blue-700 text-sm font-medium"
                                    >
                                        Resend Code
                                    </button>
                                </>
                            )}
                        </div>

                        {exportCodeSent && (
                            <p className="text-xs text-blue-600 mt-2 flex items-center gap-1">
                                <CheckCircle size={12} />
                                Code sent to your email. Please check your inbox.
                            </p>
                        )}
                    </div>

                    <button
                        onClick={handleExport}
                        disabled={exporting || !exportCodeSent || exportVerificationCode.length !== 6}
                        className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium border border-blue-600 disabled:opacity-70 disabled:cursor-not-allowed w-full justify-center"
                    >
                        {exporting ? (
                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                            <Download size={18} />
                        )}
                        {exporting ? 'Exporting...' : 'Export Data Backup'}
                    </button>
                </div>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-red-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-red-50 rounded-full translate-x-8 -translate-y-8"></div>

                <div className="flex items-start gap-4 mb-6 relative z-10">
                    <div className="p-3 bg-red-50 text-red-600 rounded-lg">
                        <Upload size={24} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-lg font-semibold text-gray-800">Import System Data</h3>
                            <span className="px-2 py-0.5 bg-red-100 text-red-600 text-xs font-bold rounded uppercase tracking-wide">
                                Admin Only
                            </span>
                        </div>
                        <p className="text-gray-500 text-sm mt-1 max-w-2xl">
                            Restore the system from a backup file.
                            <span className="font-bold text-red-600 block mt-1">
                                <AlertTriangle size={14} className="inline mr-1 mb-0.5" />
                                WARNING: This will ERASE all current data and replace it with the backup content.
                            </span>
                        </p>
                    </div>
                </div>

                <div className="space-y-4 relative z-10">
                    <div className="flex items-center justify-center w-full">
                        <label htmlFor="dropzone-file" className="flex flex-col items-center justify-center w-full h-32 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer bg-gray-50 hover:bg-gray-100 transition-colors">
                            <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                {selectedFile ? (
                                    <>
                                        <FileJson className="w-8 h-8 text-green-500 mb-2" />
                                        <p className="text-sm text-gray-700 font-medium">{selectedFile.name}</p>
                                        <p className="text-xs text-gray-500">{(selectedFile.size / 1024).toFixed(2)} KB</p>
                                    </>
                                ) : (
                                    <>
                                        <Upload className="w-8 h-8 text-gray-400 mb-2" />
                                        <p className="text-sm text-gray-500"><span className="font-semibold">Click to upload</span> backup JSON file</p>
                                    </>
                                )}
                            </div>
                            <input id="dropzone-file" type="file" className="hidden" accept=".json" onChange={handleFileChange} />
                        </label>
                    </div>

                    {/* Verification Code Section */}
                    {selectedFile && (
                        <div className="bg-red-50 p-4 rounded-lg border border-red-100">
                            <div className="flex items-center gap-2 mb-3">
                                <Mail size={16} className="text-red-600" />
                                <span className="text-sm font-semibold text-red-900">Email Verification Required</span>
                            </div>

                            <div className="flex gap-3">
                                {!importCodeSent ? (
                                    <button
                                        onClick={handleSendImportCode}
                                        disabled={sendingImportCode}
                                        className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium disabled:opacity-70 disabled:cursor-not-allowed"
                                    >
                                        {sendingImportCode ? (
                                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        ) : (
                                            <Mail size={16} />
                                        )}
                                        {sendingImportCode ? 'Sending...' : 'Send Verification Code'}
                                    </button>
                                ) : (
                                    <>
                                        <input
                                            type="text"
                                            placeholder="Enter 6-digit code"
                                            value={importVerificationCode}
                                            onChange={(e) => setImportVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent text-center text-lg font-mono tracking-widest"
                                            maxLength={6}
                                        />
                                        <button
                                            onClick={handleSendImportCode}
                                            disabled={sendingImportCode}
                                            className="px-4 py-2 text-red-600 hover:text-red-700 text-sm font-medium"
                                        >
                                            Resend Code
                                        </button>
                                    </>
                                )}
                            </div>

                            {importCodeSent && (
                                <p className="text-xs text-red-600 mt-2 flex items-center gap-1">
                                    <CheckCircle size={12} />
                                    Code sent to your email. Please check your inbox.
                                </p>
                            )}
                        </div>
                    )}

                    <div className="flex justify-end gap-3">
                        {selectedFile && (
                            <button
                                onClick={() => {
                                    setSelectedFile(null);
                                    setImportVerificationCode('');
                                    setImportCodeSent(false);
                                }}
                                className="px-4 py-2 text-gray-600 hover:text-gray-800 font-medium text-sm"
                            >
                                Cancel
                            </button>
                        )}
                        <button
                            onClick={handleImport}
                            disabled={!selectedFile || importing || !importCodeSent || importVerificationCode.length !== 6}
                            className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-white font-medium transition-colors shadow-sm
                                ${!selectedFile || importing || !importCodeSent || importVerificationCode.length !== 6
                                    ? 'bg-gray-300 cursor-not-allowed'
                                    : 'bg-red-600 hover:bg-red-700'
                                }`}
                        >
                            {importing ? (
                                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                                <AlertTriangle size={18} />
                            )}
                            {importing ? 'Restoring Data...' : 'Restore System Data'}
                        </button>
                    </div>
                </div>
            </div>

            <ConfirmDialog
                isOpen={showImportConfirm}
                title={t('dialog.confirmDelete.title')}
                message={t('settings.confirm.dataImportWarning')}
                onConfirm={confirmImport}
                onCancel={() => setShowImportConfirm(false)}
                variant="danger"
                confirmText={t('common.confirm')}
                cancelText={t('common.cancel')}
            />
        </div>
    );
};

export default DataMaintenanceSettings;
