
import React, { useState, useEffect } from 'react';
import { X, Cloud, Key, Lock, CheckCircle, AlertCircle, Trash2, Plus, Globe, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { CloudCredential } from '../../types';
import { useDialog } from '../../hooks/useDialog';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import EmailVerificationDialog from '../uicontrols/EmailVerificationDialog';

interface CloudCredentialsModalProps {
    customerId: string;
    customerName: string;
    isOpen: boolean;
    onClose: () => void;
    allowedProviders?: CloudCredential['provider'][];
    filterProvider?: CloudCredential['provider'];
    title?: string;
    subtitle?: string;
    onCredentialsChanged?: () => void;
}

const ALL_PROVIDERS: CloudCredential['provider'][] = ['Aliyun', 'AWS', 'Azure', 'Tencent'];

const CloudCredentialsModal: React.FC<CloudCredentialsModalProps> = ({
    customerId,
    customerName,
    isOpen,
    onClose,
    allowedProviders,
    filterProvider,
    title,
    subtitle,
    onCredentialsChanged
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const providerOptions = allowedProviders && allowedProviders.length > 0 ? allowedProviders : ALL_PROVIDERS;
    const defaultProvider = providerOptions[0] || 'Aliyun';
    const canEditCosts = hasApiPermission(user, 'COSTS', 'EDIT');
    const canDeleteCosts = hasApiPermission(user, 'COSTS', 'DELETE');
    const [credentials, setCredentials] = useState<CloudCredential[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [newCredential, setNewCredential] = useState<Partial<CloudCredential>>({
        provider: defaultProvider,
        accessKeyId: '',
        accessKeySecret: '',
        region: 'cn-hangzhou',
        remark: ''
    });
    const [showForm, setShowForm] = useState(false);
    const [verificationOpen, setVerificationOpen] = useState(false);
    const [pendingAction, setPendingAction] = useState<{ type: 'save'; payload: Partial<CloudCredential> } | { type: 'delete'; payload: CloudCredential } | null>(null);

    useEffect(() => {
        if (isOpen && customerId) {
            loadCredentials();
        }
    }, [isOpen, customerId, filterProvider]);

    useEffect(() => {
        setNewCredential(prev => ({
            ...prev,
            provider: providerOptions.includes((prev.provider as CloudCredential['provider']) || defaultProvider)
                ? prev.provider
                : defaultProvider
        }));
    }, [defaultProvider, providerOptions]);

    const loadCredentials = async () => {
        setLoading(true);
        try {
            const res = await api.getCloudCredentials(customerId);
            const nextCredentials = filterProvider ? res.filter((item) => item.provider === filterProvider) : res;
            setCredentials(nextCredentials);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newCredential.provider || !newCredential.accessKeyId || !newCredential.accessKeySecret) {
            showError(t('cloud.error.missingRequired'));
            return;
        }
        if (!user?.email) {
            showError(t('cloud.error.adminEmailRequired'));
            return;
        }
        setPendingAction({ type: 'save', payload: newCredential });
        setVerificationOpen(true);
    };

    const executeSave = async (payload: Partial<CloudCredential>) => {
        setSaving(true);
        try {
            await api.saveCloudCredentials(customerId, payload);
            await loadCredentials();
            setShowForm(false);
            setNewCredential({ provider: defaultProvider, accessKeyId: '', accessKeySecret: '', region: 'cn-hangzhou', remark: '' });
            onCredentialsChanged?.();
        } catch (e) {
            console.error(e);
            showError(t('cloud.error.saveCredential'));
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteRequest = (credential: CloudCredential) => {
        if (!user?.email) {
            showError(t('cloud.error.adminEmailRequired'));
            return;
        }
        setPendingAction({ type: 'delete', payload: credential });
        setVerificationOpen(true);
    };

    const executeDelete = async (credential: CloudCredential) => {
        setSaving(true);
        try {
            await api.deleteCloudCredential(customerId, credential.id);
            await loadCredentials();
            onCredentialsChanged?.();
        } catch (e) {
            console.error(e);
            showError(t('cloud.error.deleteCredential'));
        } finally {
            setSaving(false);
        }
    };

    const handleSendVerificationCode = async () => {
        if (!user?.email || !pendingAction) {
            throw new Error('Missing admin email');
        }
        const actionName = pendingAction.type === 'save'
            ? `新增云凭证 / Add Cloud Credential (${customerName})`
            : `删除云凭证 / Delete Cloud Credential (${customerName})`;
        await api.sendActionCode(user.email, actionName);
    };

    const handleVerifyAction = async (code: string) => {
        if (!user?.email || !pendingAction) {
            throw new Error('Missing verification context');
        }
        await api.verifyActionCode(user.email, code.trim());
        if (pendingAction.type === 'save') {
            await executeSave(pendingAction.payload);
        } else {
            await executeDelete(pendingAction.payload);
        }
        setVerificationOpen(false);
        setPendingAction(null);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
                {/* Header */}
                <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                    <div className="flex items-center gap-3">
                        <div className="bg-white p-2 rounded-lg shadow-sm border border-gray-100">
                            <Key size={20} className="text-blue-600" />
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-800 text-lg">{title || t('cloud.title')}</h3>
                            <p className="text-xs text-gray-500">{subtitle || t('cloud.subtitle').replace('{name}', customerName)}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-gray-200 rounded-full text-gray-400 hover:text-gray-600 transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6 overflow-y-auto flex-1">
                    {!showForm ? (
                        <>
                            {loading ? (
                                <div className="text-center py-10 text-gray-400">{t('cloud.loading')}</div>
                            ) : credentials.length === 0 ? (
                                <div className="text-center py-12 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50">
                                    <Cloud size={48} className="mx-auto text-gray-300 mb-3" />
                                    <h4 className="text-gray-600 font-medium mb-1">{t('cloud.empty.title')}</h4>
                                    <p className="text-sm text-gray-400 mb-4">{t('cloud.empty.desc')}</p>
                                    {canEditCosts && (
                                        <button
                                            onClick={() => setShowForm(true)}
                                            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm shadow-md shadow-blue-200"
                                        >
                                            <Plus size={16} /> {t('cloud.btn.configure')}
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center mb-2">
                                        <div>
                                            <h4 className="font-bold text-gray-700">{t('cloud.list.title')}</h4>
                                            <p className="text-xs text-gray-500 mt-1">{customerName}</p>
                                        </div>
                                        {canEditCosts && (
                                            <button
                                                onClick={() => setShowForm(true)}
                                                className="text-sm text-blue-600 font-medium hover:bg-blue-50 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1"
                                            >
                                                <Plus size={14} /> {t('cloud.btn.add')}
                                            </button>
                                        )}
                                    </div>

                                    {credentials.map(cred => (
                                        <div key={cred.id} className="border border-gray-200 rounded-xl p-4 hover:border-blue-300 transition-colors group bg-white shadow-sm">
                                            <div className="flex justify-between items-start">
                                                <div className="flex items-center gap-3">
                                                    <div className={`p-2 rounded-lg ${cred.provider === 'Aliyun' ? 'bg-orange-50 text-orange-600' : 'bg-yellow-50 text-yellow-600'}`}>
                                                        <Cloud size={20} />
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <h5 className="font-bold text-gray-800">{cred.provider}</h5>
                                                            <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[10px] uppercase font-bold rounded-full flex items-center gap-1">
                                                                <CheckCircle size={10} /> {t('cloud.status.active')}
                                                            </span>
                                                        </div>
                                                        {cred.remark && (
                                                            <div className="mt-1 text-sm text-gray-600">{cred.remark}</div>
                                                        )}
                                                        <div className="flex items-center gap-4 mt-1 text-xs text-gray-500 font-mono">
                                                            <span className="flex items-center gap-1 bg-gray-100 px-2 py-0.5 rounded">
                                                                <Key size={10} /> {cred.accessKeyId}
                                                            </span>
                                                            <span className="flex items-center gap-1">
                                                                <Globe size={10} /> {t('cloud.region')} {cred.region || 'Global'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                                {canDeleteCosts && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteRequest(cred)}
                                                        className="text-gray-400 hover:text-red-500 p-2 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </>
                    ) : (
                        <form onSubmit={handleSave} className="space-y-4 animate-fade-in-up">
                            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex gap-3 text-sm text-blue-700 mb-4">
                                <AlertCircle size={20} className="shrink-0" />
                                <p>{t('cloud.alert.readonly')}</p>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="col-span-2 sm:col-span-1">
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">{t('cloud.form.provider')}</label>
                                    <div className="relative">
                                        <Cloud size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <select
                                            required
                                            value={newCredential.provider}
                                            onChange={e => setNewCredential({ ...newCredential, provider: e.target.value as any })}
                                            disabled={providerOptions.length === 1}
                                            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all text-sm font-medium"
                                        >
                                            {providerOptions.map((provider) => (
                                                <option key={provider} value={provider}>
                                                    {provider === 'Aliyun'
                                                        ? t('cloud.provider.aliyun')
                                                        : provider === 'AWS'
                                                            ? t('cloud.provider.aws')
                                                            : provider === 'Azure'
                                                                ? t('cloud.provider.azure')
                                                                : t('cloud.provider.tencent')}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="col-span-2 sm:col-span-1">
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">{t('cloud.form.regionId')}</label>
                                    <div className="relative">
                                        <Globe size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            type="text"
                                            placeholder={t('cloud.form.placeholder.region')}
                                            value={newCredential.region}
                                            onChange={e => setNewCredential({ ...newCredential, region: e.target.value })}
                                            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all text-sm"
                                        />
                                    </div>
                                </div>

                                <div className="col-span-2 sm:col-span-1">
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">{t('cloud.form.remark')}</label>
                                    <input
                                        type="text"
                                        placeholder={t('cloud.form.placeholder.remark')}
                                        value={newCredential.remark || ''}
                                        onChange={e => setNewCredential({ ...newCredential, remark: e.target.value })}
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all text-sm"
                                    />
                                </div>

                                <div className="col-span-2">
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">{t('cloud.form.keyId')}</label>
                                    <div className="relative">
                                        <Key size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            type="text"
                                            placeholder={t('cloud.form.placeholder.keyId')}
                                            value={newCredential.accessKeyId}
                                            onChange={e => setNewCredential({ ...newCredential, accessKeyId: e.target.value })}
                                            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all text-sm font-mono"
                                        />
                                    </div>
                                </div>

                                <div className="col-span-2">
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">{t('cloud.form.keySecret')}</label>
                                    <div className="relative">
                                        <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            type="password"
                                            placeholder={t('cloud.form.placeholder.keySecret')}
                                            value={newCredential.accessKeySecret}
                                            onChange={e => setNewCredential({ ...newCredential, accessKeySecret: e.target.value })}
                                            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all text-sm font-mono"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex gap-3 pt-4 border-t border-gray-100 mt-4">
                                <button
                                    type="button"
                                    onClick={() => setShowForm(false)}
                                    className="flex-1 py-2.5 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-colors"
                                >
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="flex-1 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200 disabled:opacity-70 disabled:cursor-not-allowed flex justify-center items-center gap-2"
                                >
                                    {saving && <Loader2 size={16} className="animate-spin" />}
                                    {t('cloud.btn.save')}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
            <EmailVerificationDialog
                isOpen={verificationOpen}
                title={pendingAction?.type === 'delete' ? t('cloud.verify.deleteTitle') : t('cloud.verify.saveTitle')}
                message={pendingAction?.type === 'delete' ? t('cloud.verify.deleteMessage') : t('cloud.verify.saveMessage')}
                userEmail={user?.email || ''}
                confirmText={pendingAction?.type === 'delete' ? t('cloud.verify.deleteConfirm') : t('cloud.verify.saveConfirm')}
                onCancel={() => {
                    setVerificationOpen(false);
                    setPendingAction(null);
                }}
                onSendCode={handleSendVerificationCode}
                onConfirm={handleVerifyAction}
            />
        </div>
    );
};

export default CloudCredentialsModal;
