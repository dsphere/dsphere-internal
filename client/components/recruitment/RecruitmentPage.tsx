
import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation, useMatch, useSearchParams } from 'react-router-dom';
import { Briefcase, Users, Plus, Search, MapPin, Calendar, FileText, ChevronRight, Download, Trash2, Sparkles, Settings, CalendarCheck, Loader } from 'lucide-react';
import { JobPosting, Candidate } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import { useAuth } from '../../contexts/useAuth';
import JobDrawer from './JobDrawer';
import CandidateDrawer from './CandidateDrawer';
import InterviewDrawer from './InterviewDrawer';
import InterviewResultModal from './InterviewResultModal';
import ResumeViewer from './ResumeViewer';
import RecruitmentSettings from './RecruitmentSettings';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import TabSelector, { type TabOption } from '../uicontrols/TabSelector';
import { canViewPageTab } from '../../utils/accessControl';
import { RECRUITMENT_TAB_KEY, type RecruitmentTabId } from '../../constants/permissions';

const RECRUITMENT_TAB_PATH: Record<RecruitmentTabId, string> = {
    candidates: '/recruitment/candidates',
    myInterviews: '/recruitment/interviews',
    jobs: '/recruitment/jobs',
    settings: '/recruitment/settings'
};

// Helper function to format interview type for display
const formatInterviewType = (type: string): string => {
    if (type === 'On-site' || type === 'On_site') return 'On Site';
    return type;
};

const extractCandidateEvaluationErrorMessage = (error: unknown): string => {
    const fallback = 'Failed to evaluate candidate. Please ensure the candidate has a parsed resume and an assigned job position.';
    const e = error as {
        message?: string;
        data?: { details?: string; detail?: string; error?: string };
        response?: { data?: { details?: string; detail?: string; error?: string } };
    };

    const serverDetails = String(
        e?.response?.data?.details
        || e?.response?.data?.detail
        || e?.data?.details
        || e?.data?.detail
        || ''
    ).trim();

    // Show a user-facing, actionable dialog message for known gateway validation failures.
    if (serverDetails.toLowerCase().includes('max_tokens')) {
        return `AI evaluation request is invalid: model token limit exceeded. Please reduce max output tokens in LLM Gateway settings. (${serverDetails})`;
    }

    if (serverDetails) {
        return serverDetails;
    }

    const message = String(e?.message || '').trim();
    if (message) return message;
    return fallback;
};

interface CandidateSavedView {
    id: string;
    name: string;
    filters: Record<string, string>;
}

const CANDIDATE_SAVED_VIEWS_STORAGE_KEY = 'recruitment.candidate.savedViews.v1';

