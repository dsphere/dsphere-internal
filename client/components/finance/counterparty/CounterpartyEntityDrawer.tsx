import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Building2, CreditCard, FileText, Plus, Users } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import ConfirmDialog, { CONFIRM_DIALOG_OVERLAY_CLASSNAME } from '../../uicontrols/ConfirmDialog';
import { useLanguage } from '../../../contexts/useLanguage';
import { api } from '../../../services/api';
import { entityTypeLabel } from './counterpartyLabels';

export interface CounterpartyListRow {
    id: number;
    entityType: string;
    name: string;
    remark: string;
    isActive: boolean;
    activeAccountCount: number;
    bankAccountDisplay?: string;
    createdByUserId?: number | null;
    createdByUserName?: string;
    createdByUserAvatarUrl?: string | null;
    createdAt?: string;
}

interface Props {
    open: boolean;
    entityId: number | null;
    isNew: boolean;
    onClose: () => void;
    onSaved: () => void;
}

const CounterpartyEntityDrawer: React.FC<Props> = ({ open, entityId, isNew, onClose, onSaved }) => {
    const { t } = useLanguage();
    const [loading, setLoading] = useState(false);
    const [name, setName] = useState('');
    const [remark, setRemark] = useState('');
    const [entityType, setEntityType] = useState('INDIVIDUAL');
    const [accounts, setAccounts] = useState<any[]>([]);
    const [formError, setFormError] = useState('');
    const [activeTab, setActiveTab] = useState<'basic' | 'bank-account'>('basic');
    const [newAccountOpen, setNewAccountOpen] = useState(false);
    const [editAccountOpen, setEditAccountOpen] = useState(false);
    const [editingAccountId, setEditingAccountId] = useState<number | null>(null);
    const [editingAccountKind, setEditingAccountKind] = useState<'BANK' | 'ALIPAY'>('BANK');
    const [editAlipayLogon, setEditAlipayLogon] = useState('');
    const [bankHolder, setBankHolder] = useState('');
    const [bankName, setBankName] = useState('');
    const [bankNumber, setBankNumber] = useState('');
    const [bankCnaps, setBankCnaps] = useState('');
    const [bankRegion, setBankRegion] = useState('');
    const [bankBranch, setBankBranch] = useState('');
    const [accountError, setAccountError] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

    const entityTypeOptions = useMemo(() => {
        return [
            { value: 'INDIVIDUAL', label: entityTypeLabel(t, 'INDIVIDUAL') },
            { value: 'COMPANY', label: entityTypeLabel(t, 'COMPANY') },
            { value: 'CUSTOMER', label: entityTypeLabel(t, 'CUSTOMER') }
        ];
    }, [t]);

    const loadDetail = useCallback(async () => {
        if (!entityId || isNew) return;
        setLoading(true);
        setFormError('');
        try {
            const full = await api.getCounterpartyEntityById(String(entityId));
            setName(full.name || '');
            setRemark(full.remark || '');
            setEntityType(full.entityType || 'INDIVIDUAL');
            setAccounts(Array.isArray(full.accounts) ? full.accounts : []);
        } catch (e) {
            console.error(e);
            setFormError(t('counterparty.list.loadFailed'));
        } finally {
            setLoading(false);
        }
    }, [entityId, isNew, t]);

    useEffect(() => {
        if (!open) return;
        setActiveTab('basic');
        if (isNew) {
            setName('');
            setRemark('');
            setEntityType('INDIVIDUAL');
            setAccounts([]);
            setFormError('');
            return;
        }
        void loadDetail();
    }, [open, isNew, loadDetail]);

    const handleSave = async () => {
        if (!name.trim() || !remark.trim()) {
            setFormError(t('counterparty.drawer.validationRequired'));
            return;
        }
        setFormError('');
        setLoading(true);
        try {
            if (isNew) {
                const createdEntity = await api.createCounterpartyEntity({
                    entityType,
                    name: name.trim(),
                    remark: remark.trim()
                });
                const createdEntityId = Number(createdEntity?.id);
                if (Number.isFinite(createdEntityId) && accounts.length > 0) {
                    for (let i = 0; i < accounts.length; i += 1) {
                        const account = accounts[i];
                        if (account?.accountType !== 'BANK') continue;
                        await api.createCounterpartyAccount(String(createdEntityId), {
                            accountType: 'BANK',
                            accountHolder: String(account.accountHolder || '').trim(),
                            bankName: String(account.bankName || '').trim(),
                            accountNumber: String(account.accountNumber || '').trim(),
                            cnapsCode: String(account.cnapsCode || '').trim() || undefined,
                            bankRegion: String(account.bankRegion || '').trim() || undefined,
                            branchName: String(account.branchName || '').trim() || undefined,
                            isDefault: account.isDefault === true || i === 0
                        });
                    }
                }
            } else if (entityId != null) {
                await api.updateCounterpartyEntity(String(entityId), {
                    entityType,
                    name: name.trim(),
                    remark: remark.trim()
                });
            }
            onSaved();
            onClose();
        } catch (e: unknown) {
            const maybeMessage =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message || '')
                    : '';
            const msg =
                maybeMessage.toLowerCase().includes('already exists')
                    ? t('counterparty.drawer.duplicateName')
                    : maybeMessage || t('counterparty.list.saveFailed');
            setFormError(msg);
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async () => {
        if (isNew || !entityId) return;
        setFormError('');
        setDeleting(true);
        try {
            await api.deleteCounterpartyEntity(String(entityId));
            onSaved();
            onClose();
        } catch (e: unknown) {
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : t('counterparty.drawer.deleteFailed');
            setFormError(msg);
        } finally {
            setDeleting(false);
        }
    };

    const reloadAccounts = async (eid: number) => {
        const full = await api.getCounterpartyEntityById(String(eid));
        setAccounts(Array.isArray(full.accounts) ? full.accounts : []);
    };

    const resetBankForm = () => {
        setBankHolder('');
        setBankName('');
        setBankNumber('');
        setBankCnaps('');
        setBankRegion('');
        setBankBranch('');
    };

    const openEditAccount = (a: any) => {
        setAccountError('');
        setNewAccountOpen(false);
        setEditingAccountId(typeof a.id === 'number' ? a.id : Number(a.id));
        const kind = a.accountType === 'ALIPAY' ? 'ALIPAY' : 'BANK';
        setEditingAccountKind(kind);
        if (kind === 'ALIPAY') {
            setEditAlipayLogon(String(a.alipayLogonId || a.alipayLogonIdMasked || '').trim());
        } else {
            setBankHolder(String(a.accountHolder || '').trim());
            setBankName(String(a.bankName || '').trim());
            setBankNumber(String(a.accountNumber || a.accountNumberMasked || '').trim());
            setBankCnaps(String(a.cnapsCode || '').trim());
            setBankRegion(String(a.bankRegion || '').trim());
            setBankBranch(String(a.branchName || '').trim());
        }
        setEditAccountOpen(true);
    };

    const closeEditAccount = () => {
        setEditAccountOpen(false);
        setEditingAccountId(null);
        resetBankForm();
        setEditAlipayLogon('');
    };

    const handleAddAccount = async () => {
        if (!bankHolder.trim() || !bankName.trim() || !bankNumber.trim()) {
            setAccountError(t('counterparty.drawer.validationAccount'));
            return;
        }
        setAccountError('');
        if (isNew) {
            const tempId = -Date.now();
            setAccounts((prev) => [
                ...prev,
                {
                    id: tempId,
                    accountType: 'BANK',
                    accountHolder: bankHolder.trim(),
                    bankName: bankName.trim(),
                    accountNumber: bankNumber.trim(),
                    cnapsCode: bankCnaps.trim() || undefined,
                    bankRegion: bankRegion.trim() || undefined,
                    branchName: bankBranch.trim() || undefined,
                    isDefault: prev.length === 0
                }
            ]);
            setNewAccountOpen(false);
            resetBankForm();
            return;
        }
        if (!entityId) {
            setAccountError(t('counterparty.drawer.validationAccount'));
            return;
        }
        setLoading(true);
        try {
            await api.createCounterpartyAccount(String(entityId), {
                accountType: 'BANK',
                accountHolder: bankHolder.trim(),
                bankName: bankName.trim(),
                accountNumber: bankNumber.trim(),
                cnapsCode: bankCnaps.trim() || undefined,
                bankRegion: bankRegion.trim() || undefined,
                branchName: bankBranch.trim() || undefined,
                isDefault: accounts.length === 0
            });
            setNewAccountOpen(false);
            resetBankForm();
            await reloadAccounts(entityId);
            onSaved();
        } catch (e: unknown) {
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : t('counterparty.list.saveFailed');
            setAccountError(msg);
        } finally {
            setLoading(false);
        }
    };

    const handleUpdateAccount = async () => {
        if (editingAccountId == null) return;
        if (editingAccountKind === 'BANK') {
            if (!bankHolder.trim() || !bankName.trim() || !bankNumber.trim()) {
                setAccountError(t('counterparty.drawer.validationAccount'));
                return;
            }
        } else if (!editAlipayLogon.trim()) {
            setAccountError(t('counterparty.drawer.validationAlipayAccount'));
            return;
        }
        setAccountError('');
        if (isNew) {
            setAccounts((prev) =>
                prev.map((account) =>
                    Number(account.id) === editingAccountId
                        ? {
                              ...account,
                              accountHolder: bankHolder.trim(),
                              bankName: bankName.trim(),
                              accountNumber: bankNumber.trim(),
                              cnapsCode: bankCnaps.trim() || undefined,
                              bankRegion: bankRegion.trim() || undefined,
                              branchName: bankBranch.trim() || undefined
                          }
                        : account
                )
            );
            closeEditAccount();
            return;
        }
        if (!entityId) return;
        setLoading(true);
        try {
            if (editingAccountKind === 'BANK') {
                await api.updateCounterpartyAccount(String(editingAccountId), {
                    accountHolder: bankHolder.trim(),
                    bankName: bankName.trim(),
                    accountNumber: bankNumber.trim(),
                    cnapsCode: bankCnaps.trim() || null,
                    bankRegion: bankRegion.trim() || null,
                    branchName: bankBranch.trim() || null
                });
            } else {
                await api.updateCounterpartyAccount(String(editingAccountId), {
                    alipayLogonId: editAlipayLogon.trim()
                });
            }
            closeEditAccount();
            await reloadAccounts(entityId);
            onSaved();
        } catch (e: unknown) {
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : t('counterparty.list.saveFailed');
            setAccountError(msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <StandardDrawer
                isOpen={open}
                onClose={onClose}
                title={isNew ? t('counterparty.drawer.titleNew') : t('counterparty.drawer.titleEdit')}
                headerIcon={<Users className="text-blue-600" size={22} />}
                widthClass="w-full md:w-[750px]"
                zIndexClass="z-[60]"
                headerTabItems={[
                    {
                        id: 'basic',
                        label: t('counterparty.drawer.tab.basic') || 'Basic',
                        icon: <Building2 size={14} />,
                        isActive: activeTab === 'basic',
                        onClick: () => setActiveTab('basic')
                    },
                    {
                        id: 'bank-account',
                        label: t('counterparty.drawer.tab.bankAccount') || 'Bank Account',
                        icon: <CreditCard size={14} />,
                        isActive: activeTab === 'bank-account',
                        onClick: () => setActiveTab('bank-account')
                    }
                ]}
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('expense.common.close'),
                        onClick: onClose,
                        variant: 'secondary',
                        disabled: loading || deleting
                    },
                    {
                        id: 'save',
                        label: t('counterparty.drawer.save'),
                        onClick: () => void handleSave(),
                        variant: 'primary',
                        disabled: loading || deleting
                    }
                ]}
                footerDeleteAction={
                    !isNew && entityId != null
                        ? {
                              id: 'delete',
                              label: t('expense.common.delete'),
                              onClick: () => setDeleteConfirmOpen(true),
                              disabled: loading || deleting
                          }
                        : undefined
                }
            >
                <div className="space-y-4 p-6">
                    {loading && !isNew && entityId ? (
                        <p className="text-sm text-gray-500">{t('expense.common.loading')}</p>
                    ) : null}
                    {formError ? <p className="text-sm text-red-600">{formError}</p> : null}
                    {activeTab === 'basic' ? (
                        <div className="space-y-4">
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                                    <FileText size={16} className="text-gray-400" />
                                    {t('counterparty.drawer.basicInfoTitle')}
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {t('counterparty.drawer.entityType')}
                                        </label>
                                        <StandardCombox
                                            options={entityTypeOptions}
                                            value={entityType}
                                            onChange={(next) => {
                                                if (typeof next === 'string') setEntityType(next);
                                            }}
                                            placeholder={t('employeeLoan.advanceDrawer.counterpartyPlaceholder')}
                                            disabled={loading}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {t('counterparty.drawer.name')}
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                            disabled={loading}
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {t('counterparty.drawer.remark')}
                                        </label>
                                        <textarea
                                            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm min-h-[88px]"
                                            value={remark}
                                            onChange={(e) => setRemark(e.target.value)}
                                            disabled={loading}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : null}
                    {activeTab === 'bank-account' ? (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <CreditCard size={16} className="text-gray-400" />
                                    {t('counterparty.drawer.accounts')}
                                </h3>
                                <CardListActionButton
                                    variant="secondary"
                                    icon={<Plus size={14} />}
                                    label={t('counterparty.drawer.addAccount')}
                                    onClick={() => {
                                        setAccountError('');
                                        closeEditAccount();
                                        resetBankForm();
                                        setNewAccountOpen(true);
                                    }}
                                    disabled={loading || (!entityId && !isNew)}
                                />
                            </div>
                            {accounts.length === 0 ? (
                                <p className="text-sm text-gray-500">{t('counterparty.drawer.noAccounts')}</p>
                            ) : (
                                <ul className="space-y-2 text-sm text-gray-700">
                                    {accounts.map((a) => (
                                        <li key={a.id} className="border border-gray-200 rounded-lg p-3 bg-gray-50/40">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-medium">{a.accountType}</span>
                                                        {a.bankName ? <span>{a.bankName}</span> : null}
                                                        <span className="text-gray-600">
                                                            {a.accountType === 'ALIPAY'
                                                                ? a.alipayLogonIdMasked || a.alipayLogonId || '—'
                                                                : a.accountNumberMasked || a.accountNumber || '—'}
                                                        </span>
                                                    </div>
                                                    {a.accountType === 'BANK' && (a.cnapsCode || a.bankRegion || a.branchName) ? (
                                                        <p className="text-xs text-gray-500 mt-1">
                                                            {[
                                                                a.cnapsCode ? `${t('counterparty.drawer.accountCnaps')}: ${a.cnapsCode}` : null,
                                                                a.bankRegion ? `${t('counterparty.drawer.accountBankRegion')}: ${a.bankRegion}` : null,
                                                                a.branchName ? `${t('counterparty.drawer.accountBranch')}: ${a.branchName}` : null
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' · ')}
                                                        </p>
                                                    ) : null}
                                                </div>
                                                <CardListActionButton
                                                    variant="secondary"
                                                    label={t('counterparty.drawer.editAccount')}
                                                    onClick={() => openEditAccount(a)}
                                                    disabled={loading}
                                                    className="!px-2 !py-1 text-xs shrink-0"
                                                />
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ) : null}
                </div>
            </StandardDrawer>
            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                title={t('expense.common.delete')}
                message={t('counterparty.drawer.deleteConfirm')}
                variant="danger"
                confirmText={t('expense.common.delete')}
                cancelText={t('dialog.cancel.btn')}
                onCancel={() => {
                    if (!deleting) setDeleteConfirmOpen(false);
                }}
                onConfirm={() => {
                    setDeleteConfirmOpen(false);
                    void handleDelete();
                }}
                isLoading={deleting}
                overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
            />
            <StandardDrawer
                isOpen={newAccountOpen}
                onClose={() => {
                    setNewAccountOpen(false);
                    resetBankForm();
                }}
                title={t('employeeLoan.advanceDrawer.newAccountTitle')}
                subtitle={t('counterparty.drawer.accounts')}
                widthClass="w-full md:w-[600px]"
                zIndexClass="z-[80]"
                headerIcon={<CreditCard className="text-gray-400" size={20} />}
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('dialog.cancel.btn'),
                        onClick: () => {
                            setNewAccountOpen(false);
                            resetBankForm();
                        },
                        variant: 'secondary'
                    },
                    {
                        id: 'create',
                        label: t('employeeLoan.advanceDrawer.dialogCreate'),
                        onClick: () => void handleAddAccount(),
                        variant: 'primary',
                        disabled: loading
                    }
                ]}
            >
                <div className="space-y-4 p-6">
                    {accountError ? <p className="text-sm text-red-600">{accountError}</p> : null}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                            <CreditCard size={16} className="text-gray-400" />
                            {t('counterparty.drawer.newBankAccountTitle')}
                        </h3>
                        <div className="grid grid-cols-1 gap-4">
                            <input
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                                value={bankHolder}
                                onChange={(e) => setBankHolder(e.target.value)}
                                placeholder={t('employeeLoan.advanceDrawer.accountHolder')}
                            />
                            <input
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                                value={bankName}
                                onChange={(e) => setBankName(e.target.value)}
                                placeholder={t('employeeLoan.advanceDrawer.bankName')}
                            />
                            <input
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                                value={bankNumber}
                                onChange={(e) => setBankNumber(e.target.value)}
                                placeholder={t('employeeLoan.advanceDrawer.accountNumber')}
                            />
                            <input
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                                value={bankCnaps}
                                onChange={(e) => setBankCnaps(e.target.value)}
                                placeholder={t('counterparty.drawer.accountCnaps')}
                            />
                            <input
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                                value={bankRegion}
                                onChange={(e) => setBankRegion(e.target.value)}
                                placeholder={t('counterparty.drawer.accountBankRegion')}
                            />
                            <input
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                                value={bankBranch}
                                onChange={(e) => setBankBranch(e.target.value)}
                                placeholder={t('counterparty.drawer.accountBranch')}
                            />
                        </div>
                    </div>
                </div>
            </StandardDrawer>
            <StandardDrawer
                isOpen={editAccountOpen}
                onClose={() => closeEditAccount()}
                title={
                    editingAccountKind === 'ALIPAY'
                        ? t('counterparty.drawer.editAlipayAccountTitle')
                        : t('counterparty.drawer.editAccountTitle')
                }
                subtitle={t('counterparty.drawer.accounts')}
                widthClass="w-full md:w-[600px]"
                zIndexClass="z-[80]"
                headerIcon={<CreditCard className="text-blue-600" size={20} />}
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('dialog.cancel.btn'),
                        onClick: () => closeEditAccount(),
                        variant: 'secondary'
                    },
                    {
                        id: 'save',
                        label: t('counterparty.drawer.save'),
                        onClick: () => void handleUpdateAccount(),
                        variant: 'primary',
                        disabled: loading
                    }
                ]}
            >
                <div className="space-y-3">
                    {accountError ? <p className="text-sm text-red-600">{accountError}</p> : null}
                    {editingAccountKind === 'ALIPAY' ? (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                            <input
                                className="w-full border border-gray-300 rounded-md p-2 text-sm"
                                value={editAlipayLogon}
                                onChange={(e) => setEditAlipayLogon(e.target.value)}
                                placeholder={t('counterparty.drawer.alipayAccount')}
                                autoComplete="off"
                            />
                        </div>
                    ) : (
                        <>
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-3">
                                <input
                                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                                    value={bankHolder}
                                    onChange={(e) => setBankHolder(e.target.value)}
                                    placeholder={t('employeeLoan.advanceDrawer.accountHolder')}
                                />
                                <input
                                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                                    value={bankName}
                                    onChange={(e) => setBankName(e.target.value)}
                                    placeholder={t('employeeLoan.advanceDrawer.bankName')}
                                />
                                <input
                                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                                    value={bankNumber}
                                    onChange={(e) => setBankNumber(e.target.value)}
                                    placeholder={t('employeeLoan.advanceDrawer.accountNumber')}
                                />
                            </div>
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-3">
                                <input
                                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                                    value={bankCnaps}
                                    onChange={(e) => setBankCnaps(e.target.value)}
                                    placeholder={t('counterparty.drawer.accountCnaps')}
                                />
                                <input
                                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                                    value={bankRegion}
                                    onChange={(e) => setBankRegion(e.target.value)}
                                    placeholder={t('counterparty.drawer.accountBankRegion')}
                                />
                                <input
                                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                                    value={bankBranch}
                                    onChange={(e) => setBankBranch(e.target.value)}
                                    placeholder={t('counterparty.drawer.accountBranch')}
                                />
                            </div>
                        </>
                    )}
                </div>
            </StandardDrawer>
        </>
    );
};

export default CounterpartyEntityDrawer;
