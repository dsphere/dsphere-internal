import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Briefcase, Check, FolderGit2, FolderOpen, Loader2, Play, Plus, RefreshCcw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { api } from '../../services/api';
import { ProductLine } from '../../types';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import StandardDrawer from '../uicontrols/StandardDrawer';
import MemberSingleSelect, { Member } from '../uicontrols/MemberSingleSelect';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

type JobBucket = string;
type MovableBucket = 'queue' | 'claimed' | 'invalid' | 'completed';

interface RdtaskJobItem {
    fileName: string;
    filePath: string;
    statusBucket: JobBucket;
    task: {
        id?: string;
        title?: string;
        status?: string;
        rdtaskStatus?: string;
        description?: string;
        expectation?: string;
        taskCategory?: string;
        priority?: string;
        aiPrompt?: string;
        aiPromptSentAt?: string;
        aiPromptCommand?: string;
        productLine?: {
            id?: string;
            name?: string;
        };
        createdAt?: string;
    } | null;
    validationError?: string | null;
}

interface RdtaskJobsPayload {
    enabled: boolean;
    baseDir: string | null;
    configuredJobFolderPath: string | null;
    queue: RdtaskJobItem[];
    claimed: RdtaskJobItem[];
    invalid: RdtaskJobItem[];
    completed: RdtaskJobItem[];
    all: RdtaskJobItem[];
}

interface LocalProjectItem {
    id: string;
    productLine: string;
    projectName: string;
    projectPath: string;
    cursorCliPath: string;
    systemType: 'windows' | 'macos';
    userName: string;
    createdAt?: string;
    updatedAt?: string;
}
interface LocalProjectRuleScanResult {
    projectName: string;
    productLine: string;
    projectPath: string;
    generatedAt: string;
    summary: {
        scannedFiles: number;
        scannedSourceFileCount: number;
        scannedRuleFileCount: number;
        detectedUiComponentCount?: number;
        synthesizedRuleCount: number;
    };
    generatedRules: Array<{
        id: string;
        title: string;
        instruction: string;
        scope: string;
        severity: string;
        confidence: number;
        evidence: string[];
        tags: string[];
        source: string;
    }>;
    uiComponents?: Array<{
        id: string;
        name: string;
        scope: string;
        paths: string[];
        declarationCount: number;
        jsxTagHits: number;
    }>;
}

interface SelectOption {
    value: string;
    label: string;
    sourceProjectName?: string;
}
interface ArchiveMatchItem {
    id: string;
    path: string;
    matchedOn?: string[];
    userPrompt?: string;
    summary?: string;
}
const escapeHtml = (value: string) => String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const textToRichHtml = (value: string) => {
    const escaped = escapeHtml(value || '');
    if (!escaped.trim()) return '';
    return escaped.replace(/\r?\n/g, '<br/>');
};
const base64ToFile = (contentBase64: string, fileName: string, mimeType: string) => {
    const binary = window.atob(String(contentBase64 || ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], fileName, { type: mimeType || 'application/octet-stream' });
};

const BUCKETS: MovableBucket[] = ['queue', 'claimed', 'invalid', 'completed'];
const isLegacySourceProjectValidationError = (value: unknown) => {
    const text = String(value || '');
    return text.includes('RDTASK must include sourceProject.name and sourceProject.filePath')
        || text.includes('sourceProject.name and sourceProject.filePath are required');
};

