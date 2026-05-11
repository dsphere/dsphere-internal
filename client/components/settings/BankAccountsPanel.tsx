
import React, { useState, useEffect } from 'react';
import { Wallet, Plus, Edit2, Trash2, X, Save, Building2, Phone, MapPin, FileText, CreditCard } from 'lucide-react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

export interface CompanyBankAccount {
    id: number;
    taxNumber: string;
    accountNumber: string;
    bankName: string;
    bankAddress: string;
    contactPhone: string;
    contactAddress: string;
}

export interface BankAccountsPanelProps {
    /** Called after create, update, or delete so parent can refresh read-only summaries. */
    onAccountsChanged?: () => void;
}

const BankAccountsPanel: React.FC<BankAccountsPanelProps> = ({ onAccountsChanged }) => {
    const { showNotification, showApiError } = useNotification();
    const { t } = useLanguage();
    const [accounts, setAccounts] = useState<CompanyBankAccount[]>([]);
    const [loading, setLoading] = useState(true);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);

    const [formData, setFormData] = useState<Partial<CompanyBankAccount>>({
        taxNumber: '',
        accountNumber: '',
        bankName: '',
        bankAddress: '',
        contactPhone: '',
        contactAddress: ''
    });
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [itemToDelete, setItemToDelete] = useState<number | null>(null);

    useEffect(() => {
        void loadAccounts();
    }, []);

    const loadAccounts = async () => {
        try {
            setLoading(true);
            const data = await api.getCompanyBankAccounts();
            setAccounts(data);
        } catch (error) {
            console.error(error);
            showApiError(error, t('settings.bank.notifications.loadFailed') || 'Failed to load bank accounts');
        } finally {
            setLoading(false);
        }
    };

    const handleAddKey = () => {
        setEditingId(null);
        setFormData({
            taxNumber: '',
            accountNumber: '',
            bankName: '',
            bankAddress: '',
            contactPhone: '',
            contactAddress: ''
        });
        setIsDrawerOpen(true);
    };

    const handleEdit = (account: CompanyBankAccount) => {
        setEditingId(account.id);
        setFormData({ ...account });
        setIsDrawerOpen(true);
    };

    const handleDelete = async (id: number) => {
        setItemToDelete(id);
        setDeleteConfirmOpen(true);
    };

    const confirmDelete = async () => {
        if (itemToDelete === null) return;
        try {
            await api.deleteCompanyBankAccount(itemToDelete.toString());
            setAccounts(prev => prev.filter(a => a.id !== itemToDelete));
            showNotification(t('settings.bank.notifications.deleted') || 'Bank account deleted', 'success');
            onAccountsChanged?.();
        } catch (error) {
            showNotification(t('settings.bank.notifications.deleteFailed') || 'Failed to delete bank account', 'error');
        } finally {
            setDeleteConfirmOpen(false);
            setItemToDelete(null);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            if (editingId) {
                const updated = await api.updateCompanyBankAccount({ ...formData, id: editingId });
                setAccounts(prev => prev.map(a => a.id === editingId ? { ...updated, ...formData } : a));
                showNotification(t('settings.bank.notifications.updated') || 'Bank account updated', 'success');
            } else {
                const created = await api.addCompanyBankAccount(formData);
                setAccounts(prev => [...prev, created]);
                showNotification(t('settings.bank.notifications.added') || 'Bank account added', 'success');
            }
            setIsDrawerOpen(false);
            onAccountsChanged?.();
        } catch (error) {
            showNotification(t('settings.bank.notifications.saveFailed') || 'Failed to save bank account', 'error');
        }
    };

    return (
        <div className="space-y-6 animate-fade-in">
            <div className="p-1">
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Wallet className="text-blue-600" size={20} />
                        <div>
                            <h3 className="font-semibold text-gray-800">{t('settings.bank.title') || 'Bank Accounts'}</h3>
                            <p className="text-xs text-gray-500">{t('settings.bank.subtitle') || 'Manage your company payment and billing details.'}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleAddKey}
                        className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm"
                    >
                        <Plus size={16} /> {t('settings.bank.addAccount') || 'Add Account'}
                    </button>
                </div>

                <div className="pt-6">
                    {loading ? (
                        <div className="text-center py-8 text-gray-500">{t('settings.bank.loading') || 'Loading accounts...'}</div>
                    ) : accounts.length === 0 ? (
                        <div className="text-center py-12 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50 text-gray-400">
                            <Wallet size={48} className="mx-auto mb-3 opacity-20" />
                            <p>{t('settings.bank.empty') || 'No bank accounts configured yet.'}</p>
                            <button type="button" onClick={handleAddKey} className="mt-2 text-blue-600 font-medium hover:underline">{t('settings.bank.addFirstAccount') || 'Add your first account'}</button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-4">
                            {accounts.map(account => (
                                <div key={account.id} className="border border-gray-200 rounded-xl p-5 hover:border-blue-300 transition-colors bg-white shadow-sm flex flex-col md:flex-row gap-6 relative group">
                                    <div className="flex-1 space-y-3">
                                        <div className="flex items-start justify-between">
                                            <div>
                                                <h4 className="font-bold text-gray-800 text-lg flex items-center gap-2">
                                                    <Building2 size={18} className="text-gray-400" />
                                                    {account.bankName}
                                                </h4>
                                                <p className="text-sm text-gray-500 flex items-center gap-1 mt-1">
                                                    <MapPin size={14} /> {account.bankAddress}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-lg border border-gray-100">
                                            <div>
                                                <p className="text-xs text-gray-500 uppercase font-semibold mb-1">{t('settings.bank.accountNumber') || 'Account Number'}</p>
                                                <p className="font-mono text-gray-800 font-medium text-lg tracking-tight select-all">{account.accountNumber}</p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500 uppercase font-semibold mb-1">{t('settings.bank.taxNumberId') || 'Tax Number (ID)'}</p>
                                                <p className="font-mono text-gray-800 font-medium select-all">{account.taxNumber}</p>
                                            </div>
                                        </div>

                                        <div className="flex gap-6 text-sm text-gray-600">
                                            <div className="flex items-center gap-2">
                                                <Phone size={14} className="text-gray-400" />
                                                <span>{account.contactPhone}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <MapPin size={14} className="text-gray-400" />
                                                <span className="truncate max-w-xs" title={account.contactAddress}>{account.contactAddress}</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="absolute top-4 right-4 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-white p-1 rounded-lg border border-gray-100 shadow-sm">
                                        <button
                                            type="button"
                                            onClick={() => handleEdit(account)}
                                            className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                            title={t('common.edit') || 'Edit'}
                                        >
                                            <Edit2 size={16} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDelete(account.id)}
                                            className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                            title={t('common.delete') || 'Delete'}
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {isDrawerOpen && (
                <>
                    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[60] transition-opacity" onClick={() => setIsDrawerOpen(false)} />
                    <div className="fixed inset-y-0 right-0 w-full md:w-[500px] bg-white shadow-2xl z-[70] transform transition-transform animate-slide-in flex flex-col">
                        <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
                            <h2 className="text-xl font-bold text-gray-800">
                                {editingId ? (t('settings.bank.editBankAccount') || 'Edit Bank Account') : (t('settings.bank.addBankAccount') || 'Add Bank Account')}
                            </h2>
                            <button type="button" onClick={() => setIsDrawerOpen(false)} className="p-2 rounded-full hover:bg-gray-200 text-gray-500">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6">
                            <form id="bank-form" onSubmit={handleSubmit} className="space-y-5">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.bank.bankNameRequired') || 'Bank Name *'}</label>
                                    <div className="relative">
                                        <Building2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            value={formData.bankName}
                                            onChange={e => setFormData({ ...formData, bankName: e.target.value })}
                                            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={t('settings.bank.placeholders.bankName') || 'e.g. Bank of China'}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.bank.bankAddressRequired') || 'Bank Address *'}</label>
                                    <div className="relative">
                                        <MapPin size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            value={formData.bankAddress}
                                            onChange={e => setFormData({ ...formData, bankAddress: e.target.value })}
                                            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={t('settings.bank.placeholders.bankAddress') || 'Branch Address'}
                                        />
                                    </div>
                                </div>

                                <div className="border-t border-gray-100 pt-4">
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.bank.accountNumberDigitsRequired') || 'Account Number (Digits Only) *'}</label>
                                    <div className="relative">
                                        <CreditCard size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            type="text"
                                            pattern="\d+"
                                            title={t('settings.bank.digitsOnly') || 'Digits only'}
                                            value={formData.accountNumber}
                                            onChange={e => {
                                                const val = e.target.value.replace(/\D/g, '');
                                                setFormData({ ...formData, accountNumber: val });
                                            }}
                                            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono"
                                            placeholder="000000000000"
                                        />
                                    </div>
                                    <p className="text-xs text-gray-500 mt-1">{t('settings.bank.digitsOnlyHint') || 'Enter digits only. Spaces and hyphens will be removed.'}</p>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.bank.taxNumberRequired') || 'Tax Number / ID *'}</label>
                                    <div className="relative">
                                        <FileText size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            value={formData.taxNumber}
                                            onChange={e => setFormData({ ...formData, taxNumber: e.target.value })}
                                            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono"
                                            placeholder={t('settings.bank.placeholders.taxId') || 'Tax ID'}
                                        />
                                    </div>
                                </div>

                                <div className="border-t border-gray-100 pt-4">
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.bank.contactPhoneRequired') || 'Contact Phone *'}</label>
                                    <div className="relative">
                                        <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            value={formData.contactPhone}
                                            onChange={e => setFormData({ ...formData, contactPhone: e.target.value })}
                                            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={t('settings.bank.placeholders.contactPhone') || '+1 234...'}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.bank.contactAddressRequired') || 'Contact Address *'}</label>
                                    <div className="relative">
                                        <MapPin size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            required
                                            value={formData.contactAddress}
                                            onChange={e => setFormData({ ...formData, contactAddress: e.target.value })}
                                            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                            placeholder={t('settings.bank.placeholders.contactAddress') || 'Billing Address'}
                                        />
                                    </div>
                                </div>
                            </form>
                        </div>

                        <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setIsDrawerOpen(false)}
                                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                            >
                                {t('common.cancel') || 'Cancel'}
                            </button>
                            <button
                                type="submit"
                                form="bank-form"
                                className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                            >
                                <Save size={18} /> {t('settings.bank.saveAccount') || 'Save Account'}
                            </button>
                        </div>
                    </div>
                </>
            )}

            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                title={t('dialog.confirmDelete.title')}
                message={t('settings.confirm.deleteBankAccount')}
                onConfirm={confirmDelete}
                onCancel={() => {
                    setDeleteConfirmOpen(false);
                    setItemToDelete(null);
                }}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />
        </div>
    );
};

export default BankAccountsPanel;