const RecruitmentPage: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { t } = useLanguage();
    const { user } = useAuth();

    const allowedRecruitmentTabs = useMemo(() => {
        const all: RecruitmentTabId[] = ['candidates', 'myInterviews', 'jobs', 'settings'];
        return all.filter((id) => canViewPageTab(user, RECRUITMENT_TAB_KEY, id));
    }, [user]);

    // Derive active tab from URL
    const getActiveTab = () => {
        const path = location.pathname;
        if (path.includes('/jobs')) return 'jobs';
        if (path.includes('/interviews')) return 'myInterviews';
        if (path.includes('/settings')) return 'settings';
        return 'candidates';
    };

    const activeTab = getActiveTab();

    useEffect(() => {
        if (allowedRecruitmentTabs.length === 0) return;
        if (!allowedRecruitmentTabs.includes(activeTab as RecruitmentTabId)) {
            navigate(RECRUITMENT_TAB_PATH[allowedRecruitmentTabs[0]], { replace: true });
        }
    }, [activeTab, allowedRecruitmentTabs, navigate]);

    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [jobs, setJobs] = useState<JobPosting[]>([]);
    const [candidates, setCandidates] = useState<Candidate[]>([]);
    const [myInterviews, setMyInterviews] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [isJobDrawerOpen, setIsJobDrawerOpen] = useState(false);
    const [isCandidateDrawerOpen, setIsCandidateDrawerOpen] = useState(false);
    const [isInterviewDrawerOpen, setIsInterviewDrawerOpen] = useState(false);
    const [isInterviewResultModalOpen, setIsInterviewResultModalOpen] = useState(false);
    const [selectedInterview, setSelectedInterview] = useState<any | null>(null);
    const [isResumeViewerOpen, setIsResumeViewerOpen] = useState(false);
    const [selectedJob, setSelectedJob] = useState<JobPosting | undefined>(undefined);
    const [selectedCandidate, setSelectedCandidate] = useState<Candidate | undefined>(undefined);
    const [interviewCandidate, setInterviewCandidate] = useState<{ id: number; name: string } | null>(null);
    const [viewingResumeUrl, setViewingResumeUrl] = useState<string>('');
    const [viewingCandidateName, setViewingCandidateName] = useState<string>('');
    const [isEvaluating, setIsEvaluating] = useState(false);
    const [evaluationResult, setEvaluationResult] = useState<any>(null);
    const [showEvaluationModal, setShowEvaluationModal] = useState(false);
    const [editingApplyingForCandidateId, setEditingApplyingForCandidateId] = useState<string | null>(null);
    const [editingApplyingForJobId, setEditingApplyingForJobId] = useState<string>('');
    const [updatingApplyingForCandidateId, setUpdatingApplyingForCandidateId] = useState<string | null>(null);
    const [savedViews, setSavedViews] = useState<CandidateSavedView[]>([]);

    // Derived state from URL
    const filterJobId = searchParams.get('jobId') || '';
    const filterStatus = searchParams.get('status') || '';
    const filterHasPhone = searchParams.get('hasPhone') || '';
    const filterGender = searchParams.get('gender') || '';
    const filterJobChangeFrequency = searchParams.get('jobChangeFrequency') || '';
    const filterSalaryLevel = searchParams.get('salaryLevel') || '';
    const filterEducationMajor = searchParams.get('educationMajor') || '';
    const filterOfferStatus = searchParams.get('offerStatus') || '';
    const filterOverdueFollowup = searchParams.get('overdueFollowup') || '';
    const filterMineOnly = searchParams.get('mine') || '';
    const filterStaleStage = searchParams.get('staleStage') || '';
    const urlSearchQuery = searchParams.get('q') || '';
    const page = parseInt(searchParams.get('page') || '1', 10);

    // Local state for input (debouncing)
    const [searchQuery, setSearchQuery] = useState(urlSearchQuery);

    // Sync URL search query to local state when URL changes (e.g. back button)
    useEffect(() => {
        setSearchQuery(urlSearchQuery);
    }, [urlSearchQuery]);

    // Update URL when search query changes (debounced)
    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchQuery !== urlSearchQuery) {
                setSearchParams(prev => {
                    const newParams = new URLSearchParams(prev);
                    if (searchQuery) newParams.set('q', searchQuery);
                    else newParams.delete('q');
                    newParams.set('page', '1'); // Reset page on search
                    return newParams;
                }, { replace: true });
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [searchQuery, setSearchParams, urlSearchQuery]);

    // Helper to update filters
    const updateFilter = (key: string, value: string) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            if (value) newParams.set(key, value);
            else newParams.delete(key);
            newParams.set('page', '1'); // Reset page on filter change
            return newParams;
        }, { replace: true });
    };

    // Helper to update page
    const setPage = (newPage: number | ((prev: number) => number)) => {
        const p = typeof newPage === 'function' ? newPage(page) : newPage;
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('page', String(p));
            return newParams;
        }, { replace: true });
    };
    const [pageSize, setPageSize] = useState(20);
    const [totalCandidates, setTotalCandidates] = useState(0);

    // Batch Selection State
    const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
    const [isBatchEvaluating, setIsBatchEvaluating] = useState(false);
    const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0, successful: 0, failed: 0 });
    const candidateFilterKeys = [
        'q',
        'jobId',
        'status',
        'hasPhone',
        'gender',
        'jobChangeFrequency',
        'salaryLevel',
        'educationMajor',
        'offerStatus',
        'overdueFollowup',
        'mine',
        'staleStage'
    ];
    const getCurrentCandidateFilterSnapshot = (): Record<string, string> => ({
        q: urlSearchQuery,
        jobId: filterJobId,
        status: filterStatus,
        hasPhone: filterHasPhone,
        gender: filterGender,
        jobChangeFrequency: filterJobChangeFrequency,
        salaryLevel: filterSalaryLevel,
        educationMajor: filterEducationMajor,
        offerStatus: filterOfferStatus,
        overdueFollowup: filterOverdueFollowup,
        mine: filterMineOnly,
        staleStage: filterStaleStage
    });
    const areCandidateFiltersEqual = (a: Record<string, string>, b: Record<string, string>) =>
        candidateFilterKeys.every(key => (a[key] || '') === (b[key] || ''));
    const currentFilterSnapshot = getCurrentCandidateFilterSnapshot();
    const activeSavedViewId = savedViews.find(view => areCandidateFiltersEqual(view.filters, currentFilterSnapshot))?.id || '';

    useEffect(() => {
        try {
            const raw = localStorage.getItem(CANDIDATE_SAVED_VIEWS_STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                setSavedViews(parsed.filter(item => item?.id && item?.name && item?.filters));
            }
        } catch (error) {
            console.error('Failed to load candidate saved views:', error);
        }
    }, []);

    useEffect(() => {
        try {
            localStorage.setItem(CANDIDATE_SAVED_VIEWS_STORAGE_KEY, JSON.stringify(savedViews));
        } catch (error) {
            console.error('Failed to persist candidate saved views:', error);
        }
    }, [savedViews]);

    // Calculate unfinished interviews count (interviews without feedback)
    const unfinishedInterviewsCount = myInterviews.filter(interview => !interview.rating && !interview.result).length;

    const recruitmentTabSelectorTabs = useMemo((): TabOption[] => {
        return allowedRecruitmentTabs.map((id) => {
            switch (id) {
                case 'candidates':
                    return { id, label: t('recruitment.tab.candidates'), icon: <Users size={18} /> };
                case 'myInterviews':
                    return {
                        id,
                        label: t('recruitment.tab.myInterviews'),
                        icon: <CalendarCheck size={18} />,
                        count: unfinishedInterviewsCount,
                        countColor: 'bg-red-500',
                    };
                case 'jobs':
                    return { id, label: t('recruitment.tab.jobs'), icon: <Briefcase size={18} /> };
                case 'settings':
                    return { id, label: t('recruitment.tab.settings'), icon: <Settings size={18} /> };
                default:
                    return { id, label: id };
            }
        });
    }, [allowedRecruitmentTabs, t, unfinishedInterviewsCount]);

    useEffect(() => {
        setSelectedCandidateIds([]);
        loadData();
    }, [activeTab, filterJobId, filterStatus, filterHasPhone, filterGender, filterJobChangeFrequency, filterSalaryLevel, filterEducationMajor, filterOfferStatus, filterOverdueFollowup, filterMineOnly, filterStaleStage, page, pageSize, urlSearchQuery]);

    // Removed manual page reset effect as it's handled in setters
    // useEffect(() => {
    //    setPage(1);
    // }, [filterJobId, filterStatus, filterHasPhone]);

    // Handle URL deep linking
    useEffect(() => {
        const path = location.pathname;

        // Handle Job deep linking
        if (path.startsWith('/recruitment/jobs/')) {
            const jobId = path.split('/')[3];
            if (jobId && jobs.length > 0) {
                const job = jobs.find(j => String(j.id) === jobId);
                if (job) {
                    setSelectedJob(job);
                    setIsJobDrawerOpen(true);
                }
            }
        }
        // Handle Candidate deep linking
        else if (path.startsWith('/recruitment/candidates/')) {
            const candidateId = path.split('/')[3];
            if (candidateId && candidates.length > 0) {
                const candidate = candidates.find(c => String(c.id) === candidateId);
                if (candidate) {
                    setSelectedCandidate(candidate);
                    setIsCandidateDrawerOpen(true);
                }
            }
        }
    }, [jobs, candidates, location.pathname]);

    const loadData = async () => {
        setLoading(true);
        try {
            const jobsData = await api.getJobs();
            setJobs(jobsData);

            if (activeTab === 'myInterviews') {
                // Load interviews assigned to the current user
                try {
                    const interviewsData = await api.getMyInterviews();
                    setMyInterviews(Array.isArray(interviewsData) ? interviewsData : []);
                } catch (error) {
                    console.error('Failed to fetch my interviews:', error);
                    setMyInterviews([]);
                }
            } else {
                const params: any = {
                    page,
                    limit: pageSize
                };

                if (filterJobId) params.job_id = filterJobId;
                if (filterStatus) params.status = filterStatus;
                if (filterHasPhone) params.has_phone = filterHasPhone;
                if (filterGender) params.gender = filterGender;
                if (filterJobChangeFrequency) params.job_change_frequency = filterJobChangeFrequency;
                if (filterSalaryLevel) params.salary_level = filterSalaryLevel;
                if (filterEducationMajor) params.education_major = filterEducationMajor;
                if (filterOfferStatus) params.offer_status = filterOfferStatus;
                if (filterOverdueFollowup) params.overdue_followup = filterOverdueFollowup;
                if (filterMineOnly === 'true' && user?.id) params.owner_id = String(user.id);
                if (filterStaleStage === 'true') params.stale_stage_days = '7';
                if (urlSearchQuery) params.search = urlSearchQuery;

                const candData = await api.getCandidates(params);

                if (candData.data && Array.isArray(candData.data)) {
                    setCandidates(candData.data);
                    setTotalCandidates(candData.pagination?.total || 0);
                } else {
                    // Fallback for unexpected structure
                    setCandidates([]);
                    setTotalCandidates(0);
                }
            }

        } catch (error) {
            console.error("Failed to load recruitment data", error);
        } finally {
            setLoading(false);
        }
    };

    const summaryOverdueCount = candidates.filter(c => c.nextActionDueAt && new Date(c.nextActionDueAt).getTime() < Date.now()).length;
    const summaryOfferPendingCount = candidates.filter(c => c.offerStatus === 'Pending').length;
    const summaryHiredCount = candidates.filter(c => c.status === 'Hired').length;
    const summaryStaleStageCount = candidates.filter(c => (c.daysInStage || 0) >= 7).length;

    const applySavedView = (viewId: string) => {
        if (!viewId) return;
        const selectedView = savedViews.find(view => view.id === viewId);
        if (!selectedView) return;
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            candidateFilterKeys.forEach(key => newParams.delete(key));
            Object.entries(selectedView.filters).forEach(([key, value]) => {
                if (value) newParams.set(key, value);
            });
            newParams.set('page', '1');
            return newParams;
        }, { replace: true });
    };

    const saveCurrentView = () => {
        const viewName = window.prompt('Enter a name for this view');
        if (!viewName) return;
        const normalizedName = viewName.trim();
        if (!normalizedName) return;
        setSavedViews(prev => {
            const duplicate = prev.find(view => view.name.toLowerCase() === normalizedName.toLowerCase());
            const nextView: CandidateSavedView = {
                id: duplicate?.id || `${Date.now()}`,
                name: normalizedName,
                filters: getCurrentCandidateFilterSnapshot()
            };
            if (duplicate) {
                return prev.map(view => (view.id === duplicate.id ? nextView : view));
            }
            return [nextView, ...prev].slice(0, 20);
        });
    };

    const deleteActiveSavedView = () => {
        if (!activeSavedViewId) return;
        setSavedViews(prev => prev.filter(view => view.id !== activeSavedViewId));
    };

    const handleEditJob = (job: JobPosting) => {
        setSelectedJob(job);
        setIsJobDrawerOpen(true);
        navigate(`/recruitment/jobs/${job.id}`);
    };

    const handleEditCandidate = (candidate: Candidate) => {
        setSelectedCandidate(candidate);
        setIsCandidateDrawerOpen(true);
        navigate(`/recruitment/candidates/${candidate.id}`);
    };

    const handleAddJob = () => {
        setSelectedJob(undefined);
        setIsJobDrawerOpen(true);
    };

    const handleAddCandidate = () => {
        setSelectedCandidate(undefined);
        setIsCandidateDrawerOpen(true);
    };

    const handleViewResume = (resumeUrl: string, candidateName: string) => {
        setViewingResumeUrl(resumeUrl);
        setViewingCandidateName(candidateName);
        setIsResumeViewerOpen(true);
    };

    const startApplyingForInlineEdit = (candidate: Candidate, e: React.MouseEvent) => {
        e.stopPropagation();
        setEditingApplyingForCandidateId(String(candidate.id));
        setEditingApplyingForJobId(candidate.jobId ? String(candidate.jobId) : '');
    };

    const cancelApplyingForInlineEdit = () => {
        setEditingApplyingForCandidateId(null);
        setEditingApplyingForJobId('');
    };

    const buildCandidateUpdatePayload = (candidate: Candidate, patch: Partial<Candidate>) => {
        const merged: Candidate = { ...candidate, ...patch };
        return {
            job_id: merged.jobId || null,
            name: merged.name,
            email: merged.email,
            phone: merged.phone,
            age: merged.age,
            gender: merged.gender,
            resume_url: merged.resumeUrl,
            status: merged.status,
            rating: merged.rating,
            stability: merged.stability,
            skills: merged.skills,
            notes: merged.notes,
            parsed_data: merged.parsedData || {},
            education_history: merged.educationHistory || [],
            work_experience: merged.workExperience || [],
            project_experience: merged.projectExperience || [],
            certificates: merged.certificates || [],
            next_action: merged.nextAction || null,
            next_action_due_at: merged.nextActionDueAt || null,
            source_channel: merged.sourceChannel || null,
            offer_status: merged.offerStatus || 'None',
            rejection_reason: merged.rejectionReason || null,
            joined_at: merged.joinedAt || null
        };
    };

    const applyCandidateLocalPatch = (candidateId: string, patch: Partial<Candidate>) => {
        setCandidates(prev => prev.map(item => (
            String(item.id) === String(candidateId)
                ? { ...item, ...patch }
                : item
        )));
        setSelectedCandidate(prev => (
            prev && String(prev.id) === String(candidateId)
                ? { ...prev, ...patch }
                : prev
        ));
    };

    const saveApplyingForInlineEdit = async (candidate: Candidate, nextJobId: string) => {
        const currentJobId = candidate.jobId ? String(candidate.jobId) : '';
        if (nextJobId === currentJobId) {
            cancelApplyingForInlineEdit();
            return;
        }

        setUpdatingApplyingForCandidateId(String(candidate.id));
        try {
            const res = await fetch(`/api/recruitment/candidates/${candidate.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildCandidateUpdatePayload(candidate, { jobId: nextJobId || undefined }))
            });

            if (!res.ok) {
                throw new Error('Failed to update applied job');
            }

            const nextJobTitle = jobs.find(job => String(job.id) === nextJobId)?.title;
            applyCandidateLocalPatch(String(candidate.id), {
                jobId: nextJobId || undefined,
                jobTitle: nextJobTitle || undefined
            });
            cancelApplyingForInlineEdit();
        } catch (error) {
            console.error('Error updating candidate job position:', error);
            showDialog('Error', 'Failed to update candidate applied position. Please try again.', 'danger');
        } finally {
            setUpdatingApplyingForCandidateId(null);
        }
    };

    const handleDeleteCandidate = async (candidateId: string, candidateName: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation(); // Prevent row click

        showDialog(
            'Delete Candidate',
            `Are you sure you want to delete candidate "${candidateName}"? This action cannot be undone.`,
            'danger',
            async () => {
                try {
                    await api.deleteCandidate(candidateId);

                    // Refresh the candidates list
                    await loadData();
                    closeDialog();
                    setIsCandidateDrawerOpen(false);
                    navigate('/recruitment');
                } catch (error) {
                    console.error('Error deleting candidate:', error);
                    showDialog('Error', 'Failed to delete candidate. Please try again.', 'danger');
                }
            },
            'Delete'
        );
    };

    const handleEvaluateCandidate = async (candidateId: string, candidateName: string, e: React.MouseEvent) => {
        e.stopPropagation(); // Prevent row click

        setIsEvaluating(true);
        setEvaluationResult(null);
        setShowEvaluationModal(true);

        try {
            const result = await api.evaluateCandidate(candidateId);
            setEvaluationResult(result);

            // Update local state to reflect the new evaluation immediately
            setCandidates(prev => prev.map(c => {
                if (c.id === candidateId) {
                    return {
                        ...c,
                        evaluation: {
                            id: result.evaluationId,
                            overallScore: result.evaluation.overallScore,
                            recommendation: result.evaluation.recommendation,
                            summary: result.evaluation.summary,
                            strengths: result.evaluation.strengths,
                            weaknesses: result.evaluation.weaknesses,
                            skillsMatch: result.evaluation.skillsMatch,
                            experienceMatch: result.evaluation.experienceMatch,
                            educationMatch: result.evaluation.educationMatch
                        }
                    };
                }
                return c;
            }));
        } catch (error: any) {
            console.error('Error evaluating candidate:', error);
            showDialog(
                'Evaluation Error',
                extractCandidateEvaluationErrorMessage(error),
                'danger'
            );
            setShowEvaluationModal(false);
        } finally {
            setIsEvaluating(false);
        }
    };

    const toggleSelectAll = () => {
        if (selectedCandidateIds.length === candidates.length && candidates.length > 0) {
            setSelectedCandidateIds([]);
        } else {
            setSelectedCandidateIds(candidates.map(c => String(c.id)));
        }
    };

    const toggleSelectCandidate = (id: string, e: React.SyntheticEvent) => {
        e.stopPropagation();
        setSelectedCandidateIds(prev =>
            prev.includes(id) ? prev.filter(candId => candId !== id) : [...prev, id]
        );
    };

    const handleBatchEvaluate = () => {
        if (selectedCandidateIds.length === 0) return;

        showDialog(
            'Batch Evaluation',
            `Are you sure you want to evaluate ${selectedCandidateIds.length} candidates using AI? This process may take some time.`,
            'info',
            async () => {
                setIsBatchEvaluating(true);
                const total = selectedCandidateIds.length;
                let success = 0;
                let failed = 0;
                setBatchProgress({ current: 0, total, successful: 0, failed: 0 });

                for (let i = 0; i < total; i++) {
                    const id = selectedCandidateIds[i];
                    // Update progress
                    setBatchProgress(prev => ({ ...prev, current: i + 1, total }));

                    try {
                        const result = await api.evaluateCandidate(id);

                        // Update candidate in list
                        setCandidates(prev => prev.map(c => String(c.id) === id ? {
                            ...c,
                            evaluation: {
                                id: result.evaluationId,
                                overallScore: result.evaluation.overallScore,
                                recommendation: result.evaluation.recommendation,
                                summary: result.evaluation.summary,
                                strengths: result.evaluation.strengths,
                                weaknesses: result.evaluation.weaknesses,
                                skillsMatch: result.evaluation.skillsMatch,
                                experienceMatch: result.evaluation.experienceMatch,
                                educationMatch: result.evaluation.educationMatch
                            }
                        } : c));
                        success++;
                        setBatchProgress(prev => ({ ...prev, successful: prev.successful + 1 }));

                    } catch (error) {
                        console.error('Batch eval error', error);
                        failed++;
                        setBatchProgress(prev => ({ ...prev, failed: prev.failed + 1 }));
                    }
                }

                setIsBatchEvaluating(false);
                setSelectedCandidateIds([]);
                showDialog('Batch Evaluation Complete', `Processed ${total} candidates.\nSuccessful: ${success}\nFailed: ${failed}`, 'info');
            },
            'Start Evaluation'
        );
    };

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Header & Tabs */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                        <Briefcase className="text-blue-600" size={28} />
                        {t('recruitment.title')}
                    </h1>
                    <p className="text-gray-500 text-sm mt-1">{t('recruitment.description')}</p>
                </div>

                {allowedRecruitmentTabs.length > 1 ? (
                    <TabSelector
                        tabs={recruitmentTabSelectorTabs}
                        activeTab={activeTab}
                        onTabChange={(id) => navigate(RECRUITMENT_TAB_PATH[id as RecruitmentTabId])}
                    />
                ) : null}
            </div>

            <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col relative">

                {/* Toolbar / Actions Area */}
                {activeTab !== 'settings' && (
                    <div className="border-b border-gray-100">
                        <div className="p-5 bg-gradient-to-r from-indigo-50 to-blue-50">
                            <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                                <div>
                                    <h2 className="text-xl font-bold text-gray-800">
                                        {activeTab === 'candidates'
                                            ? t('recruitment.tab.candidates')
                                            : activeTab === 'myInterviews'
                                                ? t('recruitment.tab.myInterviews')
                                                : t('recruitment.tab.jobs')}
                                    </h2>
                                    <p className="text-sm text-gray-600 mt-1">{t('recruitment.description')}</p>
                                </div>
                                <div className="flex items-center gap-3 w-full md:w-auto">
                                    <div className="relative w-full md:w-80">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input
                                            type="text"
                                            placeholder={t('recruitment.common.search')}
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="w-full pl-10 pr-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>
                                    <div className="flex gap-2">
                                        {activeTab === 'candidates' && selectedCandidateIds.length > 0 && (
                                            <button
                                                onClick={handleBatchEvaluate}
                                                className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors flex items-center gap-2 font-medium whitespace-nowrap"
                                            >
                                                <Sparkles size={16} />
                                                {t('recruitment.action.evaluateSelected')} ({selectedCandidateIds.length})
                                            </button>
                                        )}
                                        {(activeTab === 'jobs' || activeTab === 'candidates') && (
                                            <button
                                                onClick={activeTab === 'jobs' ? handleAddJob : handleAddCandidate}
                                                className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center gap-2 font-medium whitespace-nowrap"
                                            >
                                                <Plus size={16} />
                                                {activeTab === 'jobs' ? t('recruitment.jobs.postNew') : t('recruitment.candidates.add')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                        {activeTab === 'candidates' && (
                            <div className="px-5 py-3 border-t border-gray-100 bg-white">
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-3">
                                    <div className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50">
                                        <div className="text-xs text-gray-500">{t('recruitment.candidates.visible')}</div>
                                        <div className="text-lg font-semibold text-gray-800">{candidates.length}</div>
                                    </div>
                                    <div className="px-3 py-2 rounded-lg border border-red-200 bg-red-50">
                                        <div className="text-xs text-red-600">{t('recruitment.candidates.overdueFollowup')}</div>
                                        <div className="text-lg font-semibold text-red-700">{summaryOverdueCount}</div>
                                    </div>
                                    <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50">
                                        <div className="text-xs text-amber-700">{t('recruitment.candidates.offerPending')}</div>
                                        <div className="text-lg font-semibold text-amber-800">{summaryOfferPendingCount}</div>
                                    </div>
                                    <div className="px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50">
                                        <div className="text-xs text-emerald-700">{t('recruitment.candidates.hired')}</div>
                                        <div className="text-lg font-semibold text-emerald-800">{summaryHiredCount}</div>
                                    </div>
                                    <div className="px-3 py-2 rounded-lg border border-violet-200 bg-violet-50">
                                        <div className="text-xs text-violet-700">{t('recruitment.candidates.staleStage')}</div>
                                        <div className="text-lg font-semibold text-violet-800">{summaryStaleStageCount}</div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 mb-3">
                                    <select
                                        value={activeSavedViewId}
                                        onChange={(e) => applySavedView(e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm min-w-[220px]"
                                    >
                                        <option value="">{t('recruitment.filter.savedViews')}</option>
                                        {savedViews.map(view => (
                                            <option key={view.id} value={view.id}>{view.name}</option>
                                        ))}
                                    </select>
                                    <button
                                        onClick={saveCurrentView}
                                        className="px-3 py-2 text-xs font-medium rounded-lg border border-gray-200 text-gray-700 bg-white hover:bg-gray-50"
                                    >
                                        {t('recruitment.filter.saveCurrentView')}
                                    </button>
                                    <button
                                        onClick={deleteActiveSavedView}
                                        disabled={!activeSavedViewId}
                                        className="px-3 py-2 text-xs font-medium rounded-lg border border-gray-200 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {t('recruitment.filter.deleteView')}
                                    </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 mb-3">
                                    <button
                                        onClick={() => updateFilter('mine', filterMineOnly === 'true' ? '' : 'true')}
                                        className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${filterMineOnly === 'true'
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'bg-white text-gray-600 border-gray-200 hover:border-indigo-300'
                                            }`}
                                    >
                                        {t('recruitment.filter.mine')}
                                    </button>
                                    <button
                                        onClick={() => updateFilter('overdueFollowup', filterOverdueFollowup === 'true' ? '' : 'true')}
                                        className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${filterOverdueFollowup === 'true'
                                            ? 'bg-red-600 text-white border-red-600'
                                            : 'bg-white text-gray-600 border-gray-200 hover:border-red-300'
                                            }`}
                                    >
                                        {t('recruitment.filter.overdue')}
                                    </button>
                                    <button
                                        onClick={() => updateFilter('offerStatus', filterOfferStatus === 'Pending' ? '' : 'Pending')}
                                        className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${filterOfferStatus === 'Pending'
                                            ? 'bg-amber-600 text-white border-amber-600'
                                            : 'bg-white text-gray-600 border-gray-200 hover:border-amber-300'
                                            }`}
                                    >
                                        {t('recruitment.candidates.offerPending')}
                                    </button>
                                    <button
                                        onClick={() => updateFilter('staleStage', filterStaleStage === 'true' ? '' : 'true')}
                                        className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${filterStaleStage === 'true'
                                            ? 'bg-violet-600 text-white border-violet-600'
                                            : 'bg-white text-gray-600 border-gray-200 hover:border-violet-300'
                                            }`}
                                    >
                                        {t('recruitment.filter.stale7d')}
                                    </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <select
                                        value={filterJobId}
                                        onChange={(e) => updateFilter('jobId', e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-52"
                                    >
                                        <option value="">{t('recruitment.filter.allJobs')}</option>
                                        {jobs.map(job => (
                                            <option key={job.id} value={job.id}>{job.title}</option>
                                        ))}
                                    </select>
                                    <select
                                        value={filterStatus}
                                        onChange={(e) => updateFilter('status', e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-44"
                                    >
                                        <option value="">{t('recruitment.filter.allStatuses')}</option>
                                        {['New', 'Screening', 'Interview', 'Offer', 'Hired', 'Rejected'].map(status => (
                                            <option key={status} value={status}>{t(`recruitment.candidate.status.${status.toLowerCase()}`)}</option>
                                        ))}
                                    </select>
                                    <select
                                        value={filterHasPhone}
                                        onChange={(e) => updateFilter('hasPhone', e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-44"
                                    >
                                        <option value="">{t('recruitment.filter.allCandidates')}</option>
                                        <option value="true">{t('recruitment.filter.hasPhone')}</option>
                                        <option value="false">{t('recruitment.filter.noPhone')}</option>
                                    </select>
                                    <select
                                        value={filterGender}
                                        onChange={(e) => updateFilter('gender', e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-44"
                                    >
                                        <option value="">{t('recruitment.filter.allGenders')}</option>
                                        <option value="Male">{t('recruitment.basicInfo.genderOptions.male')}</option>
                                        <option value="Female">{t('recruitment.basicInfo.genderOptions.female')}</option>
                                        <option value="Other">{t('recruitment.basicInfo.genderOptions.other')}</option>
                                        <option value="Prefer not to say">{t('recruitment.basicInfo.genderOptions.preferNotToSay')}</option>
                                    </select>
                                    <select
                                        value={filterJobChangeFrequency}
                                        onChange={(e) => updateFilter('jobChangeFrequency', e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-52"
                                    >
                                        <option value="">{t('recruitment.filter.allJobChangeFrequency')}</option>
                                        <option value="High">High</option>
                                        <option value="Medium">Medium</option>
                                        <option value="Low">Low</option>
                                    </select>
                                    <input
                                        type="text"
                                        value={filterSalaryLevel}
                                        onChange={(e) => updateFilter('salaryLevel', e.target.value)}
                                        placeholder={t('recruitment.filter.salaryLevel')}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-48"
                                    />
                                    <input
                                        type="text"
                                        value={filterEducationMajor}
                                        onChange={(e) => updateFilter('educationMajor', e.target.value)}
                                        placeholder={t('recruitment.filter.educationMajor')}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-48"
                                    />
                                    <select
                                        value={filterOfferStatus}
                                        onChange={(e) => updateFilter('offerStatus', e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-40"
                                    >
                                        <option value="">{t('recruitment.candidates.allOffers')}</option>
                                        <option value="Pending">{t('recruitment.candidates.offerPending')}</option>
                                        <option value="Accepted">{t('recruitment.candidates.offerAccepted')}</option>
                                        <option value="Declined">{t('recruitment.candidates.offerDeclined')}</option>
                                        <option value="None">{t('recruitment.candidates.noOffer')}</option>
                                    </select>
                                    <select
                                        value={filterOverdueFollowup}
                                        onChange={(e) => updateFilter('overdueFollowup', e.target.value)}
                                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm w-44"
                                    >
                                        <option value="">{t('recruitment.candidates.allFollowups')}</option>
                                        <option value="true">{t('recruitment.candidates.overdueFollowup')}</option>
                                        <option value="false">{t('recruitment.candidates.notOverdue')}</option>
                                    </select>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Table Content */}
                <div className="flex-1 overflow-y-auto">
                    {loading && activeTab !== 'settings' ? (
                        <div className="p-8 text-center text-gray-500">{t('recruitment.common.loading')}</div>
                    ) : (
                        <>
                            {activeTab === 'settings' && <RecruitmentSettings jobs={jobs} />}
                            {activeTab === 'jobs' && (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                                <th className="px-6 py-4">{t('recruitment.jobs.table.title')}</th>
                                                <th className="px-6 py-4">{t('recruitment.jobs.table.department')}</th>
                                                <th className="px-6 py-4">{t('recruitment.jobs.table.location')}</th>
                                                <th className="px-6 py-4">{t('recruitment.jobs.table.type')}</th>
                                                <th className="px-6 py-4">{t('recruitment.jobs.table.status')}</th>
                                                <th className="px-6 py-4">{t('recruitment.jobs.table.postedDate')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {jobs.length === 0 ? (
                                                <tr><td colSpan={6} className="px-6 py-8 text-center text-gray-400">{t('recruitment.jobs.noJobs')}</td></tr>
                                            ) : (
                                                jobs.map(job => (
                                                    <tr key={job.id} onClick={() => handleEditJob(job)} className="hover:bg-blue-50/30 cursor-pointer transition-colors group">
                                                        <td className="px-6 py-4 font-medium text-gray-800">{job.title}</td>
                                                        <td className="px-6 py-4 text-gray-600">{job.department || '-'}</td>
                                                        <td className="px-6 py-4 text-gray-600">
                                                            <span className="flex items-center gap-1"><MapPin size={14} /> {job.location || 'Remote'}</span>
                                                        </td>
                                                        <td className="px-6 py-4 text-gray-600">{
                                                            job.type === 'Full-time' ? t('recruitment.options.fullTime') :
                                                                job.type === 'Part-time' ? t('recruitment.options.partTime') :
                                                                    job.type === 'Contract' ? t('recruitment.options.contract') :
                                                                        job.type === 'Internship' ? t('recruitment.options.internship') : job.type
                                                        }</td>
                                                        <td className="px-6 py-4">
                                                            <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${job.status === 'Open' ? 'bg-green-100 text-green-700' :
                                                                job.status === 'Closed' ? 'bg-gray-100 text-gray-700' :
                                                                    'bg-amber-100 text-amber-700'
                                                                }`}>{
                                                                    job.status === 'Open' ? t('recruitment.options.status.open') :
                                                                        job.status === 'Closed' ? t('recruitment.options.status.closed') :
                                                                            job.status === 'Draft' ? t('recruitment.options.status.draft') :
                                                                                job.status === 'On Hold' ? t('recruitment.options.status.onHold') : job.status
                                                                }</span>
                                                        </td>
                                                        <td className="px-6 py-4 text-gray-500 text-sm">
                                                            {job.postedDate ? new Date(job.postedDate).toLocaleDateString() : '-'}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {activeTab === 'candidates' && (
                                <div>
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                                <th className="px-6 py-4 w-12">
                                                    <input
                                                        type="checkbox"
                                                        className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500 cursor-pointer accent-purple-600"
                                                        checked={candidates.length > 0 && selectedCandidateIds.length === candidates.length}
                                                        onChange={toggleSelectAll}
                                                    />
                                                </th>
                                                <th className="px-6 py-4">{t('recruitment.candidates.table.candidate')}</th>
                                                <th className="px-6 py-4">{t('recruitment.candidates.table.profile')}</th>
                                                <th className="px-6 py-4">{t('recruitment.candidates.table.applyingFor')}</th>
                                                <th className="px-6 py-4">{t('recruitment.candidates.table.status')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {candidates.length === 0 ? (
                                                <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-400">{t('recruitment.candidates.noCandidates')}</td></tr>
                                            ) : (
                                                candidates.map(candidate => (
                                                    <tr key={candidate.id} onClick={() => handleEditCandidate(candidate)} className="hover:bg-blue-50/30 cursor-pointer transition-colors group relative">
                                                        <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex items-center justify-center">
                                                                <input
                                                                    type="checkbox"
                                                                    className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500 cursor-pointer accent-purple-600"
                                                                    checked={selectedCandidateIds.includes(String(candidate.id))}
                                                                    onChange={(e) => toggleSelectCandidate(String(candidate.id), e)}
                                                                />
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-xs">
                                                                    {candidate.name.charAt(0)}
                                                                </div>
                                                                <div className="flex-1 min-w-0">
                                                                    <div className="flex items-center gap-2">
                                                                        <div className="font-medium text-gray-800">{candidate.name}</div>
                                                                        {candidate.resumeUrl && (
                                                                            <button
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    handleViewResume(candidate.resumeUrl!, candidate.name);
                                                                                }}
                                                                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 hover:bg-blue-100 text-blue-600 hover:text-blue-700 rounded transition-colors text-xs font-medium border border-blue-200"
                                                                                title={t('recruitment.resume.preview')}
                                                                            >
                                                                                <FileText size={12} />
                                                                                {t('recruitment.resume.label')}
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                    {candidate.notes && (
                                                                        <div className="text-xs text-gray-500 truncate max-w-md">{candidate.notes}</div>
                                                                    )}
                                                                    {/* Skills Tags */}
                                                                    {candidate.skills && candidate.skills.trim() && (
                                                                        <div className="flex flex-wrap gap-1 mt-1.5">
                                                                            {candidate.skills.split(',').map((skill, idx) => skill.trim()).filter(Boolean).slice(0, 5).map((skill, idx) => (
                                                                                <span
                                                                                    key={idx}
                                                                                    className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${idx % 4 === 0 ? 'bg-blue-100 text-blue-700' :
                                                                                        idx % 4 === 1 ? 'bg-green-100 text-green-700' :
                                                                                            idx % 4 === 2 ? 'bg-purple-100 text-purple-700' :
                                                                                                'bg-orange-100 text-orange-700'
                                                                                        }`}
                                                                                >
                                                                                    {skill}
                                                                                </span>
                                                                            ))}
                                                                            {candidate.skills.split(',').map(s => s.trim()).filter(Boolean).length > 5 && (
                                                                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600">
                                                                                    +{candidate.skills.split(',').map(s => s.trim()).filter(Boolean).length - 5} {t('common.more')}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <div className="text-sm space-y-1">
                                                                {candidate.age && (
                                                                    <div className="text-gray-700">
                                                                        <span className="font-medium">{candidate.age}</span>
                                                                        <span className="text-gray-500"> {t('recruitment.unit.yearsShort')}</span>
                                                                    </div>
                                                                )}
                                                                {candidate.gender && (
                                                                    <div className="text-gray-600 text-xs">{candidate.gender}</div>
                                                                )}
                                                                {candidate.educationHistory && candidate.educationHistory.length > 0 && candidate.educationHistory[0].institution && (
                                                                    <div className="text-gray-600 text-xs truncate max-w-[200px]" title={`${candidate.educationHistory[0].institution}${candidate.educationHistory[0].degree ? ' (' + candidate.educationHistory[0].degree + ')' : ''}`}>
                                                                        🎓 {candidate.educationHistory[0].institution}{candidate.educationHistory[0].degree && ` (${candidate.educationHistory[0].degree})`}
                                                                    </div>
                                                                )}
                                                                {!candidate.age && !candidate.gender && (!candidate.educationHistory || candidate.educationHistory.length === 0) && (
                                                                    <div className="text-gray-400 text-xs">-</div>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4 text-gray-600" onClick={(e) => e.stopPropagation()}>
                                                            {candidate.evaluation ? (
                                                                <div className="flex flex-col gap-1.5">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className={`inline-flex items-center justify-center min-w-[28px] px-1.5 py-0.5 rounded text-xs font-bold ring-1 ring-inset ${candidate.evaluation.overallScore >= 80 ? 'bg-green-50 text-green-700 ring-green-600/20' :
                                                                            candidate.evaluation.overallScore >= 60 ? 'bg-blue-50 text-blue-700 ring-blue-700/10' :
                                                                                'bg-amber-50 text-amber-700 ring-amber-600/20'
                                                                            }`}>
                                                                            {candidate.evaluation.overallScore}
                                                                        </span>
                                                                        <button
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                setEvaluationResult({
                                                                                    candidateName: candidate.name,
                                                                                    jobTitle: candidate.jobTitle,
                                                                                    evaluation: candidate.evaluation
                                                                                });
                                                                                setShowEvaluationModal(true);
                                                                            }}
                                                                            className="flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-gray-500 bg-gray-50 hover:bg-gray-100 hover:text-gray-700 rounded transition-colors border border-gray-200"
                                                                            title={t('recruitment.evaluation.viewFullReport')}
                                                                        >
                                                                            <FileText size={12} />
                                                                            {t('recruitment.evaluation.report')}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                null
                                                            )}
                                                            <div className="mt-2">
                                                                {editingApplyingForCandidateId === String(candidate.id) ? (
                                                                    <select
                                                                        value={editingApplyingForJobId}
                                                                        onChange={(e) => {
                                                                            const nextValue = e.target.value;
                                                                            setEditingApplyingForJobId(nextValue);
                                                                            saveApplyingForInlineEdit(candidate, nextValue);
                                                                        }}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                        onBlur={() => {
                                                                            if (updatingApplyingForCandidateId !== String(candidate.id)) {
                                                                                cancelApplyingForInlineEdit();
                                                                            }
                                                                        }}
                                                                        disabled={updatingApplyingForCandidateId === String(candidate.id)}
                                                                        className="w-full max-w-[260px] px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                                                                        autoFocus
                                                                    >
                                                                        <option value="">{t('recruitment.candidateDrawer.option.general')}</option>
                                                                        {jobs.map(job => (
                                                                            <option key={job.id} value={job.id}>{job.title}</option>
                                                                        ))}
                                                                    </select>
                                                                ) : (
                                                                    <button
                                                                        onClick={(e) => startApplyingForInlineEdit(candidate, e)}
                                                                        className="inline-flex items-center max-w-[260px] text-xs text-indigo-600 hover:text-indigo-700 hover:underline"
                                                                        title={t('common.edit')}
                                                                    >
                                                                        {candidate.jobTitle || t('recruitment.candidateDrawer.option.general')}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <div className="flex flex-col gap-1.5">
                                                                <span className={`inline-flex w-fit px-2 py-1 rounded-full text-xs font-medium ${candidate.status === 'New' ? 'bg-blue-100 text-blue-700' :
                                                                    candidate.status === 'Hired' ? 'bg-green-100 text-green-700' :
                                                                        candidate.status === 'Rejected' ? 'bg-red-100 text-red-700' :
                                                                            'bg-purple-100 text-purple-700'
                                                                    }`}>{
                                                                        candidate.status === 'New' ? t('recruitment.candidate.status.new') :
                                                                            candidate.status === 'Screening' ? t('recruitment.candidate.status.screening') :
                                                                                candidate.status === 'Interview' ? t('recruitment.candidate.status.interview') :
                                                                                    candidate.status === 'Offer' ? t('recruitment.candidate.status.offer') :
                                                                                        candidate.status === 'Hired' ? t('recruitment.candidate.status.hired') :
                                                                                            candidate.status === 'Rejected' ? t('recruitment.candidate.status.rejected') : candidate.status
                                                                    }</span>
                                                                {candidate.nextActionDueAt && new Date(candidate.nextActionDueAt).getTime() < Date.now() && (
                                                                    <span className="inline-flex w-fit px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-100 text-red-700">
                                                                        {t('recruitment.candidates.overdueFollowup')}
                                                                    </span>
                                                                )}
                                                                {typeof candidate.daysInStage === 'number' && (
                                                                    <span className={`inline-flex w-fit px-2 py-0.5 rounded-full text-[11px] font-medium ${candidate.daysInStage >= 7 ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-600'}`}>
                                                                        {candidate.daysInStage}{t('recruitment.candidates.daysInStage')}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Floating Action Buttons - Show on Hover */}
                                                        <td className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto">
                                                            <div className="flex items-center gap-2">
                                                                {/* Interview Button */}
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setInterviewCandidate({ id: Number(candidate.id), name: candidate.name });
                                                                        setIsInterviewDrawerOpen(true);
                                                                    }}
                                                                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors shadow-sm"
                                                                    title={t('recruitment.interview.manage')}
                                                                >
                                                                    <CalendarCheck size={14} />
                                                                    {t('recruitment.interview.label')}
                                                                </button>
                                                                {/* Evaluate Button */}
                                                                <button
                                                                    onClick={(e) => handleEvaluateCandidate(candidate.id, candidate.name, e)}
                                                                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-purple-600 bg-purple-50 border border-purple-100 rounded hover:bg-purple-100 transition-colors shadow-sm"
                                                                    title={t('recruitment.evaluation.evaluateHint')}
                                                                >
                                                                    <Sparkles size={14} />
                                                                    {t('recruitment.evaluation.evaluate')}
                                                                </button>
                                                                {/* Delete Button */}
                                                                {/* Delete Button Removed */}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>

                                    <CardListFooterPager
                                        className="p-4 border-t border-gray-100 flex items-center justify-between bg-gray-50"
                                        totalItems={totalCandidates}
                                        currentPage={page}
                                        pageSize={pageSize}
                                        onPageChange={(p) => setPage(p)}
                                        onPageSizeChange={(size) => {
                                            setPageSize(size);
                                            setPage(1);
                                        }}
                                        labels={{
                                            showing: t('common.showing'),
                                            to: t('common.to'),
                                            of: t('common.of'),
                                            results: t('recruitment.candidates.label'),
                                            page: t('common.page'),
                                            go: t('common.go'),
                                        }}
                                    />
                                </div>
                            )}

                            {/* My Interview Tab */}
                            {activeTab === 'myInterviews' && (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                                <th className="px-6 py-4">{t('recruitment.interview.table.candidate')}</th>
                                                <th className="px-6 py-4">{t('recruitment.interview.date')}</th>
                                                <th className="px-6 py-4">{t('recruitment.interview.time')}</th>
                                                <th className="px-6 py-4">{t('recruitment.interview.type')}</th>
                                                <th className="px-6 py-4">{t('recruitment.interview.status')}</th>
                                                <th className="px-6 py-4">{t('recruitment.interview.duration')}</th>
                                                <th className="px-6 py-4">{t('recruitment.interview.rating')}</th>
                                                <th className="px-6 py-4">{t('recruitment.interview.table.actions')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {myInterviews.length === 0 ? (
                                                <tr>
                                                    <td colSpan={8} className="px-6 py-12 text-center text-gray-400">
                                                        <CalendarCheck size={48} className="mx-auto mb-3 opacity-30" />
                                                        <p className="text-sm">{t('recruitment.interview.noInterviews')}</p>
                                                    </td>
                                                </tr>
                                            ) : (
                                                myInterviews.map((interview) => (
                                                    <tr
                                                        key={interview.id}
                                                        className="border-b border-gray-50 hover:bg-blue-50/30 transition-colors cursor-pointer group relative"
                                                        onClick={() => {
                                                            setInterviewCandidate({ id: interview.candidateId, name: interview.candidateName });
                                                            setIsInterviewDrawerOpen(true);
                                                        }}
                                                    >
                                                        <td className="px-6 py-4">
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-400 to-purple-600 flex items-center justify-center text-white font-semibold text-sm">
                                                                    {interview.candidateName?.charAt(0) || '?'}
                                                                </div>
                                                                <div>
                                                                    <div className="font-medium text-gray-900">{interview.candidateName}</div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4 text-gray-700">
                                                            {interview.interviewDate || t('recruitment.common.notSet')}
                                                        </td>
                                                        <td className="px-6 py-4 text-gray-700">
                                                            {interview.interviewTime || t('recruitment.common.notSet')}
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${interview.type === 'Phone' ? 'bg-blue-100 text-blue-700' :
                                                                interview.type === 'Video' ? 'bg-purple-100 text-purple-700' :
                                                                    'bg-green-100 text-green-700'
                                                                }`}>
                                                                {formatInterviewType(interview.type)}
                                                            </span>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${interview.status === 'Scheduled' ? 'bg-yellow-100 text-yellow-700' :
                                                                interview.status === 'Completed' ? 'bg-green-100 text-green-700' :
                                                                    'bg-red-100 text-red-700'
                                                                }`}>
                                                                {interview.status}
                                                            </span>
                                                        </td>
                                                        <td className="px-6 py-4 text-gray-700">
                                                            {interview.durationMinutes ? `${interview.durationMinutes} ${t('recruitment.unit.min')}` : '-'}
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            {interview.rating ? (
                                                                <div className="flex items-center gap-1">
                                                                    <span className="text-yellow-500">★</span>
                                                                    <span className="font-medium text-gray-900">{interview.rating}/5</span>
                                                                </div>
                                                            ) : (
                                                                <span className="text-gray-400">-</span>
                                                            )}
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            {interview.rating || interview.result ? (
                                                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-500 bg-gray-100 border border-gray-200 rounded cursor-not-allowed">
                                                                    <FileText size={14} />
                                                                    {t('recruitment.interview.submitted')}
                                                                </span>
                                                            ) : (
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setSelectedInterview(interview);
                                                                        setIsInterviewResultModalOpen(true);
                                                                    }}
                                                                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors"
                                                                >
                                                                    <FileText size={14} />
                                                                    {t('recruitment.interview.update')}
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Drawers */}
            <JobDrawer
                isOpen={isJobDrawerOpen}
                onClose={() => {
                    setIsJobDrawerOpen(false);
                    navigate('/recruitment');
                }}
                job={selectedJob}
                onSave={loadData}
            />

            <CandidateDrawer
                isOpen={isCandidateDrawerOpen}
                onClose={() => {
                    setIsCandidateDrawerOpen(false);
                    navigate('/recruitment');
                }}
                candidate={selectedCandidate}
                jobs={jobs}
                onSave={loadData}
                onDelete={handleDeleteCandidate}
            />

            <ResumeViewer
                isOpen={isResumeViewerOpen}
                onClose={() => setIsResumeViewerOpen(false)}
                resumeUrl={viewingResumeUrl}
                candidateName={viewingCandidateName}
            />

            {/* Confirmation Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />

            {/* Batch Progress Overlay */}
            {isBatchEvaluating && createPortal(
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
                    <div className="bg-white rounded-xl shadow-2xl p-8 max-w-sm w-full animate-bounce-in">
                        <div className="flex flex-col items-center text-center">
                            <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mb-4 relative">
                                <Sparkles className="text-purple-600 w-8 h-8" />
                                <div className="absolute inset-0 border-4 border-purple-200 border-t-purple-600 rounded-full animate-spin"></div>
                            </div>
                            <h3 className="text-xl font-bold text-gray-800 mb-2">{t('recruitment.batch.title')}</h3>
                            <p className="text-gray-500 mb-6">{t('recruitment.batch.processing')} {batchProgress.current} / {batchProgress.total}...</p>

                            <div className="w-full bg-gray-100 rounded-full h-2 mb-2 overflow-hidden">
                                <div
                                    className="bg-purple-600 h-2 rounded-full transition-all duration-300 ease-out"
                                    style={{ width: `${(batchProgress.current / batchProgress.total) * 100}%` }}
                                ></div>
                            </div>
                            <div className="flex justify-between w-full text-xs text-gray-400 px-1">
                                <span>{t('recruitment.batch.success')}: {batchProgress.successful}</span>
                                <span>{t('recruitment.batch.failed')}: {batchProgress.failed}</span>
                            </div>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Evaluation Results Modal */}
            {showEvaluationModal && createPortal(
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
                    <div className="absolute inset-0 bg-black/30 backdrop-blur-sm transition-opacity" onClick={() => setShowEvaluationModal(false)} />
                    <div className="relative w-full max-w-3xl bg-white rounded-xl shadow-2xl animate-scale-in max-h-[90vh] overflow-y-auto">
                        <div className="p-6">
                            <div className="flex items-center justify-between mb-6">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center">
                                        <Sparkles className="text-purple-600" size={20} />
                                    </div>
                                    <div>
                                        <h2 className="text-xl font-bold text-gray-800">{t('recruitment.ai.evaluation')}</h2>
                                        {evaluationResult && (
                                            <p className="text-sm text-gray-500">{evaluationResult.candidateName} → {evaluationResult.jobTitle}</p>
                                        )}
                                    </div>
                                </div>
                                <button
                                    onClick={() => setShowEvaluationModal(false)}
                                    className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                                >
                                    <span className="text-gray-400 text-2xl">×</span>
                                </button>
                            </div>

                            {isEvaluating ? (
                                <div className="py-12 text-center">
                                    <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-purple-600 mb-4"></div>
                                    <p className="text-gray-600">{t('recruitment.evaluation.analyzing')}</p>
                                    <p className="text-sm text-gray-400 mt-2">{t('recruitment.evaluation.takeMoments')}</p>
                                </div>
                            ) : evaluationResult?.evaluation ? (
                                <div className="space-y-6">
                                    {/* Overall Score */}
                                    <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg p-6 border border-purple-100">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <div className="text-sm font-medium text-gray-600 mb-1">{t('recruitment.evaluation.overallScore')}</div>
                                                <div className="text-4xl font-bold text-purple-600">{evaluationResult.evaluation.overallScore}/100</div>
                                            </div>
                                            <div className={`px-4 py-2 rounded-full text-sm font-bold ${evaluationResult.evaluation.recommendation === 'Highly Recommended' ? 'bg-green-100 text-green-700' :
                                                evaluationResult.evaluation.recommendation === 'Recommended' ? 'bg-blue-100 text-blue-700' :
                                                    evaluationResult.evaluation.recommendation === 'Consider' ? 'bg-amber-100 text-amber-700' :
                                                        'bg-red-100 text-red-700'
                                                }`}>
                                                {evaluationResult.evaluation.recommendation}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Detailed Scores */}
                                    <div className="grid grid-cols-3 gap-4">
                                        <div className="bg-white border border-gray-200 rounded-lg p-4">
                                            <div className="text-xs font-medium text-gray-500 mb-2">{t('recruitment.evaluation.skillsMatch')}</div>
                                            <div className="text-2xl font-bold text-blue-600">{evaluationResult.evaluation.skillsMatch}%</div>
                                        </div>
                                        <div className="bg-white border border-gray-200 rounded-lg p-4">
                                            <div className="text-xs font-medium text-gray-500 mb-2">{t('recruitment.evaluation.experienceMatch')}</div>
                                            <div className="text-2xl font-bold text-green-600">{evaluationResult.evaluation.experienceMatch}%</div>
                                        </div>
                                        <div className="bg-white border border-gray-200 rounded-lg p-4">
                                            <div className="text-xs font-medium text-gray-500 mb-2">{t('recruitment.evaluation.educationMatch')}</div>
                                            <div className="text-2xl font-bold text-purple-600">{evaluationResult.evaluation.educationMatch}%</div>
                                        </div>
                                    </div>

                                    {/* Summary */}
                                    {evaluationResult.evaluation.summary && (
                                        <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                                            <div className="text-sm font-semibold text-gray-700 mb-2">{t('recruitment.evaluation.summary')}</div>
                                            <p className="text-gray-600 text-sm leading-relaxed">{evaluationResult.evaluation.summary}</p>
                                        </div>
                                    )}

                                    {/* Strengths */}
                                    {evaluationResult.evaluation.strengths && evaluationResult.evaluation.strengths.length > 0 && (
                                        <div>
                                            <div className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                                                <span className="text-green-600">✓</span> {t('recruitment.evaluation.strengths')}
                                            </div>
                                            <ul className="space-y-2">
                                                {evaluationResult.evaluation.strengths.map((strength: string, idx: number) => (
                                                    <li key={idx} className="flex items-start gap-2 text-sm text-gray-600">
                                                        <span className="text-green-500 mt-0.5">•</span>
                                                        <span>{strength}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {/* Weaknesses */}
                                    {evaluationResult.evaluation.weaknesses && evaluationResult.evaluation.weaknesses.length > 0 && (
                                        <div>
                                            <div className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                                                <span className="text-amber-600">⚠</span> {t('recruitment.evaluation.considerations')}
                                            </div>
                                            <ul className="space-y-2">
                                                {evaluationResult.evaluation.weaknesses.map((weakness: string, idx: number) => (
                                                    <li key={idx} className="flex items-start gap-2 text-sm text-gray-600">
                                                        <span className="text-amber-500 mt-0.5">•</span>
                                                        <span>{weakness}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {/* Close Button */}
                                    <div className="flex justify-end pt-4 border-t border-gray-200">
                                        <button
                                            onClick={() => setShowEvaluationModal(false)}
                                            className="px-6 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium"
                                        >
                                            Close
                                        </button>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Interview Drawer */}
            {interviewCandidate && (
                <InterviewDrawer
                    isOpen={isInterviewDrawerOpen}
                    onClose={() => {
                        setIsInterviewDrawerOpen(false);
                        setInterviewCandidate(null);
                    }}
                    candidateId={interviewCandidate.id}
                    candidateName={interviewCandidate.name}
                    onSave={() => {
                        loadData(); // Reload to get updated interview counts
                    }}
                />
            )}

            {/* Interview Result Modal */}
            {selectedInterview && (
                <InterviewResultModal
                    isOpen={isInterviewResultModalOpen}
                    onClose={() => {
                        setIsInterviewResultModalOpen(false);
                        setSelectedInterview(null);
                    }}
                    interview={selectedInterview}
                    onSave={() => {
                        loadData(); // Reload to get updated interview data
                    }}
                />
            )}
        </div>
    );
};

export default RecruitmentPage;
