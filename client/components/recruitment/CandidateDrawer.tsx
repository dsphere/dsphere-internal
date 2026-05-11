import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, FileText, Loader2, CheckCircle, Trash2, User } from 'lucide-react';
import { Candidate, JobPosting } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import CandidateDrawerTabs from './CandidateDrawerTabs';
import BasicInfoTab from './BasicInfoTab';
import WorkExperienceTab from './WorkExperienceTab';
import EducationTab from './EducationTab';
import ProjectsTab from './ProjectsTab';
import CertificatesTab from './CertificatesTab';
import ResumeViewer from './ResumeViewer';
import { useDialog } from '../../hooks/useDialog';
import { reportUsage } from '../../utils/reportUsage';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface CandidateDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    candidate?: Candidate;
    jobs: JobPosting[];
    onSave: () => void;
    onDelete?: (id: string, name: string) => void;
}

const CandidateDrawer: React.FC<CandidateDrawerProps> = ({ isOpen, onClose, candidate, jobs, onSave, onDelete }) => {
    const { t } = useLanguage();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const [formData, setFormData] = useState<Partial<Candidate>>({
        name: '',
        email: '',
        phone: '',
        age: undefined,
        gender: undefined,
        status: 'New',
        rating: 0,
        skills: '',
        notes: '',
        jobId: '',
        resumeUrl: '',
        parsedData: {},
        educationHistory: [],
        workExperience: [],
        projectExperience: [],
        certificates: [],
        nextAction: '',
        nextActionDueAt: '',
        sourceChannel: '',
        offerStatus: 'None',
        rejectionReason: '',
        joinedAt: ''
    });
    const [loading, setLoading] = useState(false);
    const [parsing, setParsing] = useState(false);
    const [autoSaving, setAutoSaving] = useState(false);
    const [showSavedIndicator, setShowSavedIndicator] = useState(false);
    
    const [searchParams, setSearchParams] = useSearchParams();
    const urlTab = searchParams.get('drawerTab') as 'basic' | 'work' | 'education' | 'projects' | 'certificates' | null;
    const validTabs = ['basic', 'work', 'education', 'projects', 'certificates'];
    const activeTab = (urlTab && validTabs.includes(urlTab)) ? urlTab : 'basic';

    const setActiveTab = (tab: 'basic' | 'work' | 'education' | 'projects' | 'certificates') => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('drawerTab', tab);
            return newParams;
        }, { replace: true });
    };

    const [isResumeViewerOpen, setIsResumeViewerOpen] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const savedIndicatorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastSavedSnapshotRef = useRef<string>('');

    const buildPayload = (data: Partial<Candidate>) => ({
        job_id: data.jobId,
        name: data.name,
        email: data.email,
        phone: data.phone,
        age: data.age,
        gender: data.gender,
        resume_url: data.resumeUrl,
        status: data.status,
        rating: data.rating,
        skills: data.skills,
        notes: data.notes,
        parsed_data: data.parsedData || {},
        education_history: data.educationHistory,
        work_experience: data.workExperience,
        project_experience: data.projectExperience,
        certificates: data.certificates,
        next_action: data.nextAction,
        next_action_due_at: data.nextActionDueAt,
        source_channel: data.sourceChannel,
        offer_status: data.offerStatus,
        rejection_reason: data.rejectionReason,
        joined_at: data.joinedAt
    });

    useEffect(() => {
        const initialFormData: Partial<Candidate> = candidate
            ? {
                name: candidate.name,
                email: candidate.email,
                phone: candidate.phone,
                age: candidate.age,
                gender: candidate.gender,
                status: candidate.status,
                rating: candidate.rating,
                skills: candidate.skills,
                notes: candidate.notes,
                jobId: candidate.jobId ? String(candidate.jobId) : '',
                resumeUrl: candidate.resumeUrl,
                parsedData: candidate.parsedData || {},
                educationHistory: candidate.educationHistory || [],
                workExperience: candidate.workExperience || [],
                projectExperience: candidate.projectExperience || [],
                certificates: candidate.certificates || [],
                nextAction: candidate.nextAction || '',
                nextActionDueAt: candidate.nextActionDueAt || '',
                sourceChannel: candidate.sourceChannel || '',
                offerStatus: candidate.offerStatus || 'None',
                rejectionReason: candidate.rejectionReason || '',
                joinedAt: candidate.joinedAt || ''
            }
            : {
                name: '',
                email: '',
                phone: '',
                age: undefined,
                gender: undefined,
                status: 'New',
                rating: 0,
                skills: '',
                notes: '',
                jobId: '',
                resumeUrl: '',
                parsedData: {},
                educationHistory: [],
                workExperience: [],
                projectExperience: [],
                certificates: [],
                nextAction: '',
                nextActionDueAt: '',
                sourceChannel: '',
                offerStatus: 'None',
                rejectionReason: '',
                joinedAt: ''
            };

        setFormData(initialFormData);
        lastSavedSnapshotRef.current = JSON.stringify(buildPayload(initialFormData));

        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
            autoSaveTimerRef.current = null;
        }

        if (!candidate) {
            setAutoSaving(false);
            setShowSavedIndicator(false);
        }
        if (savedIndicatorTimerRef.current) {
            clearTimeout(savedIndicatorTimerRef.current);
            savedIndicatorTimerRef.current = null;
        }
    }, [candidate, isOpen]);

    useEffect(() => {
        if (!isOpen || !candidate) return;

        const currentSnapshot = JSON.stringify(buildPayload(formData));
        if (currentSnapshot === lastSavedSnapshotRef.current) return;

        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
        }
        setShowSavedIndicator(false);

        autoSaveTimerRef.current = setTimeout(async () => {
            setAutoSaving(true);
            try {
                const res = await fetch(`/api/recruitment/candidates/${candidate.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(buildPayload(formData))
                });

                if (!res.ok) throw new Error(t('recruitment.notification.saveCandidateFailed'));
                reportUsage('RECRUITMENT', 'edit');
                lastSavedSnapshotRef.current = JSON.stringify(buildPayload(formData));
                setShowSavedIndicator(true);
                if (savedIndicatorTimerRef.current) {
                    clearTimeout(savedIndicatorTimerRef.current);
                }
                savedIndicatorTimerRef.current = setTimeout(() => {
                    setShowSavedIndicator(false);
                }, 1800);
            } catch (error) {
                console.error(error);
                showError(t('recruitment.notification.saveCandidateFailed'));
            } finally {
                setAutoSaving(false);
            }
        }, 700);

        return () => {
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
                autoSaveTimerRef.current = null;
            }
        };
    }, [formData, candidate, isOpen, t, showError]);

    useEffect(() => {
        return () => {
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
                autoSaveTimerRef.current = null;
            }
            if (savedIndicatorTimerRef.current) {
                clearTimeout(savedIndicatorTimerRef.current);
                savedIndicatorTimerRef.current = null;
            }
        };
    }, []);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (candidate) return;

        setLoading(true);
        try {
            const res = await fetch('/api/recruitment/candidates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildPayload(formData))
            });

            if (!res.ok) throw new Error(t('recruitment.notification.saveCandidateFailed'));

            reportUsage('RECRUITMENT', 'create');
            onSave();
            onClose();
        } catch (error) {
            console.error(error);
            showError(t('recruitment.notification.saveCandidateFailed'));
        } finally {
            setLoading(false);
        }
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setParsing(true);

        try {
            const parseFormData = new FormData();
            parseFormData.append('file', file);

            const parseRes = await fetch('/api/recruitment/parse-resume', {
                method: 'POST',
                body: parseFormData
            });

            const parseResult = await parseRes.json();

            if (parseResult.error) {
                throw new Error(parseResult.error);
            }

            setFormData(prev => ({
                ...prev,
                name: parseResult.name || prev.name,
                email: parseResult.email || prev.email,
                phone: parseResult.phone || prev.phone,
                age: parseResult.age || prev.age,
                gender: parseResult.gender || prev.gender,
                skills: parseResult.skills || prev.skills,
                notes: parseResult.notes || prev.notes,
                resumeUrl: parseResult.resume_url || prev.resumeUrl,
                parsedData: parseResult.parsed_data || prev.parsedData,
                educationHistory: parseResult.education_history || prev.educationHistory,
                workExperience: parseResult.work_experience || prev.workExperience,
                projectExperience: parseResult.project_experience || prev.projectExperience,
                certificates: parseResult.certificates || prev.certificates
            }));

            console.log('Parsed resume data:', parseResult);

        } catch (error) {
            console.error("Resume parsing error", error);
            showError(t('recruitment.notification.uploadFailed'));
        } finally {
            setParsing(false);
        }
    };

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={candidate ? formData.name || t('recruitment.candidateDrawer.title') : t('recruitment.candidateDrawer.createTitle')}
                subtitle={candidate ? formData.name : t('recruitment.candidateDrawer.subtitle')}
                headerIcon={<User size={22} />}
                headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
                widthClass="w-full md:w-[1200px]"
                headerTabs={<CandidateDrawerTabs activeTab={activeTab} setActiveTab={setActiveTab} />}
                headerActions={
                    <>
                        {candidate && autoSaving && (
                            <span className="text-xs text-blue-100 bg-white/10 border border-white/20 rounded px-2 py-1">
                                {t('recruitment.common.saving')}
                            </span>
                        )}
                        {candidate && !autoSaving && showSavedIndicator && (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-100 bg-emerald-500/20 border border-emerald-200/30 rounded px-2 py-1">
                                <CheckCircle size={12} />
                                {t('common.saved')}
                            </span>
                        )}
                    </>
                }
                footerDeleteAction={
                    candidate && onDelete
                        ? {
                              id: 'delete',
                              label: t('common.delete', 'Delete'),
                              icon: <Trash2 size={18} />,
                              onClick: () => onDelete(candidate.id, candidate.name),
                              variant: 'danger' as const,
                          }
                        : undefined
                }
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.close', 'Close'),
                        onClick: onClose,
                        variant: 'secondary' as const,
                    },
                    {
                        id: 'save',
                        label: loading ? t('common.saving', 'Saving...') : t('common.save', 'Save'),
                        onClick: () => {
                            if (!candidate) {
                                handleCreate({ preventDefault: () => {} } as React.FormEvent);
                            }
                        },
                        variant: 'primary' as const,
                        disabled: loading || !!candidate,
                        icon: <Save size={18} />,
                    },
                ]}
            >
                <form id="candidate-form" onSubmit={handleCreate} className="p-6 space-y-6">

                    {/* Tab Content */}
                    {activeTab === 'basic' && (
                        <BasicInfoTab
                            formData={formData}
                            setFormData={setFormData}
                            jobs={jobs}
                            fileInputRef={fileInputRef}
                            parsing={parsing}
                            handleFileChange={handleFileChange}
                            onViewResume={() => setIsResumeViewerOpen(true)}
                            isEditMode={true}
                        />
                    )}
                    {activeTab === 'work' && <WorkExperienceTab formData={formData} setFormData={setFormData} isEditMode={true} />}
                    {activeTab === 'education' && <EducationTab formData={formData} setFormData={setFormData} isEditMode={true} />}
                    {activeTab === 'projects' && <ProjectsTab formData={formData} setFormData={setFormData} isEditMode={true} />}
                    {activeTab === 'certificates' && <CertificatesTab formData={formData} setFormData={setFormData} isEditMode={true} />}

                    {/* Parsed Data Preview (shown on all tabs) */}
                    {formData.parsedData && formData.parsedData.text && (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-3">
                            <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                <FileText size={14} /> {t('recruitment.candidateDrawer.preview.title')}
                            </h4>
                            <div className="text-xs text-gray-600 whitespace-pre-wrap max-h-40 overflow-y-auto font-mono bg-gray-50 rounded-lg p-3 border border-gray-100">
                                {formData.parsedData.preview || t('recruitment.candidateDrawer.preview.empty')}
                            </div>
                        </div>
                    )}

                </form>
            </StandardDrawer>

            {/* Resume Viewer Modal */}
            {formData.resumeUrl && (
                <ResumeViewer
                    isOpen={isResumeViewerOpen}
                    onClose={() => setIsResumeViewerOpen(false)}
                    resumeUrl={formData.resumeUrl}
                    candidateName={formData.name}
                />
            )}

            {/* Error Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default CandidateDrawer;
