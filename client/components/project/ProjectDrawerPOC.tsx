import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { Plus, Edit2, Trash2, Users, Clock, FileText } from 'lucide-react';
import { api } from '../../services/api';
import POCTrialDrawer from './POCTrialDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useDialog } from '../../hooks/useDialog';

interface ProjectDrawerPOCProps {
    projectId: string;
    members: any[];
}

interface POCTrial {
    id: string;
    projectId: string;
    stage: string;
    date: string | null;
    members: number[];
    comments: string;
    createdAt: string;
    updatedAt: string;
}

const POC_STAGES = [
    'Product Introduction',
    'User Onboarding',
    'Deployment',
    'Evaluation Review',
    'Commercial Discussion'
];

const ProjectDrawerPOC: React.FC<ProjectDrawerPOCProps> = ({ projectId, members }) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { dialogConfig, showDialog, showError, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [trials, setTrials] = useState<POCTrial[]>([]);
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

    const pocId = searchParams.get('pocId');
    const isDrawerOpen = !!pocId;

    const editingTrial = useMemo(() => {
        if (!pocId || pocId === 'new') return null;
        return trials.find(t => t.id === pocId) || null;
    }, [trials, pocId]);

    // Get localized stage names
    const getLocalizedStageName = (stage: string) => t(`project.poc.stage.${stage}`) || stage;

    useEffect(() => {
        loadTrials();
    }, [projectId]);

    const loadTrials = async () => {
        try {
            setLoading(true);
            const data = await api.getPOCTrials(projectId);
            setTrials(data);
        } catch (error) {
            console.error('Failed to load POC trials:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (formData: any) => {
        if (editingTrial) {
            // Update existing
            const updated = await api.updatePOCTrial(editingTrial.id, formData);
            setTrials(prev => prev.map(t => t.id === editingTrial.id ? updated : t));
        } else {
            // Create new
            const created = await api.createPOCTrial(projectId, formData);
            setTrials(prev => [...prev, created]);
        }
        updateParams({ pocId: null });
    };

    const handleEdit = (trial: POCTrial) => {
        updateParams({ pocId: trial.id });
    };

    const confirmDelete = async (id: string) => {
        try {
            await api.deletePOCTrial(id);
            setTrials(prev => prev.filter(t => t.id !== id));
            if (pocId === id) {
                updateParams({ pocId: null });
            }
        } catch (error) {
            console.error('Failed to delete POC trial:', error);
            showError(t('project.poc.deleteFailed') || 'Failed to delete POC trial');
        }
    };

    const handleDelete = (id: string) => {
        showDialog(
            t('project.poc.deleteConfirmTitle') || 'Delete POC Trial',
            t('project.poc.deleteConfirmMessage') || 'Are you sure you want to delete this POC trial record?',
            'warning',
            () => confirmDelete(id),
            t('common.confirm') || 'Confirm'
        );
    };

    const getMemberNames = (memberIds: number[]) => {
        if (!memberIds || memberIds.length === 0) return 'Not assigned';
        return memberIds
            .map(id => members.find(m => m.id === id)?.name || `User ${id}`)
            .join(', ');
    };

    return (
        <div className="space-y-6 animate-fade-in p-4">
            {/* Trial Records - Timeline Style */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-gray-100 bg-gray-50">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                            <FileText size={14} />
                        </span>
                        <span>{tt('project.poc.title', 'POC')}</span>
                    </h3>
                </div>

                {loading ? (
                    <div className="p-8 text-center text-gray-500 text-sm">{t('common.loading') || 'Loading...'}</div>
                ) : trials.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 text-sm">
                        {t('project.poc.noRecords') || 'No trial records yet.'}
                    </div>
                ) : (
                    <div className="p-6 pl-32">
                        {/* Vertical Timeline */}
                        <div className="relative">
                            {/* Timeline Line */}
                            <div className="absolute left-24 top-0 bottom-0 w-0.5 bg-gray-200"></div>

                            {/* Timeline Items */}
                            <div className="space-y-6">
                                {trials.map((trial, index) => (
                                    <div key={trial.id} className="relative pl-12 group">
                                        {/* Timeline Dot with Timestamp */}
                                        <div className="absolute left-0 top-1 flex items-center">
                                            {/* Timestamp - positioned to the left of the dot */}
                                            {trial.date && (
                                                <div className="absolute right-12 text-xs text-gray-500 font-medium whitespace-nowrap">
                                                    {new Date(trial.date).toLocaleDateString('en-US', {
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
                                                        {getLocalizedStageName(trial.stage)}
                                                    </h4>
                                                    {trial.date && (
                                                        <div className="flex items-center gap-1 text-xs text-gray-500">
                                                            <Clock size={12} />
                                                            {new Date(trial.date).toLocaleDateString('en-US', {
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
                                                        onClick={() => handleEdit(trial)}
                                                        className="px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors flex items-center gap-1"
                                                    >
                                                        <Edit2 size={12} />
                                                        <span>{t('common.edit')}</span>
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(trial.id)}
                                                        className="px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors flex items-center gap-1"
                                                    >
                                                        <Trash2 size={12} />
                                                        <span>{t('common.delete')}</span>
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Members */}
                                            <div className="flex items-center gap-1.5 text-xs text-gray-600 mb-2">
                                                <Users size={12} className="text-gray-400" />
                                                <span className="font-medium">{t('table.members') || 'Members'}:</span>
                                                <span>{getMemberNames(trial.members)}</span>
                                            </div>

                                            {/* Comments */}
                                            {trial.comments && (
                                                <div className="mt-3 pt-3 border-t border-gray-200">
                                                    <div
                                                        className="text-xs text-gray-600 prose prose-sm max-w-none line-clamp-3"
                                                        dangerouslySetInnerHTML={{ __html: trial.comments }}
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

            {/* POC Trial Drawer */}
            <POCTrialDrawer
                isOpen={isDrawerOpen}
                onClose={() => {
                    updateParams({ pocId: null });
                }}
                initialData={editingTrial ? {
                    id: editingTrial.id,
                    stage: editingTrial.stage,
                    date: editingTrial.date || '',
                    members: editingTrial.members,
                    comments: editingTrial.comments
                } : null}
                onSave={handleSave}
                members={members}
                stages={POC_STAGES}
            />
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default ProjectDrawerPOC;
