import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, Edit2, FileText, Loader2, Plus, Trash2, User } from 'lucide-react';
import { api } from '../../services/api';
import { CustomerFollowUp } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import CustomerFollowUpDrawer from './CustomerFollowUpDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useDialog } from '../../hooks/useDialog';

interface CustomerDetailFollowUpsProps {
    customerId: string;
}

const CustomerDetailFollowUps: React.FC<CustomerDetailFollowUpsProps> = ({ customerId }) => {
    const { t } = useLanguage();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [followUps, setFollowUps] = useState<CustomerFollowUp[]>([]);
    const [loading, setLoading] = useState(true);

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) {
                    next.delete(key);
                } else {
                    next.set(key, value);
                }
            });
            return next;
        }, { replace: true });
    };

    const followUpId = searchParams.get('followUpId');
    const isDrawerOpen = !!followUpId;

    const editingFollowUp = useMemo(() => {
        if (!followUpId || followUpId === 'new') return null;
        return followUps.find((item) => item.id === followUpId) || null;
    }, [followUps, followUpId]);

    useEffect(() => {
        loadFollowUps();
    }, [customerId]);

    const loadFollowUps = async () => {
        try {
            setLoading(true);
            const data = await api.getCustomerFollowUps(customerId);
            setFollowUps(data || []);
        } catch (error) {
            console.error('Failed to load customer follow-ups', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (payload: { type: string; description: string }) => {
        if (editingFollowUp?.id) {
            const updated = await api.updateCustomerFollowUp(customerId, editingFollowUp.id, payload);
            setFollowUps(prev => prev.map(item => item.id === updated.id ? updated : item));
            updateParams({ followUpId: null });
            return;
        }

        const created = await api.addCustomerFollowUp(customerId, payload);
        setFollowUps(prev => [created, ...prev]);
        updateParams({ followUpId: null });
    };

    const handleDelete = (followUp: CustomerFollowUp) => {
        showDialog(
            t('dialog.confirmDelete.title'),
            t('dialog.confirmDelete.message'),
            'danger',
            async () => {
                try {
                    await api.deleteCustomerFollowUp(customerId, followUp.id);
                    setFollowUps(prev => prev.filter(item => item.id !== followUp.id));
                    if (followUpId === followUp.id) {
                        updateParams({ followUpId: null });
                    }
                } catch (error) {
                    console.error('Failed to delete customer follow-up', error);
                }
                closeDialog();
            },
            t('common.delete')
        );
    };

    const getTypeIcon = (type: string) => {
        switch (type) {
            case 'Milestone':
                return <CheckCircle2 size={16} className="text-green-600" />;
            case 'Issue':
                return <AlertTriangle size={16} className="text-red-600" />;
            default:
                return <FileText size={16} className="text-blue-600" />;
        }
    };

    const getCardColor = (type: string) => {
        switch (type) {
            case 'Milestone':
                return 'bg-green-50 border-green-200';
            case 'Issue':
                return 'bg-red-50 border-red-200';
            default:
                return 'bg-white border-gray-200';
        }
    };

    return (
        <>
            <div className="space-y-6 p-5">
                {!loading && followUps.length === 0 && (
                    <button
                        onClick={() => updateParams({ followUpId: 'new' })}
                        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-white border-2 border-dashed border-gray-300 rounded-xl text-gray-600 hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50/30 transition-all font-medium"
                    >
                        <Plus size={18} />
                        {t('customer.followups.add')}
                    </button>
                )}

                <div className="space-y-4 pr-2">
                    {loading ? (
                        <div className="flex justify-center py-8">
                            <Loader2 className="animate-spin text-gray-400" size={24} />
                        </div>
                    ) : followUps.length === 0 ? (
                        <div className="text-center py-10 text-gray-400 text-sm bg-gray-50 rounded-xl border border-dashed border-gray-200">
                            {t('customer.followups.empty')}
                        </div>
                    ) : (
                        <div className="relative before:absolute before:inset-0 before:ml-6 before:w-0.5 before:bg-gray-200">
                            {followUps.map((followUp) => (
                                <div key={followUp.id} className="relative pl-12 py-2 group">
                                    <div className="absolute left-4 top-4 w-4 h-4 -ml-2 rounded-full border-2 border-white shadow-sm z-10 flex items-center justify-center bg-white">
                                        <div className={`w-2 h-2 rounded-full ${followUp.type === 'Milestone' ? 'bg-green-500' :
                                            followUp.type === 'Issue' ? 'bg-red-500' : 'bg-blue-500'
                                            }`} />
                                    </div>

                                    <div className={`p-4 rounded-xl border shadow-sm ${getCardColor(followUp.type)} transition-shadow hover:shadow-md`}>
                                        <div className="flex justify-between items-start mb-2">
                                            <div className="flex items-center gap-2">
                                                <div className="p-1.5 rounded-md bg-white border border-gray-100 shadow-sm">
                                                    {getTypeIcon(followUp.type)}
                                                </div>
                                                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                                    {t(`customer.followups.type.${followUp.type}`)}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-3 text-xs text-gray-400">
                                                <span className="flex items-center gap-1">
                                                    <User size={12} /> {followUp.createdBy}
                                                </span>
                                                <span className="flex items-center gap-1">
                                                    <Clock size={12} /> {new Date(followUp.createdAt).toLocaleString()}
                                                </span>
                                                <div className="flex items-center gap-1 pl-2 border-l border-gray-200 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <button
                                                        onClick={() => updateParams({ followUpId: followUp.id })}
                                                        className="p-1 text-gray-400 hover:text-blue-600 rounded hover:bg-blue-50 transition-colors"
                                                        title={t('common.edit')}
                                                    >
                                                        <Edit2 size={12} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(followUp)}
                                                        className="p-1 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                                                        title={t('common.delete')}
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <div
                                            className="text-sm text-gray-700 prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1 prose-img:rounded-lg"
                                            dangerouslySetInnerHTML={{ __html: followUp.description }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            <CustomerFollowUpDrawer
                key={editingFollowUp?.id || followUpId || 'new'}
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ followUpId: null })}
                initialData={editingFollowUp}
                onSave={handleSave}
            />

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default CustomerDetailFollowUps;
