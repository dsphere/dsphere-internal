import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { api } from '../../../services/api';
import { reportUsage } from '../../../utils/reportUsage';
import { Save, Loader2, FileText, Trash2 } from 'lucide-react';
import { useDialog } from '../../../hooks/useDialog';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import StandardFileUploadCard from '../../uicontrols/StandardFileUploadCard';
import { getFileName, getOssProxyUrl } from '../../../utils/previewEncryptedFile';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface PRDDocumentDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onSaved: () => void;
    documentId?: string;
}

interface PRDFormData {
    name: string;
    version: string;
    owner_id: number | null;
    file_path: string;
    status: 'Draft' | 'Evaluating' | 'Approved' | 'Rejected';
    risk_evaluation: string;
}

const PRDDocumentDrawer: React.FC<PRDDocumentDrawerProps> = ({
    isOpen,
    onClose,
    onSaved,
    documentId
}) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { showNotification } = useNotification();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [submittingFeedback, setSubmittingFeedback] = useState(false);
    const [evaluatingRisk, setEvaluatingRisk] = useState(false);
    const [selectedPRDFile, setSelectedPRDFile] = useState<File | null>(null);
    const [members, setMembers] = useState<any[]>([]);
    const lastAutoFilledNameRef = useRef<string>('');
    const isMountedRef = useRef(true);

    const [formData, setFormData] = useState<PRDFormData>({
        name: '',
        version: '',
        owner_id: null,
        file_path: '',
        status: 'Draft',
        risk_evaluation: ''
    });

    useEffect(() => {
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (isOpen) {
            loadMembers();
            if (documentId) {
                loadDocument();
            } else {
                resetForm();
            }
        }
    }, [isOpen, documentId]);

    const loadMembers = async () => {
        try {
            const membersData = await api.getCustomerDirectoryMembers();
            setMembers(membersData);
        } catch (error) {
            console.error('Failed to load members:', error);
        }
    };

    const resetForm = () => {
        lastAutoFilledNameRef.current = '';
        setSelectedPRDFile(null);
        setFormData({
            name: '',
            version: '',
            owner_id: null,
            file_path: '',
            status: 'Draft',
            risk_evaluation: ''
        });
    };

    const loadDocument = async () => {
        if (!documentId) return;

        try {
            setLoading(true);
            const doc = await api.getPRDDocument(documentId);
            lastAutoFilledNameRef.current = '';
            setSelectedPRDFile(null);
            setFormData({
                name: doc.name,
                version: doc.version || '',
                owner_id: doc.owner_id,
                file_path: doc.file_path || '',
                status: doc.status || 'Draft',
                risk_evaluation: doc.risk_evaluation || ''
            });
        } catch (error) {
            console.error('Failed to load PRD document:', error);
            showNotification(t('requirement.prd.loadError'), 'error');
            onClose();
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!formData.name.trim()) {
            showNotification(t('requirement.prd.form.nameRequired'), 'error');
            return;
        }

        try {
            setSaving(true);

            if (documentId) {
                await api.updatePRDDocument(documentId, formData);
                reportUsage('PRODUCT_ROADMAP', 'edit');
                showNotification(t('requirement.prd.updateSuccess'), 'success');
            } else {
                await api.createPRDDocument(formData);
                reportUsage('PRODUCT_ROADMAP', 'create');
                showNotification(t('requirement.prd.createSuccess'), 'success');
            }

            onSaved();
            onClose();
        } catch (error) {
            console.error('Failed to save PRD document:', error);
            showNotification(t('requirement.prd.saveError'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const handlePRDFileChange = async (file: File | null) => {
        setSelectedPRDFile(file);
        if (!file) {
            return;
        }

        try {
            setUploading(true);
            const uploadResult = await api.uploadFile(file, 'prd_documents');
            const savedPath = uploadResult?.filePath || uploadResult?.ossUrl || uploadResult?.url || '';
            const fileNameWithoutExt = file.name.replace(/\.[^/.]+$/, '');

            setFormData(prev => {
                const shouldAutoFillName =
                    !prev.name.trim() || prev.name.trim() === lastAutoFilledNameRef.current;
                if (shouldAutoFillName) {
                    lastAutoFilledNameRef.current = fileNameWithoutExt;
                }
                return {
                    ...prev,
                    name: shouldAutoFillName ? fileNameWithoutExt : prev.name,
                    file_path: savedPath
                };
            });
            showNotification(t('requirement.prd.uploadSuccess'), 'success');
        } catch (error) {
            console.error('Failed to upload PRD file:', error);
            showNotification(t('requirement.prd.uploadFailed'), 'error');
            setSelectedPRDFile(null);
        } finally {
            setUploading(false);
        }
    };

    const handleDelete = async () => {
        if (!documentId) return;
        showDialog(
            t('common.confirmDelete'),
            t('requirement.prd.deleteConfirm'),
            'danger',
            async () => {
                closeDialog();
                try {
                    setDeleting(true);
                    await api.deletePRDDocument(documentId);
                    showNotification(t('requirement.prd.deleteSuccess'), 'success');
                    onSaved();
                    onClose();
                } catch (error) {
                    console.error('Failed to delete PRD document:', error);
                    showNotification(t('requirement.prd.error'), 'error');
                } finally {
                    setDeleting(false);
                }
            },
            t('common.delete')
        );
    };

    const parseEvaluationMeta = (evaluation: string) => {
        const model = (evaluation.match(/模型:\s*(.+)/)?.[1] || '').trim();
        const promptVersion = (evaluation.match(/提示词版本:\s*(.+)/)?.[1] || '').trim();
        const confidence = (evaluation.match(/置信度:\s*(\d+)/)?.[1] || '').trim();
        return { model, promptVersion, confidence };
    };

    const handleSubmitFeedback = async (verdict: 'accepted' | 'rejected') => {
        if (!documentId) return;
        try {
            setSubmittingFeedback(true);
            await api.submitPRDEvaluationFeedback(documentId, { verdict });
            showNotification(
                verdict === 'accepted'
                    ? t('requirement.prd.feedbackAccepted')
                    : t('requirement.prd.feedbackRejected'),
                'success'
            );
        } catch (error) {
            console.error('Failed to submit PRD feedback:', error);
            showNotification(t('requirement.prd.error'), 'error');
        } finally {
            setSubmittingFeedback(false);
        }
    };

    const handleTriggerRiskEvaluation = async () => {
        if (!documentId) return;

        const pollEvaluationJob = async (jobId: string) => {
            const maxAttempts = 45;
            for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
                try {
                    const job = await api.getAsyncJobStatus(jobId);
                    const status = String(job?.status || '').toLowerCase();
                    const isDone = status === 'success' || status === 'failed' || status === 'error';
                    if (!isDone) {
                        await new Promise((resolve) => setTimeout(resolve, 2000));
                        continue;
                    }

                    // Pull latest document state so status/risk report auto-refresh in drawer.
                    await loadDocument();
                    onSaved();
                    if (isMountedRef.current) {
                        showNotification(
                            status === 'success'
                                ? (t('requirement.prd.evaluateSuccess') || 'Risk evaluation completed')
                                : (t('requirement.prd.error') || 'Risk evaluation failed'),
                            status === 'success' ? 'success' : 'error'
                        );
                    }
                    return;
                } catch {
                    await new Promise((resolve) => setTimeout(resolve, 2000));
                }
            }

            if (isMountedRef.current) {
                showNotification(t('requirement.prd.error') || 'Risk evaluation timeout', 'error');
            }
        };

        try {
            setEvaluatingRisk(true);
            const job = await api.evaluatePRDRiskAsync(documentId);
            setFormData((prev) => ({
                ...prev,
                status: 'Evaluating'
            }));
            showNotification(t('requirement.prd.evaluateSuccess'), 'success');
            if (job?.id) {
                void pollEvaluationJob(String(job.id));
            } else {
                // Fallback for unexpected response shape: refresh once after short delay.
                setTimeout(() => {
                    if (isMountedRef.current) {
                        void loadDocument();
                        onSaved();
                    }
                }, 3000);
            }
        } catch (error) {
            console.error('Failed to evaluate PRD risk:', error);
            showNotification(t('requirement.prd.error'), 'error');
        } finally {
            setEvaluatingRisk(false);
        }
    };

    if (!isOpen) return null;

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={documentId ? t('requirement.prd.editDocument') : t('requirement.prd.addDocument')}
                widthClass="MiddleDrawerWidth"
                headerIcon={<FileText size={22} />}
                headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
                footer={
                    <div className="w-full flex justify-between items-center">
                        <div className="flex items-center gap-3">
                            {documentId && (
                                <button
                                    onClick={handleDelete}
                                    disabled={saving || deleting || uploading}
                                    className="px-6 py-2 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 transition-colors font-medium flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {deleting ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                                    {t('common.delete')}
                                </button>
                            )}
                            <button
                                onClick={onClose}
                                className="px-6 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors font-medium disabled:opacity-50"
                                disabled={saving || deleting || uploading}
                            >
                                {t('common.cancel')}
                            </button>
                        </div>
                        <button
                            onClick={handleSave}
                            disabled={saving || deleting || uploading}
                            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {saving || uploading ? (
                                <>
                                    <Loader2 size={18} className="animate-spin" />
                                    {uploading ? t('requirement.prd.uploading') : t('requirement.prd.saving')}
                                </>
                            ) : (
                                <>
                                    <Save size={18} />
                                    {t('requirement.prd.save')}
                                </>
                            )}
                        </button>
                    </div>
                }
            >
                <div className="space-y-6">
                    {loading ? (
                        <div className="flex items-center justify-center py-20">
                            <Loader2 className="animate-spin text-blue-600" size={32} />
                        </div>
                    ) : (
                        <>
                            {/* Basic Info Section */}
                            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider pb-2 border-b border-gray-100 flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <FileText size={14} />
                                    </span>
                                    <span>{tt('requirement.prd.section.basicInfo', 'Basic Info')}</span>
                                </h3>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="md:col-span-2">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {t('requirement.prd.form.name')} <span className="text-red-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                            placeholder={t('requirement.prd.form.namePlaceholder')}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {t('requirement.prd.form.version')}
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.version}
                                            onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                                            placeholder={t('requirement.prd.form.versionPlaceholder')}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {t('requirement.prd.form.status')}
                                        </label>
                                        <select
                                            value={formData.status}
                                            onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all bg-white"
                                        >
                                            <option value="Draft">{t('requirement.prd.status.draft')}</option>
                                            <option value="Evaluating">{t('requirement.prd.status.evaluating')}</option>
                                            <option value="Approved">{t('requirement.prd.status.approved')}</option>
                                            <option value="Rejected">{t('requirement.prd.status.rejected')}</option>
                                        </select>
                                    </div>

                                    <div className="md:col-span-2">
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            {t('requirement.prd.form.owner')}
                                        </label>
                                        <MemberSingleSelect
                                            members={members}
                                            selectedId={formData.owner_id}
                                            onChange={(selectedId) => setFormData({ ...formData, owner_id: selectedId as number | null })}
                                            placeholder={t('requirement.prd.form.selectOwner')}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* File Upload Section */}
                            <StandardFileUploadCard
                                label={t('requirement.prd.section.file')}
                                selectedFile={selectedPRDFile}
                                onFileChange={(file) => {
                                    void handlePRDFileChange(file);
                                }}
                                promptText={t('requirement.prd.uploadFile')}
                                helperText="PDF / Office / Markdown / TXT up to 10MB"
                                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.md,.markdown,.txt"
                                listTitle={t('requirement.prd.section.file')}
                                emptyStateLabel={t('requirement.prd.uploadFile')}
                                persistedFiles={
                                    selectedPRDFile || !formData.file_path
                                        ? []
                                        : [{
                                            id: formData.file_path,
                                            name: getFileName(formData.file_path) || formData.file_path,
                                            previewUrl: getOssProxyUrl(formData.file_path)
                                        }]
                                }
                                statusBadgeText={uploading ? t('requirement.prd.uploading') : undefined}
                            />

                            {/* AI Risk Evaluation Section */}
                            {documentId && (
                                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
                                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider pb-2 border-b border-gray-100 flex justify-between items-center">
                                        <span className="inline-flex items-center gap-2">
                                            <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                                <FileText size={14} />
                                            </span>
                                            <span>{tt('requirement.prd.section.risk', 'Risk Evaluation')}</span>
                                        </span>
                                    <button
                                        type="button"
                                        onClick={handleTriggerRiskEvaluation}
                                        disabled={evaluatingRisk || submittingFeedback}
                                        className="px-3 py-1.5 text-xs font-medium rounded border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                                    >
                                        {evaluatingRisk
                                            ? t('requirement.prd.evaluating')
                                            : t('requirement.prd.evaluateRisk')}
                                    </button>
                                    </h3>
                                    <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
                                        {t('requirement.prd.evaluatingHint')}
                                    </div>

                                    <div className="bg-gray-50 rounded-lg p-4 border border-gray-200 min-h-[100px]">
                                        {formData.risk_evaluation ? (
                                            <>
                                                {(() => {
                                                    const meta = parseEvaluationMeta(formData.risk_evaluation);
                                                    return (
                                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mb-3">
                                                            <div className="px-2 py-1 rounded border border-indigo-200 bg-indigo-50">
                                                                <div className="text-[10px] text-indigo-600">{t('requirement.prd.labels.model')}</div>
                                                                <div className="text-xs text-indigo-800 truncate">{meta.model || t('roadmap.common.emptyValue')}</div>
                                                            </div>
                                                            <div className="px-2 py-1 rounded border border-violet-200 bg-violet-50">
                                                                <div className="text-[10px] text-violet-600">{t('requirement.prd.labels.prompt')}</div>
                                                                <div className="text-xs text-violet-800">{meta.promptVersion || t('roadmap.common.emptyValue')}</div>
                                                            </div>
                                                            <div className="px-2 py-1 rounded border border-amber-200 bg-amber-50">
                                                                <div className="text-[10px] text-amber-600">{t('requirement.prd.labels.confidence')}</div>
                                                                <div className="text-xs text-amber-800">{meta.confidence ? `${meta.confidence}%` : t('roadmap.common.emptyValue')}</div>
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                                <div className="prose prose-sm max-w-none text-gray-700 whitespace-pre-wrap">
                                                    {formData.risk_evaluation}
                                                </div>
                                                <div className="flex justify-end gap-2 mt-3 pt-3 border-t border-gray-200">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSubmitFeedback('accepted')}
                                                        disabled={submittingFeedback}
                                                        className="px-3 py-1.5 text-xs font-medium rounded border border-emerald-300 bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors disabled:opacity-60"
                                                    >
                                                        {t('requirement.prd.feedback.accept')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSubmitFeedback('rejected')}
                                                        disabled={submittingFeedback}
                                                        className="px-3 py-1.5 text-xs font-medium rounded border border-rose-300 bg-rose-100 text-rose-700 hover:bg-rose-200 transition-colors disabled:opacity-60"
                                                    >
                                                        {t('requirement.prd.feedback.reject')}
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="text-center text-gray-400 py-4 italic">
                                                {t('requirement.prd.noRiskEvaluation')}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </StandardDrawer>
        <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default PRDDocumentDrawer;
