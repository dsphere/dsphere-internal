import React, { useEffect, useState } from 'react';
import {
    Calendar,
    CheckCircle2,
    Clock,
    Edit2,
    Loader2,
    Lock,
    Plus,
    Rocket,
    Server,
    Trash2,
    User,
    XCircle,
    AlertTriangle,
    RotateCcw,
} from 'lucide-react';
import { api } from '../../services/api';
import { CustomerDeployLog } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { canDeleteCustomerDeployLog } from '../../utils/accessControl';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import DatePicker from '../uicontrols/DatePicker';
import { useDialog } from '../../hooks/useDialog';

interface Props {
    customerId: string;
}

const DEPLOY_STATUSES = ['Planned', 'In Progress', 'Completed', 'Failed', 'Rolled Back'] as const;
const ENVIRONMENTS = ['Test', 'UAT', 'Prod', 'Customer_IDC', 'Dsphere_Cloud'] as const;

const emptyForm = {
    title: '',
    content: '',
    environment: '',
    version: '',
    deployDate: '',
    status: 'Planned' as string,
};

const CustomerDetailDeployLogs: React.FC<Props> = ({ customerId }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showDialog, closeDialog } = useDialog();

    const [logs, setLogs] = useState<CustomerDeployLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editingLog, setEditingLog] = useState<CustomerDeployLog | null>(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        loadLogs();
    }, [customerId]);

    const loadLogs = async () => {
        try {
            setLoading(true);
            const data = await api.getCustomerDeployLogs(customerId);
            setLogs(data || []);
        } catch (error) {
            console.error('Failed to load deploy logs', error);
        } finally {
            setLoading(false);
        }
    };

    const openCreate = () => {
        setEditingLog(null);
        setForm(emptyForm);
        setDrawerOpen(true);
    };

    const openEdit = (log: CustomerDeployLog) => {
        setEditingLog(log);
        setForm({
            title: log.title,
            content: log.content || '',
            environment: log.environment || '',
            version: log.version || '',
            deployDate: log.deployDate ? log.deployDate.slice(0, 10) : '',
            status: log.status,
        });
        setDrawerOpen(true);
    };

    const handleSave = async () => {
        if (!form.title.trim()) return;
        setSaving(true);
        try {
            if (editingLog) {
                const updated = await api.updateCustomerDeployLog(customerId, editingLog.id, form);
                setLogs((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
            } else {
                const created = await api.createCustomerDeployLog(customerId, form);
                setLogs((prev) => [created, ...prev]);
            }
            setDrawerOpen(false);
        } catch (error) {
            console.error('Failed to save deploy log', error);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (log: CustomerDeployLog) => {
        showDialog(
            t('dialog.confirmDelete.title'),
            t('dialog.confirmDelete.message'),
            'danger',
            async () => {
                try {
                    await api.deleteCustomerDeployLog(customerId, log.id);
                    setLogs((prev) => prev.filter((l) => l.id !== log.id));
                } catch (error) {
                    console.error('Failed to delete deploy log', error);
                }
                closeDialog();
            },
            t('common.delete'),
        );
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'Completed':
                return <CheckCircle2 size={14} className="text-green-600" />;
            case 'Failed':
                return <XCircle size={14} className="text-red-600" />;
            case 'In Progress':
                return <Loader2 size={14} className="text-blue-600 animate-spin" />;
            case 'Rolled Back':
                return <RotateCcw size={14} className="text-amber-600" />;
            default:
                return <Clock size={14} className="text-gray-500" />;
        }
    };

    const getStatusBadge = (status: string) => {
        const base = 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium';
        switch (status) {
            case 'Completed':
                return `${base} bg-green-50 text-green-700`;
            case 'Failed':
                return `${base} bg-red-50 text-red-700`;
            case 'In Progress':
                return `${base} bg-blue-50 text-blue-700`;
            case 'Rolled Back':
                return `${base} bg-amber-50 text-amber-700`;
            default:
                return `${base} bg-gray-100 text-gray-600`;
        }
    };

    const allowDelete = canDeleteCustomerDeployLog(user);

    return (
        <>
            <div className="space-y-6 p-5">
                {!loading && (
                    <button
                        onClick={openCreate}
                        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-white border-2 border-dashed border-gray-300 rounded-xl text-gray-600 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/30 transition-all font-medium"
                    >
                        <Plus size={18} />
                        {t('deployLog.add')}
                    </button>
                )}

                <div className="space-y-3">
                    {loading ? (
                        <div className="flex justify-center py-8">
                            <Loader2 className="animate-spin text-gray-400" size={24} />
                        </div>
                    ) : logs.length === 0 ? (
                        <div className="text-center py-10 text-gray-400 text-sm bg-gray-50 rounded-xl border border-dashed border-gray-200">
                            {t('deployLog.empty')}
                        </div>
                    ) : (
                        logs.map((log) => (
                            <div
                                key={log.id}
                                className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 hover:shadow-md transition-shadow group"
                            >
                                <div className="flex items-start justify-between mb-2">
                                    <div className="flex items-center gap-2">
                                        <Rocket size={16} className="text-blue-500" />
                                        <span className="font-medium text-gray-800 text-sm">
                                            {log.title}
                                        </span>
                                        {log.encrypted && (
                                            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-emerald-50 text-emerald-700">
                                                <Lock size={10} />
                                                Encrypted
                                            </span>
                                        )}
                                        <span className={getStatusBadge(log.status)}>
                                            {getStatusIcon(log.status)}
                                            {t(`deployLog.status.${log.status}`) || log.status}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={() => openEdit(log)}
                                            className="p-1 text-gray-400 hover:text-blue-600 rounded hover:bg-blue-50 transition-colors"
                                            title={t('common.edit')}
                                        >
                                            <Edit2 size={13} />
                                        </button>
                                        {allowDelete && (
                                            <button
                                                onClick={() => handleDelete(log)}
                                                className="p-1 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                                                title={t('common.delete')}
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 mb-2">
                                    {log.environment && (
                                        <span className="flex items-center gap-1">
                                            <Server size={12} /> {log.environment}
                                        </span>
                                    )}
                                    {log.version && (
                                        <span className="flex items-center gap-1">
                                            <AlertTriangle size={12} /> v{log.version}
                                        </span>
                                    )}
                                    {log.deployDate && (
                                        <span className="flex items-center gap-1">
                                            <Calendar size={12} />{' '}
                                            {new Date(log.deployDate).toLocaleDateString()}
                                        </span>
                                    )}
                                    {log.createdByName && (
                                        <span className="flex items-center gap-1">
                                            <User size={12} /> {log.createdByName}
                                        </span>
                                    )}
                                    <span className="flex items-center gap-1">
                                        <Clock size={12} />{' '}
                                        {new Date(log.createdAt).toLocaleString()}
                                    </span>
                                </div>

                                {log.content && (
                                    <div className="text-sm text-gray-700 whitespace-pre-wrap bg-gray-50 rounded-lg p-3 border border-gray-100">
                                        {log.content}
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </div>

            <StandardDrawer
                isOpen={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                title={editingLog ? t('deployLog.edit') : t('deployLog.add')}
                widthClass="MiddleDrawerWidth"
                headerIcon={<Rocket size={18} />}
                footer={
                    <>
                        <button
                            type="button"
                            onClick={() => setDrawerOpen(false)}
                            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving || !form.title.trim()}
                            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
                        >
                            {saving
                                ? t('common.saving') || 'Saving...'
                                : t('common.save') || 'Save'}
                        </button>
                    </>
                }
            >
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <div>
                        <label className="text-xs font-medium text-gray-500">
                            {t('deployLog.title')} *
                        </label>
                        <input
                            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                            value={form.title}
                            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-medium text-gray-500">
                                {t('deployLog.environment')}
                            </label>
                            <select
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                value={form.environment}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, environment: e.target.value }))
                                }
                            >
                                <option value="">--</option>
                                {ENVIRONMENTS.map((env) => (
                                    <option key={env} value={env}>
                                        {env}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-medium text-gray-500">
                                {t('deployLog.version')}
                            </label>
                            <input
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                value={form.version}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, version: e.target.value }))
                                }
                                placeholder="e.g. 2.1.0"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-medium text-gray-500">
                                {t('deployLog.deployDate')}
                            </label>
                            <DatePicker
                                value={form.deployDate}
                                onChange={(val) =>
                                    setForm((p) => ({ ...p, deployDate: val }))
                                }
                            />
                        </div>
                        <div>
                            <label className="text-xs font-medium text-gray-500">
                                {t('deployLog.status')}
                            </label>
                            <select
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                value={form.status}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, status: e.target.value }))
                                }
                            >
                                {DEPLOY_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                        {t(`deployLog.status.${s}`) || s}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="text-xs font-medium text-gray-500">
                            {t('deployLog.content')}
                        </label>
                        <textarea
                            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-h-[120px]"
                            value={form.content}
                            onChange={(e) =>
                                setForm((p) => ({ ...p, content: e.target.value }))
                            }
                            rows={5}
                        />
                    </div>
                </div>
            </StandardDrawer>

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default CustomerDetailDeployLogs;