const RDTaskJobsPage: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [payload, setPayload] = useState<RdtaskJobsPayload>({
        enabled: false,
        baseDir: null,
        configuredJobFolderPath: null,
        queue: [],
        claimed: [],
        invalid: [],
        completed: [],
        all: []
    });
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [selectedJobPath, setSelectedJobPath] = useState<string | null>(null);
    const [isJobDrawerOpen, setIsJobDrawerOpen] = useState(false);
    const [viewingJob, setViewingJob] = useState<RdtaskJobItem | null>(null);
    const [jobDrawerTab, setJobDrawerTab] = useState<'detail' | 'prompt' | 'taskJson' | 'archives'>('detail');
    const [jobArchiveLoading, setJobArchiveLoading] = useState(false);
    const [jobArchiveUploadingPath, setJobArchiveUploadingPath] = useState<string | null>(null);
    const [jobArchives, setJobArchives] = useState<ArchiveMatchItem[]>([]);
    const autoUploadedArchivePathsRef = useRef<Set<string>>(new Set());
    const [activeTab, setActiveTab] = useState<'jobs' | 'localProjects'>('jobs');
    const [localProjectsLoading, setLocalProjectsLoading] = useState(false);
    const [localProjects, setLocalProjects] = useState<LocalProjectItem[]>([]);
    const [isProjectDrawerOpen, setIsProjectDrawerOpen] = useState(false);
    const [projectSubmitting, setProjectSubmitting] = useState(false);
    const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
    const [projectRefsLoading, setProjectRefsLoading] = useState(false);
    const [projectRefsLoaded, setProjectRefsLoaded] = useState(false);
    const [productLineOptions, setProductLineOptions] = useState<SelectOption[]>([]);
    const [productLineDirectory, setProductLineDirectory] = useState<ProductLine[]>([]);
    const [memberOptions, setMemberOptions] = useState<Member[]>([]);
    const [projectForm, setProjectForm] = useState<{
        productLine: string;
        projectName: string;
        projectPath: string;
        cursorCliPath: string;
        systemType: 'windows' | 'macos';
        userName: string;
    }>({
        productLine: '',
        projectName: '',
        projectPath: '',
        cursorCliPath: '',
        systemType: 'windows',
        userName: ''
    });
    const [projectRuleScanLoadingId, setProjectRuleScanLoadingId] = useState<string | null>(null);
    const [projectRuleUploadLoadingId, setProjectRuleUploadLoadingId] = useState<string | null>(null);
    const [projectRulePreviewOpen, setProjectRulePreviewOpen] = useState(false);
    const [projectRulePreviewProject, setProjectRulePreviewProject] = useState<LocalProjectItem | null>(null);
    const [projectRulePreviewResult, setProjectRulePreviewResult] = useState<LocalProjectRuleScanResult | null>(null);

    const [promptCompareOpen, setPromptCompareOpen] = useState(false);
    const [promptCompareLoading, setPromptCompareLoading] = useState(false);
    const [promptCompareData, setPromptCompareData] = useState<{
        originalTitle: string;
        originalDescription: string;
        optimizedTitle: string | null;
        optimizedDescription: string | null;
        optimizeError: string | null;
        provider: string | null;
        modelName: string | null;
        job: RdtaskJobItem;
    } | null>(null);

    const isElectron = Boolean(window?.rdtaskJobs);
    const currentUserName = useMemo(() => String(user?.name || '').trim(), [user?.name]);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const result = window?.rdtaskJobs ? await window.rdtaskJobs.listJobs() : null;
            const runnerConfig = window?.desktopRunner?.config ? await window.desktopRunner.config() : null;
            setPayload({
                enabled: Boolean(result && result.enabled),
                baseDir: result?.baseDir || null,
                configuredJobFolderPath: String(runnerConfig?.jobFolderPath || '').trim() || null,
                queue: Array.isArray(result?.queue) ? result.queue : [],
                claimed: Array.isArray(result?.claimed) ? result.claimed : [],
                invalid: Array.isArray(result?.invalid) ? result.invalid : [],
                completed: Array.isArray(result?.completed) ? result.completed : [],
                all: Array.isArray(result?.all) ? result.all : []
            });
        } catch (error) {
            console.error('Failed to load RDTASK jobs:', error);
            showApiError(error, 'Failed to load RDTASK jobs');
        } finally {
            setLoading(false);
        }
    }, [showNotification]);
    const loadLocalProjects = useCallback(async () => {
        try {
            setLocalProjectsLoading(true);
            const rows = await api.listQARunnerLocalProjects();
            setLocalProjects(
                Array.isArray(rows)
                    ? rows.map((row) => ({
                        id: String(row.id || ''),
                        productLine: String(row.productLine || ''),
                        projectName: String(row.projectName || ''),
                        projectPath: String(row.projectPath || ''),
                        cursorCliPath: String(row.cursorCliPath || ''),
                        systemType: row.systemType === 'macos' ? 'macos' : 'windows',
                        userName: String(row.userName || ''),
                        createdAt: row.createdAt || undefined,
                        updatedAt: row.updatedAt || undefined
                    }))
                    : []
            );
        } catch (error) {
            console.error('Failed to load local projects:', error);
            showApiError(error, 'Failed to load local projects.');
        } finally {
            setLocalProjectsLoading(false);
        }
    }, [showNotification]);

    useEffect(() => {
        void loadData();
    }, [loadData]);
    useEffect(() => {
        if (activeTab !== 'localProjects' || !isElectron) return;
        void loadLocalProjects();
    }, [activeTab, isElectron, loadLocalProjects]);

    const tr = useCallback((key: string, fallback: string, vars?: Record<string, string>) => {
        const translated = t(key);
        let text = translated && translated !== key ? translated : fallback;
        if (vars) {
            Object.entries(vars).forEach(([name, value]) => {
                text = text.replace(`{${name}}`, value);
            });
        }
        return text;
    }, [t]);
    const trKey = useCallback((key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    }, [t]);

    const activeRows = useMemo(
        () => (payload.all.length > 0 ? payload.all : [...payload.queue, ...payload.claimed, ...payload.invalid, ...payload.completed]),
        [payload]
    );
    const canStartJob = useCallback((row: RdtaskJobItem) => {
        if (row.statusBucket === 'completed') return false;
        if (!row.validationError) return true;
        return isLegacySourceProjectValidationError(row.validationError);
    }, []);
    const selectedJob = useMemo(
        () => activeRows.find((row) => row.filePath === selectedJobPath) || null,
        [activeRows, selectedJobPath]
    );
    useEffect(() => {
        if (!selectedJobPath) return;
        const stillExists = activeRows.some((row) => row.filePath === selectedJobPath);
        if (!stillExists) setSelectedJobPath(null);
    }, [activeRows, selectedJobPath]);
    const getBucketLabel = useCallback((bucket: JobBucket) => {
        const translated = t(`rdtask.jobs.bucket.${bucket}`);
        if (translated && translated !== `rdtask.jobs.bucket.${bucket}`) return translated;
        const normalized = String(bucket || '').trim();
        if (!normalized) return '-';
        return normalized
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
    }, [t]);
    const getProductLineLabel = useCallback((row: RdtaskJobItem) => {
        const value = row.task?.productLine;
        if (value && typeof value === 'object') return String(value.name || value.id || '').trim() || '-';
        return '-';
    }, []);
    const formatDateText = useCallback((value?: string) => {
        if (!value) return '-';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return value;
        return date.toLocaleString();
    }, []);
    const uploadArchiveToCodeView = useCallback(async (
        archive: ArchiveMatchItem,
        targetJob?: RdtaskJobItem | null,
        options?: { silent?: boolean }
    ) => {
        if (!window?.rdtaskJobs?.readConversationArchive) return;
        const silent = Boolean(options?.silent);
        const jobForReview = targetJob || viewingJob;
        try {
            setJobArchiveUploadingPath(archive.path);
            const archiveData = await window.rdtaskJobs.readConversationArchive({ archivePath: archive.path });
            const files = Array.isArray(archiveData?.files) ? archiveData.files : [];
            if (files.length <= 0) {
                if (!silent) {
                    showNotification(tr('rdtask.jobs.drawer.archivesUploadEmpty', 'Archive has no files to upload.'), 'error');
                }
                return;
            }
            await Promise.all(files.map((entry) => {
                const uploadFile = base64ToFile(entry.contentBase64, entry.fileName, entry.mimeType);
                return api.uploadFile(uploadFile, 'conversations', {
                    storagePath: `conversations/${archiveData.folderName}/${entry.relativePath}`
                });
            }));
            const sourceFiles = Array.from(new Set(
                files
                    .map((entry) => String(entry.relativePath || '').replace(/\\/g, '/'))
                    .filter((relativePath) => relativePath.toLowerCase().startsWith('after/'))
                    .map((relativePath) => relativePath.slice('after/'.length))
                    .filter(Boolean)
            )).sort();
            await api.createRDCodeReview({
                requirement: String(jobForReview?.task?.title || jobForReview?.fileName || archiveData.folderName || '').trim() || archiveData.folderName,
                prompt: textToRichHtml(String(archiveData.promptText || '')),
                aiSummaryNotes: textToRichHtml(String(archiveData.summaryText || '')),
                sourceFiles,
                status: 'pending',
                conversationFolder: archiveData.folderName
            });
            autoUploadedArchivePathsRef.current.add(String(archive.path || ''));
            if (!silent) {
                showNotification(tr('rdtask.jobs.drawer.archivesUploadSuccess', 'Archive uploaded to Code View.'), 'success');
            }
        } catch (error) {
            console.error('Failed to upload archive to code view:', error);
            if (!silent) {
                showApiError(error, tr('rdtask.jobs.drawer.archivesUploadFailed', 'Failed to upload archive to Code View.'));
            }
        } finally {
            setJobArchiveUploadingPath(null);
        }
    }, [showNotification, tr, viewingJob]);
    const loadJobArchives = useCallback(async (row: RdtaskJobItem) => {
        if (!window?.rdtaskJobs?.listConversationArchives) {
            setJobArchives([]);
            return;
        }
        setJobArchiveLoading(true);
        try {
            const rows = await window.rdtaskJobs.listConversationArchives({
                taskId: row.task?.id,
                title: row.task?.title,
                fileName: row.fileName,
                filePath: row.filePath
            });
            const archiveRows = Array.isArray(rows) ? rows : [];
            setJobArchives(archiveRows);
            for (const archive of archiveRows) {
                const archivePath = String(archive?.path || '').trim();
                if (!archivePath) continue;
                if (autoUploadedArchivePathsRef.current.has(archivePath)) continue;
                try {
                    const existingReviews = await api.getRDCodeReviews({ q: String(archive.id || '').trim() || undefined });
                    const alreadyUploaded = Array.isArray(existingReviews) && existingReviews.some((review) => (
                        String((review as any)?.conversationFolder || '').trim() === String(archive.id || '').trim()
                    ));
                    if (alreadyUploaded) {
                        autoUploadedArchivePathsRef.current.add(archivePath);
                        continue;
                    }
                } catch {
                    // Ignore duplicate-check failures; upload will surface a real error if needed.
                }
                await uploadArchiveToCodeView(archive, row, { silent: true });
            }
        } catch (error) {
            console.error('Failed to load conversation archives:', error);
            setJobArchives([]);
        } finally {
            setJobArchiveLoading(false);
        }
    }, [uploadArchiveToCodeView]);
    const openJobDrawer = useCallback((row: RdtaskJobItem) => {
        setViewingJob(row);
        setIsJobDrawerOpen(true);
        setJobDrawerTab('detail');
        void loadJobArchives(row);
    }, [loadJobArchives]);
    const openFolder = async (filePath: string) => {
        if (!window?.desktopShell) return;
        try {
            await window.desktopShell.openPath({ path: filePath });
        } catch (error) {
            showApiError(error, t('rdtask.jobs.openPathFailed') || 'Failed to open path');
        }
    };

    const beginTaskOptimization = async (row: RdtaskJobItem) => {
        const originalTitle = String(row.task?.title || '').trim();
        const originalDescription = String(row.task?.description || '').trim();
        if (!originalTitle && !originalDescription) {
            showNotification(tr('rdtask.jobs.aiOptimize.empty', 'Title and description are empty.'), 'error');
            return;
        }

        try {
            setPromptCompareLoading(true);
            setPromptCompareOpen(true);
            setPromptCompareData(null);

            let optimizedTitle: string | null = null;
            let optimizedDescription: string | null = null;
            let optimizeError: string | null = null;
            let provider: string | null = null;
            let modelName: string | null = null;
            try {
                const optimizeResult = await api.optimizeRdtaskTaskFields({
                    title: originalTitle,
                    description: originalDescription
                });
                optimizedTitle = String(optimizeResult?.optimizedTitle || '').trim() || null;
                optimizedDescription = String(optimizeResult?.optimizedDescription || '').trim() || null;
                provider = String(optimizeResult?.provider || '').trim() || null;
                modelName = String(optimizeResult?.modelName || '').trim() || null;
            } catch (error) {
                console.error('AI task optimization failed:', error);
                optimizeError = (error as Error)?.message || 'AI optimization failed';
            }

            setPromptCompareData({
                originalTitle,
                originalDescription,
                optimizedTitle,
                optimizedDescription,
                optimizeError,
                provider,
                modelName,
                job: row
            });
        } catch (error) {
            console.error('Failed to optimize task fields:', error);
            setPromptCompareOpen(false);
            showApiError(error, tr('rdtask.jobs.aiOptimize.failed', 'Failed to optimize task fields.'));
        } finally {
            setPromptCompareLoading(false);
        }
    };

    const applyOptimizedTaskFields = async (data: NonNullable<typeof promptCompareData>) => {
        if (!window?.rdtaskJobs?.updateJobFields) return;
        if (!data.optimizedTitle && !data.optimizedDescription) return;
        try {
            setActionLoading(data.job.filePath);
            await window.rdtaskJobs.updateJobFields({
                filePath: data.job.filePath,
                title: data.optimizedTitle || data.originalTitle,
                description: data.optimizedDescription || data.originalDescription
            });
            setPromptCompareOpen(false);
            setPromptCompareData(null);
            await loadData();
            showNotification(tr('rdtask.jobs.aiOptimize.applied', 'Applied optimized title/description.'), 'success');
        } catch (error) {
            console.error('Failed to apply optimized task fields:', error);
            showApiError(error, tr('rdtask.jobs.aiOptimize.applyFailed', 'Failed to apply optimized version.'));
        } finally {
            setActionLoading(null);
        }
    };

    const startInCursor = async (row: RdtaskJobItem) => {
        if (!window?.rdtaskJobs) return;
        try {
            setActionLoading(row.filePath);
            const result = await window.rdtaskJobs.startInCursor({
                filePath: row.filePath,
                userId: String(user?.id || '').trim() || undefined
            });
            await loadData();
            if (!result?.started && result?.reason === 'CURSOR_COMMAND_NOT_CONFIGURED') {
                showNotification(
                    tr('rdtask.jobs.startNoCommand', 'Cursor CLI command is not configured. Set QA_RUNNER_CURSOR_CLI_COMMAND.'),
                    'error'
                );
                return;
            }
            showNotification(tr('rdtask.jobs.startSuccess', 'RDTASK started in Cursor.'), 'success');
        } catch (error) {
            console.error('Failed to start RDTASK in Cursor:', error);
            showApiError(error, tr('rdtask.jobs.startFailed', 'Failed to start RDTASK in Cursor.'));
        } finally {
            setActionLoading(null);
        }
    };
    const startSelectedJob = async () => {
        if (!selectedJob) {
            showNotification(tr('rdtask.jobs.selectOneToStart', 'Please select one job to start.'), 'error');
            return;
        }
        if (!canStartJob(selectedJob)) {
            showNotification(tr('rdtask.jobs.completedCannotStart', 'Completed RDTASK job cannot be started again.'), 'error');
            return;
        }
        await startInCursor(selectedJob);
    };
    const deleteJob = async (row: RdtaskJobItem) => {
        if (!window?.rdtaskJobs) return;
        try {
            setActionLoading(row.filePath);
            await window.rdtaskJobs.deleteJob({ filePath: row.filePath });
            await loadData();
            if (selectedJobPath === row.filePath) {
                setSelectedJobPath(null);
            }
            showNotification(tr('rdtask.jobs.deleteSuccess', 'RDTASK job deleted.'), 'success');
        } catch (error) {
            console.error('Failed to delete RDTASK job:', error);
            showApiError(error, tr('rdtask.jobs.deleteFailed', 'Failed to delete RDTASK job.'));
        } finally {
            setActionLoading(null);
        }
    };
    const deleteSelectedJob = async () => {
        if (!selectedJob) {
            showNotification(tr('rdtask.jobs.selectOneToDelete', 'Please select one job to delete.'), 'error');
            return;
        }
        await deleteJob(selectedJob);
    };
    const openCreateProjectDrawer = () => {
        setEditingProjectId(null);
        setProjectForm({
            productLine: '',
            projectName: '',
            projectPath: '',
            cursorCliPath: '',
            systemType: 'windows',
            userName: currentUserName
        });
        setIsProjectDrawerOpen(true);
    };
    const openEditProjectDrawer = (project: LocalProjectItem) => {
        setEditingProjectId(project.id);
        setProjectForm({
            productLine: String(project.productLine || ''),
            projectName: String(project.projectName || ''),
            projectPath: String(project.projectPath || ''),
            cursorCliPath: String(project.cursorCliPath || ''),
            systemType: project.systemType === 'macos' ? 'macos' : 'windows',
            userName: String(project.userName || '')
        });
        setIsProjectDrawerOpen(true);
    };
    const loadProjectReferences = useCallback(async () => {
        if (projectRefsLoaded || projectRefsLoading) return;
        try {
            setProjectRefsLoading(true);
            const [lines, members] = await Promise.all([
                api.getProductLines(),
                api.getMembers().catch(() => [])
            ]);
            const nextProductLines = Array.isArray(lines)
                ? lines
                    .flatMap((line) => {
                        const name = String((line as any)?.name || '').trim();
                        if (!name) return [];
                        return [{
                            value: name,
                            label: name,
                            sourceProjectName: String((line as any)?.git_repo || '').trim()
                        }];
                    })
                : [];
            const nextProductLineDirectory = Array.isArray(lines)
                ? lines
                    .flatMap((line) => {
                        const name = String((line as any)?.name || '').trim();
                        if (!name) return [];
                        return [{
                            id: String((line as any)?.id || name).trim(),
                            name,
                            git_repo: String((line as any)?.git_repo || '').trim() || undefined,
                            logo_url: String((line as any)?.logo_url || '').trim() || undefined
                        }] as ProductLine[];
                    })
                : [];
            const nextMembers = Array.isArray(members)
                ? members
                    .map((member) => ({
                        id: String((member as any)?.id || '').trim(),
                        name: String((member as any)?.name || '').trim(),
                        avatarUrl: String((member as any)?.avatarUrl || '').trim() || undefined,
                        email: String((member as any)?.email || '').trim() || undefined,
                        title: String((member as any)?.title || '').trim() || undefined,
                        department: String((member as any)?.department || '').trim() || undefined,
                        teamName: String((member as any)?.teamName || '').trim() || undefined
                    }))
                    .filter((member) => Boolean(member.id && member.name))
                : [];
            setProductLineOptions(nextProductLines);
            setProductLineDirectory(nextProductLineDirectory);
            setMemberOptions(nextMembers);
            setProjectRefsLoaded(true);
        } catch (error) {
            console.error('Failed to load local project references:', error);
            showApiError(error, 'Failed to load Product Line/User Name options.');
        } finally {
            setProjectRefsLoading(false);
        }
    }, [projectRefsLoaded, projectRefsLoading, showNotification]);
    useEffect(() => {
        if (!isProjectDrawerOpen) return;
        void loadProjectReferences();
    }, [isProjectDrawerOpen, loadProjectReferences]);

    const productLineSelectOptions = useMemo(() => {
        const map = new Map<string, SelectOption>();
        productLineOptions.forEach((item) => map.set(item.value, item));
        const selected = String(projectForm.productLine || '').trim();
        if (selected && !map.has(selected)) map.set(selected, { value: selected, label: selected });
        return Array.from(map.values());
    }, [productLineOptions, projectForm.productLine]);
    const selectedProductLineIds = useMemo(() => {
        const normalized = String(projectForm.productLine || '').trim().toLowerCase();
        if (!normalized) return [];
        const matched = productLineDirectory.find((line) => String(line.name || '').trim().toLowerCase() === normalized);
        if (!matched) return [];
        return [String(matched.id)];
    }, [productLineDirectory, projectForm.productLine]);
    const selectedUserMemberId = useMemo(() => {
        const normalizedUserName = String(projectForm.userName || '').trim().toLowerCase();
        if (!normalizedUserName) return null;
        const matchedMember = memberOptions.find((member) => String(member.name || '').trim().toLowerCase() === normalizedUserName);
        return matchedMember?.id ?? null;
    }, [memberOptions, projectForm.userName]);
    const saveLocalProject = async () => {
        const selectedUserName = String(projectForm.userName || '').trim();
        if (!selectedUserName) {
            showNotification(tr('rdtask.localProjects.userRequired', 'User Name is required.'), 'error');
            return;
        }
        const payload = {
            id: editingProjectId || undefined,
            productLine: String(projectForm.productLine || '').trim(),
            projectName: String(projectForm.projectName || '').trim(),
            projectPath: String(projectForm.projectPath || '').trim(),
            cursorCliPath: String(projectForm.cursorCliPath || '').trim() || undefined,
            systemType: projectForm.systemType,
            userName: selectedUserName
        };
        if (!payload.projectName || !payload.projectPath) {
            showNotification(tr('rdtask.localProjects.validationRequired', 'Project Name, Project Path and User Name are required.'), 'error');
            return;
        }
        try {
            setProjectSubmitting(true);
            await api.upsertQARunnerLocalProject(payload);
            await loadLocalProjects();
            setIsProjectDrawerOpen(false);
            showNotification(
                editingProjectId
                    ? tr('rdtask.localProjects.updated', 'Local project updated.')
                    : tr('rdtask.localProjects.created', 'Local project created.'),
                'success'
            );
        } catch (error) {
            showApiError(error, tr('rdtask.localProjects.saveFailed', 'Failed to save local project.'));
        } finally {
            setProjectSubmitting(false);
        }
    };
    const resolveProductLineIdByName = useCallback((name: string) => {
        const normalized = String(name || '').trim().toLowerCase();
        if (!normalized) return null;
        const matched = productLineDirectory.find((line) => String(line.name || '').trim().toLowerCase() === normalized);
        return matched ? String(matched.id) : null;
    }, [productLineDirectory]);
    const scanProjectRules = async (project: LocalProjectItem) => {
        if (!window?.rdtaskJobs?.scanProjectRules) {
            showNotification('Rule scanning is available only in dsphere-cli.', 'error');
            return null;
        }
        try {
            setProjectRuleScanLoadingId(project.id);
            const result = await window.rdtaskJobs.scanProjectRules({
                projectPath: String(project.projectPath || '').trim(),
                projectName: String(project.projectName || '').trim(),
                productLine: String(project.productLine || '').trim()
            });
            setProjectRulePreviewProject(project);
            setProjectRulePreviewResult(result);
            setProjectRulePreviewOpen(true);
            return result as LocalProjectRuleScanResult;
        } catch (error) {
            showApiError(error, 'Failed to scan project rules.');
            return null;
        } finally {
            setProjectRuleScanLoadingId(null);
        }
    };
    const uploadScannedRulesToProductLine = async (project: LocalProjectItem, scanned?: LocalProjectRuleScanResult | null) => {
        let productLineId = resolveProductLineIdByName(project.productLine);
        if (!productLineId) {
            try {
                const lines = await api.getProductLines();
                const normalized = String(project.productLine || '').trim().toLowerCase();
                const matched = Array.isArray(lines)
                    ? lines.find((line) => String((line as any)?.name || '').trim().toLowerCase() === normalized)
                    : null;
                productLineId = matched ? String((matched as any).id || '') : null;
            } catch {
                productLineId = null;
            }
        }
        if (!productLineId) {
            showNotification('Cannot resolve Product Line ID for this local project.', 'error');
            return;
        }
        let scanResult = scanned || null;
        if (!scanResult || String(scanResult.projectPath || '').trim() !== String(project.projectPath || '').trim()) {
            scanResult = await scanProjectRules(project);
        }
        if (!scanResult) return;
        try {
            setProjectRuleUploadLoadingId(project.id);
            await api.updateProductLineAICodingProperty(productLineId, {
                version: '1.0.0',
                source: 'dsphere-cli-full-scan',
                generatedAt: scanResult.generatedAt,
                metadata: {
                    projectName: scanResult.projectName,
                    productLine: scanResult.productLine,
                    projectPath: scanResult.projectPath,
                    summary: scanResult.summary
                },
                rules: [],
                generatedRules: scanResult.generatedRules
            });
            showNotification(tr('rdtask.localProjects.rulesUploadSuccess', 'Scanned rules uploaded to Product Line AI coding property.'), 'success');
        } catch (error) {
            showApiError(error, tr('rdtask.localProjects.rulesUploadFailed', 'Failed to upload scanned rules.'));
        } finally {
            setProjectRuleUploadLoadingId(null);
        }
    };

    return (
        <>
        <div className="space-y-6 animate-fade-in">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                        <Briefcase className="text-indigo-600" size={28} />
                        {tr('rdtask.jobs.title', 'RDTASK Jobs')}
                    </h1>
                    <p className="text-gray-500 text-sm mt-1">{tr('rdtask.jobs.subtitle', 'Manage queued, claimed, invalid, and historical RDTASK jobs.')}</p>
                </div>
                <div className="flex bg-white p-1 rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
                    <button
                        onClick={() => setActiveTab('jobs')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'jobs'
                            ? 'bg-indigo-600 text-white shadow-md'
                            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                        }`}
                    >
                        <Briefcase size={18} />
                        {tr('rdtask.jobs.tab.jobs', 'Jobs')}
                        <span className={`px-1.5 py-0.5 text-xs rounded-full ${activeTab === 'jobs' ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                            {activeRows.length}
                        </span>
                    </button>
                    <button
                        onClick={() => setActiveTab('localProjects')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'localProjects'
                            ? 'bg-purple-600 text-white shadow-md'
                            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                        }`}
                    >
                        <FolderGit2 size={18} />
                        {tr('rdtask.jobs.tab.localProjects', 'Local Projects')}
                        <span className={`px-1.5 py-0.5 text-xs rounded-full ${activeTab === 'localProjects' ? 'bg-purple-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                            {localProjects.length}
                        </span>
                    </button>
                </div>
            </div>
        <StandardCardList
            title={activeTab === 'jobs' ? tr('rdtask.jobs.tab.jobs', 'Jobs') : tr('rdtask.jobs.tab.localProjects', 'Local Projects')}
            headerActions={(
                <div className="inline-flex items-center gap-2">
                    {activeTab === 'jobs' ? (
                        <>
                            <CardListActionButton
                                variant="secondary"
                                icon={<RefreshCcw size={14} />}
                                label={t('common.refresh') || 'Refresh'}
                                onClick={() => void loadData()}
                                disabled={Boolean(actionLoading)}
                            />
                            {selectedJob ? (
                                <CardListActionButton
                                    variant="primary"
                                    icon={actionLoading && selectedJobPath ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                                    label={t('common.start') || 'Start'}
                                    onClick={() => void startSelectedJob()}
                                    disabled={selectedJob.statusBucket === 'completed' || Boolean(actionLoading)}
                                />
                            ) : null}
                            {selectedJob ? (
                                <CardListActionButton
                                    variant="destructive"
                                    icon={actionLoading && selectedJobPath ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                    label={tr('rdtask.jobs.deleteSelected', 'Delete Selected')}
                                    onClick={() => void deleteSelectedJob()}
                                    disabled={selectedJob.statusBucket === 'completed' || Boolean(actionLoading)}
                                />
                            ) : null}
                        </>
                    ) : (
                        <>
                            <CardListActionButton
                                variant="secondary"
                                icon={<RefreshCcw size={14} />}
                                label={t('common.refresh') || 'Refresh'}
                                onClick={() => void loadLocalProjects()}
                                disabled={projectSubmitting}
                            />
                            <CardListActionButton
                                variant="primary"
                                icon={<Plus size={14} />}
                                label={tr('rdtask.localProjects.add', 'Add Local Project')}
                                onClick={openCreateProjectDrawer}
                                disabled={projectSubmitting}
                            />
                        </>
                    )}
                </div>
            )}
        >
            {!isElectron ? (
                <div className="px-5 py-4">
                    <div className="flex items-center gap-3 text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                        <AlertTriangle size={18} />
                        <span>{tr('rdtask.jobs.electronOnly', 'RDTASK Jobs is available only in desktop Electron runner app.')}</span>
                    </div>
                </div>
            ) : activeTab === 'jobs' ? (
            <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                            <th className="px-6 py-4 font-medium w-12">{tr('rdtask.jobs.table.select', 'Select')}</th>
                            <th className="px-6 py-4 font-medium w-[320px]">{t('rdtask.jobs.table.title') || 'Title'}</th>
                            <th className="px-6 py-4 font-medium">{t('rdtask.jobs.table.taskId') || 'Task ID'}</th>
                            <th className="px-6 py-4 font-medium whitespace-nowrap">{tr('rdtask.jobs.table.productLine', 'Product Line')}</th>
                            <th className="px-6 py-4 font-medium">{tr('rdtask.jobs.table.bucket', 'Bucket')}</th>
                            <th className="px-6 py-4 font-medium">{tr('rdtask.jobs.table.createdAt', 'Created')}</th>
                            <th className="px-6 py-4 font-medium whitespace-nowrap">{t('rdtask.jobs.table.validation') || 'Validation'}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {loading ? (
                            <tr>
                                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                                    <span className="inline-flex items-center gap-2">
                                        <Loader2 size={16} className="animate-spin" />
                                        {tr('rdtask.jobs.loading', 'Loading jobs...')}
                                    </span>
                                </td>
                            </tr>
                        ) : activeRows.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">{tr('rdtask.jobs.noJobsFound', 'No jobs found.')}</td>
                            </tr>
                        ) : activeRows.map((row) => (
                            <tr key={row.filePath} className="group hover:bg-gray-50 cursor-pointer" onClick={() => openJobDrawer(row)}>
                                <td className="px-6 py-4 text-center">
                                    <input
                                        type="checkbox"
                                        name="selected-rdtask-job"
                                        checked={selectedJobPath === row.filePath}
                                        disabled={row.statusBucket === 'completed'}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={() => setSelectedJobPath(row.filePath)}
                                    />
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-800 relative pr-56">
                                    <div className="truncate">{row.task?.title || row.fileName}</div>
                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 inline-flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                void openFolder(row.filePath);
                                            }}
                                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 hover:border-gray-300 shadow-sm"
                                            title={tr('rdtask.jobs.open', 'Open')}
                                        >
                                            <FolderOpen size={12} />
                                            <span className="whitespace-nowrap">{tr('rdtask.jobs.open', 'Open')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            disabled={promptCompareLoading || actionLoading === row.filePath}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                void beginTaskOptimization(row);
                                            }}
                                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 hover:border-indigo-300 disabled:opacity-60 shadow-sm"
                                            title={tr('rdtask.jobs.aiOptimize', 'AI Optimize')}
                                        >
                                            <Sparkles size={12} />
                                            <span className="whitespace-nowrap">{tr('rdtask.jobs.aiOptimize', 'AI Optimize')}</span>
                                        </button>
                                        {canStartJob(row) ? (
                                            <button
                                                type="button"
                                                disabled={actionLoading === row.filePath}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    void startInCursor(row);
                                                }}
                                                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300 disabled:opacity-60 shadow-sm"
                                                title={t('common.start') || 'Start'}
                                            >
                                                {actionLoading === row.filePath ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                                                <span className="whitespace-nowrap">{t('common.start') || 'Start'}</span>
                                            </button>
                                        ) : null}
                                        <button
                                            type="button"
                                            disabled={actionLoading === row.filePath || row.statusBucket === 'completed'}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                void deleteJob(row);
                                            }}
                                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 hover:border-red-300 disabled:opacity-60 shadow-sm"
                                            title={tr('rdtask.jobs.delete', 'Delete')}
                                        >
                                            {actionLoading === row.filePath ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                                            <span className="whitespace-nowrap">{tr('rdtask.jobs.delete', 'Delete')}</span>
                                        </button>
                                    </div>
                                </td>
                                <td className="px-6 py-4 text-xs text-gray-600 font-mono">{row.task?.id || '-'}</td>
                                <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">{getProductLineLabel(row)}</td>
                                <td className="px-6 py-4 text-xs text-gray-700">{getBucketLabel(row.statusBucket)}</td>
                                <td className="px-6 py-4 text-xs text-gray-600">{row.task?.createdAt ? new Date(row.task.createdAt).toLocaleString() : '-'}</td>
                                <td className="px-6 py-4 text-xs whitespace-nowrap">
                                    {row.validationError && !isLegacySourceProjectValidationError(row.validationError) ? (
                                        <span className="text-red-700 bg-red-50 border border-red-200 px-2 py-1 rounded whitespace-nowrap">
                                            {row.validationError}
                                        </span>
                                    ) : (
                                        <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded whitespace-nowrap">
                                            {t('rdtask.jobs.validation.valid') || 'valid'}
                                        </span>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            ) : (
                <div className="overflow-x-auto flex-1">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                <th className="px-6 py-4 font-medium">{tr('rdtask.localProjects.table.productLine', 'Product Line')}</th>
                                <th className="px-6 py-4 font-medium">{tr('rdtask.localProjects.table.projectName', 'Project Name')}</th>
                                <th className="px-6 py-4 font-medium">{tr('rdtask.localProjects.table.projectPath', 'Project Path')}</th>
                                <th className="px-6 py-4 font-medium">{tr('rdtask.localProjects.table.cursorCliPath', 'Cursor CLI Path')}</th>
                                <th className="px-6 py-4 font-medium">{tr('rdtask.localProjects.table.systemType', 'System Type')}</th>
                                <th className="px-6 py-4 font-medium">{tr('rdtask.localProjects.table.userName', 'User Name')}</th>
                                <th className="px-6 py-4 font-medium">{tr('rdtask.localProjects.table.actions', 'Actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {localProjectsLoading ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                                        <span className="inline-flex items-center gap-2">
                                            <Loader2 size={16} className="animate-spin" />
                                            {tr('rdtask.localProjects.loading', 'Loading local projects...')}
                                        </span>
                                    </td>
                                </tr>
                            ) : localProjects.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                                        {tr('rdtask.localProjects.empty', 'No local projects configured.')}
                                    </td>
                                </tr>
                            ) : localProjects.map((project) => (
                                <tr
                                    key={project.id}
                                    className="hover:bg-gray-50 cursor-pointer"
                                    onClick={() => openEditProjectDrawer(project)}
                                >
                                    <td className="px-6 py-4 text-sm text-gray-700">{project.productLine || '-'}</td>
                                    <td className="px-6 py-4 text-sm text-gray-900">{project.projectName || '-'}</td>
                                    <td className="px-6 py-4 text-xs text-gray-600 font-mono break-all">{project.projectPath || '-'}</td>
                                    <td className="px-6 py-4 text-xs text-gray-600 font-mono break-all">{project.cursorCliPath || '-'}</td>
                                    <td className="px-6 py-4 text-sm text-gray-700 uppercase">{project.systemType || '-'}</td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        {(() => {
                                            const userName = String(project.userName || '').trim();
                                            const matchedMember = memberOptions.find((member) => String(member.name || '').trim() === userName);
                                            return (
                                                <UserNameAvatar
                                                    name={userName || '-'}
                                                    avatarUrl={matchedMember?.avatarUrl}
                                                    avatarSize={18}
                                                    className="min-w-0"
                                                    textClassName="text-sm text-gray-700 truncate"
                                                />
                                            );
                                        })()}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        <div className="inline-flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    void scanProjectRules(project);
                                                }}
                                                disabled={projectRuleScanLoadingId === project.id || projectRuleUploadLoadingId === project.id}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-indigo-300 text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
                                            >
                                                {projectRuleScanLoadingId === project.id ? <Loader2 size={12} className="animate-spin" /> : <RefreshCcw size={12} />}
                                                {tr('rdtask.localProjects.scanRules', 'Scan Source Rules')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    void uploadScannedRulesToProductLine(project);
                                                }}
                                                disabled={projectRuleScanLoadingId === project.id || projectRuleUploadLoadingId === project.id}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                                            >
                                                {projectRuleUploadLoadingId === project.id ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                                                {tr('rdtask.localProjects.uploadRules', 'Upload to AI Property')}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500">
                {payload.enabled
                    ? tr(
                        'rdtask.jobs.jobFolderPath',
                        `runner-workspace: ${payload.configuredJobFolderPath || payload.baseDir}`,
                        { path: payload.configuredJobFolderPath || payload.baseDir || '-' }
                    )
                    : trKey('rdtask.jobs.disabledHint', 'RDTASK queue is disabled (configure runner-workspace in Technical Center).')}
            </div>
        </StandardCardList>
        </div>
        <StandardDrawer
            isOpen={isJobDrawerOpen}
            onClose={() => setIsJobDrawerOpen(false)}
            title={tr('rdtask.jobs.drawer.title', 'RDTASK Job Details')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<Briefcase size={18} />}
            headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
            zIndexClass="z-50"
            headerTabItems={[
                {
                    id: 'detail',
                    label: tr('rdtask.jobs.drawer.tab.detail', 'Detail'),
                    isActive: jobDrawerTab === 'detail',
                    onClick: () => setJobDrawerTab('detail')
                },
                {
                    id: 'prompt',
                    label: tr('rdtask.jobs.drawer.tab.prompt', 'Prompt'),
                    isActive: jobDrawerTab === 'prompt',
                    onClick: () => setJobDrawerTab('prompt')
                },
                {
                    id: 'taskJson',
                    label: tr('rdtask.jobs.drawer.tab.taskJson', 'Task JSON'),
                    isActive: jobDrawerTab === 'taskJson',
                    onClick: () => setJobDrawerTab('taskJson')
                },
                {
                    id: 'archives',
                    label: tr('rdtask.jobs.drawer.tab.archives', 'Conversation Archives'),
                    isActive: jobDrawerTab === 'archives',
                    onClick: () => setJobDrawerTab('archives')
                }
            ]}
            footerRightActions={[
                {
                    id: 'close',
                    label: t('common.close') || 'Close',
                    onClick: () => setIsJobDrawerOpen(false),
                    variant: 'secondary'
                }
            ]}
        >
            <div className="space-y-5">
                {jobDrawerTab === 'detail' ? (
                    <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.table.title', 'Title')}</p>
                            <div className="text-sm text-gray-900">{viewingJob?.task?.title || viewingJob?.fileName || '-'}</div>
                        </div>
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.table.taskId', 'Task ID')}</p>
                            <div className="text-sm text-gray-900 break-all">{viewingJob?.task?.id || '-'}</div>
                        </div>
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.description', 'Description')}</p>
                            {String(viewingJob?.task?.description || '').trim() ? (
                                <div
                                    className="text-sm text-gray-900 leading-6 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 prose prose-sm max-w-none"
                                    dangerouslySetInnerHTML={{ __html: String(viewingJob?.task?.description || '') }}
                                />
                            ) : (
                                <div className="text-sm text-gray-900">-</div>
                            )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.taskCategory', 'Task Category')}</p>
                                <div className="text-sm text-gray-900">{String(viewingJob?.task?.taskCategory || '').trim() || '-'}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.table.productLine', 'Product Line')}</p>
                                <div className="text-sm text-gray-900">{viewingJob ? getProductLineLabel(viewingJob) : '-'}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.rdtaskStatus', 'Status')}</p>
                                <div className="text-sm text-gray-900">
                                    {String(viewingJob?.task?.rdtaskStatus || viewingJob?.task?.status || '').trim() || '-'}
                                </div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.priority', 'Priority')}</p>
                                <div className="text-sm text-gray-900">{String(viewingJob?.task?.priority || '').trim() || '-'}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.table.bucket', 'Bucket')}</p>
                                <div className="text-sm text-gray-900">{viewingJob ? getBucketLabel(viewingJob.statusBucket) : '-'}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.table.createdAt', 'Created')}</p>
                                <div className="text-sm text-gray-900">{formatDateText(viewingJob?.task?.createdAt)}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.table.validation', 'Validation')}</p>
                                <div className="text-sm text-gray-900">
                                    {viewingJob?.validationError && !isLegacySourceProjectValidationError(viewingJob.validationError)
                                        ? viewingJob.validationError
                                        : (t('rdtask.jobs.validation.valid') || 'valid')}
                                </div>
                            </div>
                        </div>
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.expectation', 'Expectation')}</p>
                            {String(viewingJob?.task?.expectation || '').trim() ? (
                                <div
                                    className="text-sm text-gray-900 leading-6 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 prose prose-sm max-w-none"
                                    dangerouslySetInnerHTML={{ __html: String(viewingJob?.task?.expectation || '') }}
                                />
                            ) : (
                                <div className="text-sm text-gray-900">-</div>
                            )}
                        </div>
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.filePath', 'Job File Path')}</p>
                            <div className="text-sm text-gray-900 break-all">{viewingJob?.filePath || '-'}</div>
                        </div>
                    </div>
                ) : null}
                {jobDrawerTab === 'prompt' ? (
                    <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.prompt', 'Prompt Sent to AI')}</p>
                            <pre className="text-xs text-gray-800 bg-gray-50 border border-gray-200 rounded-lg p-3 whitespace-pre-wrap break-all max-h-80 overflow-auto">
                                {String(viewingJob?.task?.aiPrompt || '').trim() || '-'}
                            </pre>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.promptSentAt', 'Prompt Sent At')}</p>
                                <div className="text-sm text-gray-900">{formatDateText(viewingJob?.task?.aiPromptSentAt)}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.promptCommand', 'Launch Command')}</p>
                                <div className="text-sm text-gray-900 break-all">{String(viewingJob?.task?.aiPromptCommand || '').trim() || '-'}</div>
                            </div>
                        </div>
                    </div>
                ) : null}
                {jobDrawerTab === 'taskJson' ? (
                    <div className="bg-white p-4 rounded-xl border border-gray-200">
                        <p className="text-xs text-gray-500 mb-1">{tr('rdtask.jobs.drawer.rawJson', 'Task JSON')}</p>
                        <pre className="text-xs text-gray-800 bg-gray-50 border border-gray-200 rounded-lg p-3 whitespace-pre-wrap break-all max-h-80 overflow-auto">
                            {viewingJob?.task ? JSON.stringify(viewingJob.task, null, 2) : '-'}
                        </pre>
                    </div>
                ) : null}
                {jobDrawerTab === 'archives' ? (
                    <div className="bg-white p-4 rounded-xl border border-gray-200">
                    <p className="text-xs text-gray-500 mb-2">{tr('rdtask.jobs.drawer.archives', 'Conversation Archives')}</p>
                    {jobArchiveLoading ? (
                        <div className="text-sm text-gray-500 inline-flex items-center gap-2">
                            <Loader2 size={14} className="animate-spin" />
                            {tr('rdtask.jobs.drawer.archivesLoading', 'Loading archives...')}
                        </div>
                    ) : jobArchives.length <= 0 ? (
                        <div className="text-sm text-gray-500">{tr('rdtask.jobs.drawer.archivesEmpty', 'No matched conversation archives.')}</div>
                    ) : (
                        <div className="space-y-2">
                            {jobArchives.map((archive) => (
                                <div key={archive.path} className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="text-sm text-gray-900 font-medium break-all">{archive.id}</div>
                                            <div className="text-xs text-gray-500 break-all mt-0.5">{archive.path}</div>
                                            {archive.matchedOn && archive.matchedOn.length > 0 ? (
                                                <div className="text-xs text-indigo-700 mt-1">
                                                    {tr('rdtask.jobs.drawer.archivesMatchedOn', 'Matched on')}: {archive.matchedOn.join(', ')}
                                                </div>
                                            ) : null}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => void openFolder(archive.path)}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-gray-300 text-gray-700 hover:bg-gray-100"
                                        >
                                            <FolderOpen size={12} />
                                            {tr('rdtask.jobs.open', 'Open')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => void uploadArchiveToCodeView(archive)}
                                            disabled={jobArchiveUploadingPath === archive.path}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-indigo-300 text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
                                        >
                                            {jobArchiveUploadingPath === archive.path ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                                            {tr('rdtask.jobs.drawer.archivesUpload', 'Upload to Code View')}
                                        </button>
                                    </div>
                                    {archive.userPrompt ? (
                                        <div className="text-xs text-gray-700 mt-2">
                                            <span className="font-medium">01:</span> {archive.userPrompt}
                                        </div>
                                    ) : null}
                                    {archive.summary ? (
                                        <div className="text-xs text-gray-700 mt-1">
                                            <span className="font-medium">02:</span> {archive.summary}
                                        </div>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    )}
                    </div>
                ) : null}
            </div>
        </StandardDrawer>
        <StandardDrawer
            isOpen={isProjectDrawerOpen}
            onClose={() => setIsProjectDrawerOpen(false)}
            title={editingProjectId ? tr('rdtask.localProjects.drawer.editTitle', 'Edit Local Project') : tr('rdtask.localProjects.drawer.createTitle', 'Create Local Project')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<FolderGit2 size={18} />}
            headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
            zIndexClass="z-50"
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('common.cancel') || 'Cancel',
                    onClick: () => setIsProjectDrawerOpen(false),
                    variant: 'secondary'
                },
                {
                    id: 'save',
                    label: projectSubmitting ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
                    onClick: () => { void saveLocalProject(); },
                    icon: projectSubmitting ? <Loader2 size={14} className="animate-spin" /> : undefined,
                    variant: 'primary',
                    disabled: projectSubmitting
                }
            ]}
        >
            <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
                <div>
                    <p className="text-xs text-gray-500 mb-1">{tr('rdtask.localProjects.field.productLine', 'Product Line')}</p>
                    <ProductLineMultiSelect
                        productLines={productLineDirectory}
                        selectedIds={selectedProductLineIds}
                        onChange={(selectedIds) => {
                            const selectedId = Array.isArray(selectedIds) && selectedIds.length > 0
                                ? String(selectedIds[0] || '').trim()
                                : '';
                            const selectedLine = productLineDirectory.find((line) => String(line.id) === selectedId);
                            const nextProductLine = String(selectedLine?.name || '').trim();
                            const autoProjectName = String(selectedLine?.git_repo || '').trim();
                            setProjectForm((prev) => ({
                                ...prev,
                                productLine: nextProductLine,
                                projectName: autoProjectName || prev.projectName
                            }));
                        }}
                        selectionMode="single"
                        showLabel={false}
                        placeholder={tr('rdtask.localProjects.field.productLinePlaceholder', 'Select Product Line')}
                        disabled={projectRefsLoading}
                    />
                </div>
                <div>
                    <p className="text-xs text-gray-500 mb-1">{tr('rdtask.localProjects.field.projectName', 'Project Name')} *</p>
                    <input
                        type="text"
                        value={projectForm.projectName}
                        onChange={(e) => setProjectForm((prev) => ({ ...prev, projectName: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                </div>
                <div>
                    <p className="text-xs text-gray-500 mb-1">{tr('rdtask.localProjects.field.projectPath', 'Project Path')} *</p>
                    <input
                        type="text"
                        value={projectForm.projectPath}
                        onChange={(e) => setProjectForm((prev) => ({ ...prev, projectPath: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                </div>
                <div>
                    <p className="text-xs text-gray-500 mb-1">{tr('rdtask.localProjects.field.cursorCliPath', 'Cursor CLI Path (absolute cursor-agent path)')}</p>
                    <input
                        type="text"
                        value={projectForm.cursorCliPath}
                        onChange={(e) => setProjectForm((prev) => ({ ...prev, cursorCliPath: e.target.value }))}
                        placeholder="C:\\Users\\name\\AppData\\Local\\cursor-agent\\cursor-agent.cmd"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-mono text-xs"
                    />
                </div>
                <div>
                    <p className="text-xs text-gray-500 mb-1">{tr('rdtask.localProjects.field.systemType', 'System Type')}</p>
                    <select
                        value={projectForm.systemType}
                        onChange={(e) => setProjectForm((prev) => ({ ...prev, systemType: e.target.value === 'macos' ? 'macos' : 'windows' }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                        <option value="windows">windows</option>
                        <option value="macos">macos</option>
                    </select>
                </div>
                <div>
                    <p className="text-xs text-gray-500 mb-1">{tr('rdtask.localProjects.field.userName', 'User Name')} *</p>
                    <MemberSingleSelect
                        members={memberOptions}
                        selectedId={selectedUserMemberId}
                        onChange={(memberId) => {
                            if (!memberId) {
                                setProjectForm((prev) => ({ ...prev, userName: '' }));
                                return;
                            }
                            const selectedMember = memberOptions.find((member) => String(member.id) === String(memberId));
                            setProjectForm((prev) => ({ ...prev, userName: String(selectedMember?.name || '').trim() }));
                        }}
                        placeholder={tr('rdtask.localProjects.field.userNamePlaceholder', 'Select user')}
                        allowClear={false}
                        className="w-full"
                        disabled={projectRefsLoading}
                    />
                </div>
            </div>
        </StandardDrawer>
        <StandardDrawer
            isOpen={projectRulePreviewOpen}
            onClose={() => setProjectRulePreviewOpen(false)}
            title={tr('rdtask.localProjects.rulesPreviewTitle', 'Project Rule Scan Preview')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<FolderGit2 size={18} />}
            headerGradientClass="bg-gradient-to-r from-purple-600 to-indigo-700"
            zIndexClass="z-50"
            footerRightActions={[
                {
                    id: 'close',
                    label: t('common.close') || 'Close',
                    onClick: () => setProjectRulePreviewOpen(false),
                    variant: 'secondary'
                },
                {
                    id: 'upload',
                    label: tr('rdtask.localProjects.uploadRules', 'Upload to AI Property'),
                    onClick: () => {
                        if (!projectRulePreviewProject) return;
                        void uploadScannedRulesToProductLine(projectRulePreviewProject, projectRulePreviewResult);
                    },
                    variant: 'primary',
                    disabled: !projectRulePreviewProject || !projectRulePreviewResult || Boolean(projectRuleUploadLoadingId)
                }
            ]}
        >
            <div className="space-y-4">
                {!projectRulePreviewResult ? (
                    <div className="text-sm text-gray-500">{tr('rdtask.localProjects.rulesPreviewEmpty', 'No scan result yet.')}</div>
                ) : (
                    <>
                        <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs text-gray-700 space-y-1">
                            <div>{tr('rdtask.localProjects.projectPath', 'Project Path')}: {projectRulePreviewResult.projectPath}</div>
                            <div>{tr('rdtask.localProjects.scannedFiles', 'Scanned Files')}: {projectRulePreviewResult.summary.scannedFiles}</div>
                            <div>{tr('rdtask.localProjects.scannedSourceFiles', 'Source Files')}: {projectRulePreviewResult.summary.scannedSourceFileCount}</div>
                            <div>{tr('rdtask.localProjects.scannedRuleFiles', 'Rule/Spec Files')}: {projectRulePreviewResult.summary.scannedRuleFileCount}</div>
                            <div>{tr('rdtask.localProjects.detectedUiComponents', 'Detected UI Components')}: {Number(projectRulePreviewResult.summary.detectedUiComponentCount || 0)}</div>
                            <div>{tr('rdtask.localProjects.synthesizedRules', 'Synthesized Rules')}: {projectRulePreviewResult.summary.synthesizedRuleCount}</div>
                        </div>
                        <div className="space-y-2 max-h-[58vh] overflow-auto">
                            {projectRulePreviewResult.generatedRules.slice(0, 80).map((rule) => (
                                <div key={rule.id} className="border border-gray-200 rounded-lg p-3 bg-white">
                                    <div className="text-sm font-medium text-gray-900">{rule.title}</div>
                                    <div className="text-xs text-gray-600 mt-1">{rule.instruction}</div>
                                    <div className="text-[11px] text-gray-500 mt-1">
                                        [{rule.scope}/{rule.severity}] confidence={Number(rule.confidence || 0).toFixed(2)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </div>
        </StandardDrawer>
        {promptCompareOpen ? (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl mx-4 max-h-[90vh] flex flex-col">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-indigo-600 to-blue-700 rounded-t-2xl">
                        <div className="flex items-center gap-2 text-white">
                            <Sparkles size={18} />
                            <h2 className="text-lg font-semibold">
                                {tr('rdtask.jobs.aiOptimize.dialogTitle', 'AI Optimize')}
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => { setPromptCompareOpen(false); setPromptCompareData(null); }}
                            className="text-white/80 hover:text-white"
                        >
                            <X size={20} />
                        </button>
                    </div>
                    <div className="flex-1 overflow-auto p-6">
                        {promptCompareLoading ? (
                            <div className="flex flex-col items-center justify-center py-16 gap-3 text-gray-500">
                                <Loader2 size={28} className="animate-spin text-indigo-500" />
                                <span className="text-sm">{tr('rdtask.jobs.aiOptimize.optimizing', 'AI is optimizing title and description...')}</span>
                            </div>
                        ) : promptCompareData ? (
                            <div className="space-y-4">
                                {promptCompareData.optimizeError ? (
                                    <div className="flex items-center gap-2 text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm">
                                        <AlertTriangle size={16} />
                                        <span>
                                            {tr('rdtask.jobs.aiOptimize.optimizeFailed', 'AI optimization failed: {error}', { error: promptCompareData.optimizeError })}
                                        </span>
                                    </div>
                                ) : promptCompareData.provider ? (
                                    <div className="flex items-center gap-2 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-xs">
                                        <Check size={14} />
                                        <span>
                                            {tr('rdtask.jobs.aiOptimize.optimizedBy', 'Optimized by {provider} ({model})', {
                                                provider: promptCompareData.provider || '-',
                                                model: promptCompareData.modelName || '-'
                                            })}
                                        </span>
                                    </div>
                                ) : null}
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    <div>
                                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                                            {tr('rdtask.jobs.aiOptimize.original', 'Original')}
                                        </p>
                                        <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 max-h-[55vh] overflow-auto space-y-3">
                                            <div>
                                                <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                                                    {tr('rdtask.jobs.aiOptimize.title', 'Title')}
                                                </div>
                                                <div className="text-sm text-gray-900 whitespace-pre-wrap break-words">{promptCompareData.originalTitle || '-'}</div>
                                            </div>
                                            <div>
                                                <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                                                    {tr('rdtask.jobs.aiOptimize.description', 'Description')}
                                                </div>
                                                <div className="text-sm text-gray-800 whitespace-pre-wrap break-words">{promptCompareData.originalDescription || '-'}</div>
                                            </div>
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold text-indigo-600 uppercase tracking-wider mb-2">
                                            {tr('rdtask.jobs.aiOptimize.optimized', 'Optimized')}
                                        </p>
                                        {promptCompareData.optimizedTitle || promptCompareData.optimizedDescription ? (
                                            <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 max-h-[55vh] overflow-auto space-y-3">
                                                <div>
                                                    <div className="text-[11px] font-semibold text-indigo-700 uppercase tracking-wider mb-1">
                                                        {tr('rdtask.jobs.aiOptimize.title', 'Title')}
                                                    </div>
                                                    <div className="text-sm text-gray-900 whitespace-pre-wrap break-words">{promptCompareData.optimizedTitle || '-'}</div>
                                                </div>
                                                <div>
                                                    <div className="text-[11px] font-semibold text-indigo-700 uppercase tracking-wider mb-1">
                                                        {tr('rdtask.jobs.aiOptimize.description', 'Description')}
                                                    </div>
                                                    <div className="text-sm text-gray-800 whitespace-pre-wrap break-words">{promptCompareData.optimizedDescription || '-'}</div>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="text-sm text-gray-400 bg-gray-50 border border-gray-200 rounded-lg p-3 italic">
                                                {tr('rdtask.jobs.aiOptimize.noOptimized', 'Optimization unavailable.')}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ) : null}
                    </div>
                    {!promptCompareLoading && promptCompareData ? (
                        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 bg-gray-50 rounded-b-2xl">
                            <button
                                type="button"
                                onClick={() => { setPromptCompareOpen(false); setPromptCompareData(null); }}
                                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                            >
                                {t('common.cancel') || 'Cancel'}
                            </button>
                            {promptCompareData.optimizedTitle || promptCompareData.optimizedDescription ? (
                                <button
                                    type="button"
                                    disabled={actionLoading === promptCompareData.job.filePath}
                                    onClick={() => void applyOptimizedTaskFields(promptCompareData)}
                                    className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 shadow-sm inline-flex items-center gap-1.5 disabled:opacity-60"
                                >
                                    <Sparkles size={14} />
                                    {tr('rdtask.jobs.aiOptimize.apply', 'Use Optimized')}
                                </button>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </div>
        ) : null}
        </>
    );
};

export default RDTaskJobsPage;
