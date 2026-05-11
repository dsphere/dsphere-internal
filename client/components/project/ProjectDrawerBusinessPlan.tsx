import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { Plus, Edit2, Trash2, User, Clock, FileText } from 'lucide-react';
import { api } from '../../services/api';
import BusinessPlanDrawer from './BusinessPlanDrawer';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

interface ProjectDrawerBusinessPlanProps {
    projectId: string;
    members: any[];
}

interface BusinessPlanRecord {
    id: string;
    projectId: string;
    stage: string;
    date: string | null;
    member: string;
    comments: string;
    createdAt: string;
    updatedAt: string;
    stageGate?: {
        mode: 'off' | 'warning' | 'hard_stop';
        threshold: number;
        score: number;
        warning?: string | null;
        missing?: string[];
        missingFields?: string[];
    };
}

const BUSINESS_STAGES = [
    'Proposing',
    'Sending Quotes',
    'Finalization Order',
    'Signing Contract',
    'Closed'
];

const ProjectDrawerBusinessPlan: React.FC<ProjectDrawerBusinessPlanProps> = ({ projectId, members }) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { dialogConfig, showError, showWarning, showSuccess, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [records, setRecords] = useState<BusinessPlanRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [lastStageGateWarning, setLastStageGateWarning] = useState<BusinessPlanRecord['stageGate'] | null>(null);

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

    const planId = searchParams.get('planId');
    const isDrawerOpen = !!planId;

    const editingRecord = useMemo(() => {
        if (!planId || planId === 'new') return null;
        return records.find(r => r.id === planId) || null;
    }, [records, planId]);

    // Get localized stage names
    const getLocalizedStages = () => BUSINESS_STAGES.map(stage => t(`project.businessPlan.stage.${stage}`) || stage);
    const getLocalizedStageName = (stage: string) => t(`project.businessPlan.stage.${stage}`) || stage;
    const getStageGateFieldLabel = (field: string) => t(`project.stageGate.field.${field}`) || field;
    const formatStageGateMissing = (missingFields?: string[]) => {
        if (!missingFields || missingFields.length === 0) return '-';
        return missingFields.map(getStageGateFieldLabel).join(', ');
    };

    useEffect(() => {
        loadRecords();
    }, [projectId]);

    const loadRecords = async () => {
        try {
            setLoading(true);
            const data = await api.getBusinessPlanRecords(projectId);
            setRecords(data);
        } catch (error) {
            console.error('Failed to load business plan records:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (formData: any) => {
        try {
            setLastStageGateWarning(null);
            if (editingRecord) {
                // Update existing
                const updated = await api.updateBusinessPlanRecord(editingRecord.id, formData);
                setRecords(prev => prev.map(r => r.id === editingRecord.id ? updated : r));
                if (updated?.stageGate?.warning) {
                    setLastStageGateWarning(updated.stageGate);
                    showWarning(
                        t('project.stageGate.warning.withDetails')
                            .replace('{score}', String(updated.stageGate.score ?? '-'))
                            .replace('{threshold}', String(updated.stageGate.threshold ?? '-'))
                            .replace('{missing}', formatStageGateMissing(updated.stageGate.missingFields)),
                        t('project.stageGate.warningTitle')
                    );
                }
            } else {
                // Create new
                const created = await api.createBusinessPlanRecord(projectId, formData);
                setRecords(prev => [...prev, created]);
                if (created?.stageGate?.warning) {
                    setLastStageGateWarning(created.stageGate);
                    showWarning(
                        t('project.stageGate.warning.withDetails')
                            .replace('{score}', String(created.stageGate.score ?? '-'))
                            .replace('{threshold}', String(created.stageGate.threshold ?? '-'))
                            .replace('{missing}', formatStageGateMissing(created.stageGate.missingFields)),
                        t('project.stageGate.warningTitle')
                    );
                }
            }
            updateParams({ planId: null });
        } catch (error: any) {
            const gateDetails = error?.data?.details || error?.response?.data?.details;
            if (gateDetails) {
                showError(
                    t('project.stageGate.blocked.withDetails')
                        .replace('{score}', String(gateDetails.score ?? '-'))
                        .replace('{threshold}', String(gateDetails.threshold ?? '-'))
                        .replace('{missing}', formatStageGateMissing(gateDetails.missingFields)),
                    t('project.stageGate.blockedTitle')
                );
                return;
            }
            showError(t('common.saveError') || 'Failed to save');
        }
    };

    const handleEdit = (record: BusinessPlanRecord) => {
        updateParams({ planId: record.id });
    };

    const handleDelete = (id: string, stage: string) => {
        showDialog(
            'Delete Business Plan Record',
            `Are you sure you want to delete the "${stage}" record? This action cannot be undone.`,
            'danger',
            () => confirmDelete(id),
            'Delete'
        );
    };

    const confirmDelete = async (id: string) => {
        try {
            await api.deleteBusinessPlanRecord(id);
            setRecords(prev => prev.filter(r => r.id !== id));
            closeDialog();
            showSuccess('Business plan record deleted successfully');
            if (planId === id) {
                updateParams({ planId: null });
            }
        } catch (error) {
            console.error('Failed to delete business plan record:', error);
            closeDialog();
            showError('Failed to delete business plan record. Please try again.');
        }
    };

    const getMemberName = (memberId: string) => {
        if (!memberId) return t('project.businessPlan.notAssigned');
        const member = members.find(m => m.id.toString() === memberId.toString());
        return member?.name || `User ${memberId}`;
    };

    return (
        <div className="space-y-6 animate-fade-in p-4">
            {/* Business Plan Records - Timeline Style */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-gray-100 bg-gray-50">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                            <FileText size={14} />
                        </span>
                        <span>{tt('project.businessPlan.title', 'Business Plan')}</span>
                    </h3>
                </div>
                {lastStageGateWarning && (
                    <div className="mx-4 mt-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        {t('project.stageGate.warning.withDetails')
                            .replace('{score}', String(lastStageGateWarning.score ?? '-'))
                            .replace('{threshold}', String(lastStageGateWarning.threshold ?? '-'))
                            .replace('{missing}', formatStageGateMissing(lastStageGateWarning.missingFields))}
                    </div>
                )}

                {loading ? (
                    <div className="p-8 text-center text-gray-500 text-sm">{t('common.loadingGeneric')}</div>
                ) : records.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 text-sm">
                        {t('project.businessPlan.empty')}
                    </div>
                ) : (
                    <div className="p-6 pl-32">
                        {/* Vertical Timeline */}
                        <div className="relative">
                            {/* Timeline Line */}
                            <div className="absolute left-24 top-0 bottom-0 w-0.5 bg-gray-200"></div>

                            {/* Timeline Items */}
                            <div className="space-y-6">
                                {records.map((record, index) => (
                                    <div key={record.id} className="relative pl-12 group">
                                        {/* Timeline Dot with Timestamp */}
                                        <div className="absolute left-0 top-1 flex items-center">
                                            {/* Timestamp - positioned to the left of the dot */}
                                            {record.date && (
                                                <div className="absolute right-12 text-xs text-gray-500 font-medium whitespace-nowrap">
                                                    {new Date(record.date).toLocaleDateString('en-US', {
                                                        month: 'short',
                                                        day: 'numeric',
                                                        year: 'numeric'
                                                    })}
                                                </div>
                                            )}

                                            {/* Timeline Dot */}
                                            <div className="w-8 h-8 rounded-full bg-blue-100 border-4 border-white shadow-sm flex items-center justify-center">
                                                <div className="w-3 h-3 rounded-full bg-blue-600"></div>
                                            </div>
                                        </div>

                                        {/* Content Card */}
                                        <div className="bg-gray-50 rounded-lg p-4 border border-gray-200 hover:border-blue-300 hover:shadow-md transition-all">
                                            {/* Header with Stage and Actions */}
                                            <div className="flex items-start justify-between mb-3">
                                                <div className="flex-1">
                                                    <h4 className="text-sm font-semibold text-gray-900 mb-1">
                                                        {getLocalizedStageName(record.stage)}
                                                    </h4>
                                                    {record.date && (
                                                        <div className="flex items-center gap-1 text-xs text-gray-500">
                                                            <Clock size={12} />
                                                            {new Date(record.date).toLocaleDateString('en-US', {
                                                                year: 'numeric',
                                                                month: 'short',
                                                                day: 'numeric'
                                                            })}
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Action Buttons */}
                                                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <button
                                                        onClick={() => handleEdit(record)}
                                                        className="px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors flex items-center gap-1"
                                                    >
                                                        <Edit2 size={12} />
                                                        <span>{t('common.edit')}</span>
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(record.id, record.stage)}
                                                        className="px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors flex items-center gap-1"
                                                    >
                                                        <Trash2 size={12} />
                                                        <span>{t('common.delete')}</span>
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Member */}
                                            <div className="flex items-center gap-1.5 text-xs text-gray-600 mb-2">
                                                <User size={12} className="text-gray-400" />
                                                <span className="font-medium">{t('project.businessPlan.memberLabel')}:</span>
                                                <span>{getMemberName(record.member)}</span>
                                            </div>

                                            {/* Comments */}
                                            {record.comments && (
                                                <div className="mt-3 pt-3 border-t border-gray-200">
                                                    <div
                                                        className="text-xs text-gray-600 prose prose-sm max-w-none line-clamp-3"
                                                        dangerouslySetInnerHTML={{ __html: record.comments }}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Business Plan Drawer */}
            <BusinessPlanDrawer
                isOpen={isDrawerOpen}
                onClose={() => {
                    updateParams({ planId: null });
                }}
                initialData={editingRecord}
                onSave={handleSave}
                members={members}
                stages={BUSINESS_STAGES}
            />

            {/* Confirm Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default ProjectDrawerBusinessPlan;
