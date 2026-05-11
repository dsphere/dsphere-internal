import React, { useEffect, useMemo, useState } from 'react';
import { Bot, FileText, Settings, FolderOpen, Code2, LayoutGrid, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { AgenticWorkspace, AgenticWorkspaceType, MemberSimpleDirectoryMember, ProductLine, QARunnerLocalProject } from '../../types';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox, { StandardComboxOption } from '../uicontrols/StandardCombox';
import CLIRuntimeSelect, { CLIRuntimeOption } from '../uicontrols/CLIRuntimeSelect';
import CodeAgentSelect, { CodeAgentOption } from '../uicontrols/CodeAgentSelect';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { filterRunnerAgentsForCliRuntimeSelect } from '../../utils/runnerAgentsForCliRuntimeSelect';

interface CreateWorkspaceDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    editWorkspace?: AgenticWorkspace | null;
    onCreated?: (ws: AgenticWorkspace) => void;
    onUpdated?: (ws: AgenticWorkspace) => void;
    onDeleted?: (workspaceId: string) => void;
}

interface FormData {
    name: string;
    description: string;
    workspaceType: AgenticWorkspaceType;
    productLineId: string;
    runnerAgentId: string;
    localProjectPath: string;
    codeAgentId: string;
}

const EMPTY_FORM: FormData = {
    name: '',
    description: '',
    workspaceType: 'generic',
    productLineId: '',
    runnerAgentId: '',
    localProjectPath: '',
    codeAgentId: '',
};

const ensureArray = <T,>(value: unknown): T[] => {
    if (Array.isArray(value)) return value as T[];
    if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (Array.isArray(obj.items)) return obj.items as T[];
        if (Array.isArray(obj.data)) return obj.data as T[];
        if (Array.isArray(obj.agents)) return obj.agents as T[];
        if (Array.isArray(obj.rows)) return obj.rows as T[];
    }
    return [];
};

const deriveProjectNameFromPath = (projectPath: string) => {
    const normalized = String(projectPath || '').trim();
    if (!normalized) return 'source-project';
    const segments = normalized.split(/[\\/]+/).filter(Boolean);
    return String(segments[segments.length - 1] || '').trim() || 'source-project';
};

const normalizeOsTypeToHostOs = (osType: string | null | undefined): 'windows' | 'macos' | 'linux' => {
    const v = String(osType || '').trim().toLowerCase();
    if (v === 'darwin' || v === 'mac' || v === 'macos') return 'macos';
    if (v === 'linux') return 'linux';
    return 'windows';
};

const CreateWorkspaceDrawer: React.FC<CreateWorkspaceDrawerProps> = ({
    isOpen,
    onClose,
    editWorkspace,
    onCreated,
    onUpdated,
    onDeleted,
}) => {
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const { t } = useLanguage();
    const navigate = useNavigate();
    const isEdit = !!editWorkspace;
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };

    const workspaceTypeOptions: StandardComboxOption[] = useMemo(() => [
        { value: 'rdtask', label: tr('agenticworkspace.drawer.field.workspaceType.rdtask', 'RD Task Workspace') },
        { value: 'generic', label: tr('agenticworkspace.drawer.field.workspaceType.generic', 'Generic Workspace') },
    ], [t]);
    const sectionTitleClassName = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2';
    const sectionIconWrapClassName = 'inline-flex h-6 w-6 items-center justify-center rounded-md border border-gray-200 bg-gray-100 text-gray-500';

    const [form, setForm] = useState<FormData>(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [runnerAgents, setRunnerAgents] = useState<any[]>([]);
    const [localProjects, setLocalProjects] = useState<QARunnerLocalProject[]>([]);
    const [memberDirectory, setMemberDirectory] = useState<MemberSimpleDirectoryMember[]>([]);
    const [codeAgents, setCodeAgents] = useState<any[]>([]);
    const [localProjectPathOptions, setLocalProjectPathOptions] = useState<StandardComboxOption[]>([]);

    useEffect(() => {
        if (!isOpen) return;

        if (isEdit && editWorkspace) {
            setForm({
                name: editWorkspace.name || '',
                description: editWorkspace.description || '',
                workspaceType: (editWorkspace.workspaceType as AgenticWorkspaceType) || 'generic',
                productLineId: editWorkspace.productLineId || '',
                runnerAgentId: editWorkspace.runnerAgentId || '',
                localProjectPath: '',
                codeAgentId: editWorkspace.codeAgentId || '',
            });
        } else {
            setForm(EMPTY_FORM);
        }

        const loadOptions = async () => {
            try {
                const [plList, runnerList, localProjectList, memberList, agentList] = await Promise.all([
                    api.getProductLines().catch(() => []),
                    user?.id ? api.listRunnerAgents(String(user.id)).catch(() => []) : Promise.resolve([]),
                    api.listQARunnerLocalProjects(user?.id ? String(user.id) : undefined).catch(() => []),
                    api.getMemberSimpleDirectory().catch(() => []),
                    api.listVibeCodeAgents().catch(() => []),
                ]);
                const productLineRows = ensureArray<ProductLine>(plList);
                const runnerRows = ensureArray<any>(runnerList);
                const localProjectRows = ensureArray<QARunnerLocalProject>(localProjectList);
                const memberRows = ensureArray<MemberSimpleDirectoryMember>(memberList);
                const agentRows = ensureArray<any>(agentList);
                setProductLines(productLineRows);
                setRunnerAgents(runnerRows);
                setLocalProjects(localProjectRows);
                setMemberDirectory(memberRows);
                setCodeAgents(agentRows);
            } catch (e) {
                console.error('Failed to load options', e);
            }
        };

        void loadOptions();
    }, [isOpen, isEdit, editWorkspace, user?.id]);

    useEffect(() => {
        const selectedProductLine = productLines.find((pl) => String(pl.id) === String(form.productLineId));
        const selectedProductLineName = String(selectedProductLine?.name || '').trim().toLowerCase();
        const filtered = localProjects.filter((row) => {
            const rowProductLine = String(row.productLine || '').trim().toLowerCase();
            const productMatch = !selectedProductLineName || rowProductLine === selectedProductLineName;
            const runnerMatch = !form.runnerAgentId || String(row.runnerAgentId || '') === String(form.runnerAgentId);
            return productMatch && runnerMatch;
        });
        setLocalProjectPathOptions(
            filtered
                .map((row) => String(row.projectPath || '').trim())
                .filter(Boolean)
                .map((projectPath) => ({ value: projectPath, label: projectPath }))
        );
        if (!form.localProjectPath && filtered.length > 0) {
            setForm((prev) => ({ ...prev, localProjectPath: String(filtered[0].projectPath || '').trim() }));
        }
    }, [form.productLineId, form.runnerAgentId, form.localProjectPath, localProjects, productLines]);

    const handleSave = async () => {
        if (!form.name.trim()) {
            showNotification(tr('agenticworkspace.drawer.validation.workspaceNameRequired', 'Workspace name is required'), 'error');
            return;
        }
        setSaving(true);
        try {
            const payload = {
                name: form.name.trim(),
                description: form.description.trim() || undefined,
                workspaceType: form.workspaceType,
                productLineId: form.workspaceType === 'rdtask' ? (form.productLineId || undefined) : undefined,
                runnerAgentId: form.runnerAgentId || undefined,
                codeAgentId: form.codeAgentId || undefined,
            };

            const saveLocalProjectPath = async () => {
                const projectPath = String(form.localProjectPath || '').trim();
                if (!projectPath) return;
                const selectedProductLine = productLines.find((pl) => String(pl.id) === String(form.productLineId));
                if (!selectedProductLine) {
                    throw new Error(tr('agenticworkspace.drawer.validation.selectProductLineFirst', 'Select a Product Line before saving local project path.'));
                }
                const selectedRunner = runnerAgents.find((runner) => String(runner?.id || '') === String(form.runnerAgentId));
                const existing = localProjects.find((row) => (
                    String(row.projectPath || '').trim() === projectPath
                    && String(row.productLine || '').trim().toLowerCase() === String(selectedProductLine.name || '').trim().toLowerCase()
                    && (!form.runnerAgentId || String(row.runnerAgentId || '') === String(form.runnerAgentId))
                ));
                const primaryGitRepo = String(
                    selectedProductLine.git_repo
                    || (Array.isArray(selectedProductLine.git_repos) && selectedProductLine.git_repos[0]?.git_repo)
                    || ''
                ).trim();
                await api.upsertQARunnerLocalProject({
                    id: existing?.id,
                    projectName: deriveProjectNameFromPath(projectPath),
                    projectPath,
                    runnerAgentId: form.runnerAgentId || undefined,
                    gitRepo: primaryGitRepo || undefined,
                    productLine: String(selectedProductLine.name || '').trim() || undefined,
                    systemType: normalizeOsTypeToHostOs(String(selectedRunner?.osType || '')),
                    userName: String(user?.name || '').trim() || tr('agenticworkspace.common.unknownUser', 'Unknown User'),
                    userId: user?.id ? String(user.id) : undefined,
                });
            };

            if (isEdit && editWorkspace) {
                const updated = await api.updateAgenticWorkspace(editWorkspace.id, payload);
                if (form.workspaceType === 'rdtask') {
                    await saveLocalProjectPath();
                }
                onUpdated?.(updated);
                showNotification(tr('agenticworkspace.drawer.notification.updated', 'Workspace updated'), 'success');
            } else {
                const created = await api.createAgenticWorkspace(payload as any);
                if (form.workspaceType === 'rdtask') {
                    await saveLocalProjectPath();
                }
                onCreated?.(created);
                showNotification(tr('agenticworkspace.drawer.notification.created', 'Workspace created'), 'success');
            }
            onClose();
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.drawer.notification.saveFailed', 'Failed to save workspace'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteWorkspace = async () => {
        if (!isEdit || !editWorkspace?.id) return;
        setDeleting(true);
        try {
            await api.archiveAgenticWorkspace(editWorkspace.id);
            showNotification(tr('agenticworkspace.drawer.notification.deleted', 'Workspace deleted'), 'success');
            setDeleteConfirmOpen(false);
            onClose();
            onDeleted?.(editWorkspace.id);
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.drawer.notification.deleteFailed', 'Failed to delete workspace'), 'error');
        } finally {
            setDeleting(false);
        }
    };

    const set = (field: keyof FormData) => (value: string) =>
        setForm((prev) => ({ ...prev, [field]: value }));
    const memberById = useMemo(() => {
        const map = new Map<string, MemberSimpleDirectoryMember>();
        memberDirectory.forEach((member) => {
            map.set(String(member.id), member);
        });
        return map;
    }, [memberDirectory]);
    const memberByName = useMemo(() => {
        const map = new Map<string, MemberSimpleDirectoryMember>();
        memberDirectory.forEach((member) => {
            const key = String(member.name || '').trim().toLowerCase();
            if (key && !map.has(key)) map.set(key, member);
        });
        return map;
    }, [memberDirectory]);
    const runtimeOwnerByRunnerId = useMemo(() => {
        const map = new Map<string, { userName?: string; userAvatarUrl?: string }>();
        localProjects.forEach((row) => {
            const runnerId = String(row.runnerAgentId || '').trim();
            if (!runnerId || map.has(runnerId)) return;
            const fallbackName = String(row.userName || '').trim();
            const member = (
                (row.userId ? memberById.get(String(row.userId)) : undefined)
                || (fallbackName ? memberByName.get(fallbackName.toLowerCase()) : undefined)
            );
            map.set(runnerId, {
                userName: member?.name || fallbackName || String(user?.name || '').trim() || undefined,
                userAvatarUrl: member?.avatarUrl || undefined,
            });
        });
        return map;
    }, [localProjects, memberById, memberByName, user?.name]);
    const runtimeOptions: CLIRuntimeOption[] = filterRunnerAgentsForCliRuntimeSelect(runnerAgents).map((runner) => {
        const rid = String(runner?.id || '').trim();
        return {
            id: rid,
            userName: (
                runtimeOwnerByRunnerId.get(rid)?.userName
                || String(runner?.userName || runner?.ownerUserName || '').trim()
                || String(user?.name || '').trim()
                || undefined
            ),
            userAvatarUrl: (
                runtimeOwnerByRunnerId.get(rid)?.userAvatarUrl
                || String(runner?.userAvatarUrl || runner?.ownerUserAvatarUrl || '').trim()
                || undefined
            ),
            osType: String(runner?.osType || runner?.os_type || '').trim() || undefined,
            deviceName: String(runner?.deviceName || runner?.device_name || '').trim() || undefined,
            machineName: String(runner?.machineName || runner?.machine_name || '').trim() || undefined,
            macAddress: String(runner?.macAddress || runner?.mac_address || '').trim() || undefined,
            status: String(runner?.status || '').trim() || undefined,
        };
    });
    const codeAgentOptions: CodeAgentOption[] = codeAgents.map((agent) => ({
        id: String(agent?.id || ''),
        name: String(agent?.agentName || agent?.name || agent?.agent_name || '').trim() || undefined,
        deviceName: String(agent?.deviceName || agent?.device_name || '').trim() || undefined,
        logoUrl: String(agent?.logoUrl || '').trim() || undefined,
        agentType: String(agent?.agentType || '').trim() || undefined,
    }));

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={isEdit ? tr('agenticworkspace.drawer.title.edit', 'Edit Workspace') : tr('agenticworkspace.drawer.title.create', 'New Workspace')}
            subtitle={isEdit ? editWorkspace?.name : tr('agenticworkspace.drawer.subtitle', 'Configure your agentic workspace')}
            headerIcon={<Bot size={22} />}
            headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
            widthClass="w-full md:w-[80vw] md:min-w-[800px]"
            footerDeleteAction={isEdit ? {
                id: 'delete-workspace',
                label: deleting ? tr('common.deleting', 'Deleting...') : tr('common.delete', 'Delete'),
                onClick: () => setDeleteConfirmOpen(true),
                icon: <Trash2 size={16} />,
                disabled: saving || deleting,
            } : undefined}
            footerRightActions={[
                { id: 'cancel', label: tr('common.cancel', 'Cancel'), onClick: onClose, variant: 'secondary' },
                { id: 'save', label: saving ? tr('common.saving', 'Saving…') : tr('common.save', 'Save'), onClick: handleSave, variant: 'primary', disabled: saving || deleting },
            ]}
            annotation={{
                title: form.workspaceType === 'rdtask'
                    ? tr('agenticworkspace.drawer.annotation.rdtask.title', 'RD Task Workspace')
                    : tr('agenticworkspace.drawer.annotation.generic.title', 'Generic Workspace'),
                description: form.workspaceType === 'rdtask' ? (
                    <ul className="list-disc ml-4 mt-1 space-y-0.5">
                        <li>{tr('agenticworkspace.drawer.annotation.rdtask.item1', 'Link existing RD tasks from your product backlog')}</li>
                        <li>{tr('agenticworkspace.drawer.annotation.rdtask.item2', 'Requires Product Line configuration for Git repos')}</li>
                        <li>{tr('agenticworkspace.drawer.annotation.rdtask.item3', 'Source Project path maps to local codebase')}</li>
                        <li>{tr('agenticworkspace.drawer.annotation.rdtask.item4', 'Best for structured development workflows')}</li>
                    </ul>
                ) : (
                    <ul className="list-disc ml-4 mt-1 space-y-0.5">
                        <li>{tr('agenticworkspace.drawer.annotation.generic.item1', 'Create ad-hoc tasks without RD task linking')}</li>
                        <li>{tr('agenticworkspace.drawer.annotation.generic.item2', 'No Product Line or Source Project required')}</li>
                        <li>{tr('agenticworkspace.drawer.annotation.generic.item3', 'Runs in CLI runner workspace directory')}</li>
                        <li>{tr('agenticworkspace.drawer.annotation.generic.item4', 'Best for quick experiments and standalone tasks')}</li>
                    </ul>
                ),
                className: 'mx-6 mb-6',
            }}
        >
            <div className="p-6 space-y-6">
                {/* Basic Info Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className={sectionTitleClassName}>
                            <span className={sectionIconWrapClassName}>
                                <FileText size={14} />
                            </span>
                            {tr('agenticworkspace.drawer.section.basicInfo', 'Basic Info')}
                    </h3>

                    <div className="space-y-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-700">
                                {tr('agenticworkspace.drawer.field.workspaceType', 'Workspace Type')} <span className="text-red-500">*</span>
                            </label>
                            <StandardCombox
                                value={form.workspaceType}
                                onChange={(value) => set('workspaceType')(value as AgenticWorkspaceType)}
                                options={workspaceTypeOptions}
                                mode="single"
                                placeholder={tr('agenticworkspace.drawer.field.workspaceType.placeholder', 'Select workspace type')}
                                disabled={isEdit}
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-700">
                                {tr('agenticworkspace.drawer.field.workspaceName', 'Workspace Name')} <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={form.name}
                                onChange={(e) => set('name')(e.target.value)}
                                placeholder={tr('agenticworkspace.drawer.field.workspaceName.placeholder', 'e.g. Bug Fix Workspace')}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-700">
                                {tr('agenticworkspace.drawer.field.description', 'Description')}
                            </label>
                            <textarea
                                value={form.description}
                                onChange={(e) => set('description')(e.target.value)}
                                placeholder={tr('agenticworkspace.drawer.field.description.placeholder', 'What is this workspace for?')}
                                rows={3}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                            />
                        </div>
                    </div>
                </div>

                {/* Product Line Section - Only for RD Task workspaces */}
                {form.workspaceType === 'rdtask' && (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className={sectionTitleClassName}>
                            <span className={sectionIconWrapClassName}>
                                <LayoutGrid size={14} />
                            </span>
                            {tr('agenticworkspace.drawer.section.productLine', 'Product Line')}
                        </h3>

                        <div className="space-y-2">
                            <ProductLineMultiSelect
                                productLines={productLines}
                                selectedIds={form.productLineId ? [form.productLineId] : []}
                                onChange={(selectedIds) => set('productLineId')(String(selectedIds?.[0] || ''))}
                                selectionMode="single"
                                showLabel={false}
                                placeholder={tr('agenticworkspace.drawer.field.productLine.placeholder', 'Select product line')}
                            />
                            <p className="text-xs text-gray-500">{tr('agenticworkspace.drawer.field.productLine.hint', 'Git repos from the product line will be included in task instructions.')}</p>
                        </div>
                    </div>
                )}

                {/* CLI Runtime Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className={sectionTitleClassName}>
                        <span className={sectionIconWrapClassName}>
                            <Settings size={14} />
                        </span>
                        {tr('agenticworkspace.drawer.section.cliRuntime', 'CLI Runtime')}
                    </h3>

                    <div className="space-y-2">
                        <CLIRuntimeSelect
                            runtimes={runtimeOptions}
                            selectedIds={form.runnerAgentId ? [form.runnerAgentId] : []}
                            onChange={(selectedIds) => set('runnerAgentId')(String(selectedIds?.[0] || ''))}
                            selectionMode="single"
                            showLabel={false}
                            placeholder={tr('agenticworkspace.drawer.field.cliRuntime.placeholder', 'Select CLI runtime (optional)')}
                        />
                    </div>
                </div>

                {/* Source Project Section - Only for RD Task workspaces */}
                {form.workspaceType === 'rdtask' && (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className={sectionTitleClassName}>
                            <span className={sectionIconWrapClassName}>
                                <FolderOpen size={14} />
                            </span>
                            {tr('agenticworkspace.drawer.section.sourceProject', 'Source Project')}
                        </h3>

                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <label className="text-sm font-medium text-gray-700">
                                    {tr('agenticworkspace.drawer.field.localProjectPath', 'Local Project Path')}
                                </label>
                                <button
                                    type="button"
                                    className="text-xs text-indigo-600 hover:text-indigo-700 hover:underline"
                                    onClick={() => {
                                        onClose();
                                        navigate('/technical-center/source-projects');
                                    }}
                                >
                                    {tr('agenticworkspace.drawer.configureSourceProject', 'Configure Source Project')}
                                </button>
                            </div>
                            <StandardCombox
                                value={form.localProjectPath}
                                onChange={(value) => set('localProjectPath')(String(value || ''))}
                                options={localProjectPathOptions}
                                mode="single"
                                placeholder={tr('agenticworkspace.drawer.field.localProjectPath.placeholder', 'Set or select local source project path')}
                            />
                            <p className="text-xs text-gray-500">
                                {tr('agenticworkspace.drawer.field.localProjectPath.hint', 'Source project paths are originally configured in Technical Center > Source Project. This value is saved for the selected Product Line and Runtime.')}
                            </p>
                        </div>
                    </div>
                )}

                {/* Code Agent Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className={sectionTitleClassName}>
                        <span className={sectionIconWrapClassName}>
                            <Code2 size={14} />
                        </span>
                        {tr('agenticworkspace.drawer.section.codeAgent', 'Code Agent')}
                    </h3>

                    <div className="space-y-2">
                        <CodeAgentSelect
                            agents={codeAgentOptions}
                            selectedIds={form.codeAgentId ? [form.codeAgentId] : []}
                            onChange={(selectedIds) => set('codeAgentId')(String(selectedIds?.[0] || ''))}
                            selectionMode="single"
                            showLabel={false}
                            placeholder={tr('agenticworkspace.drawer.field.codeAgent.placeholder', 'Select code agent (optional)')}
                        />
                    </div>
                </div>
            </div>
            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                title={tr('agenticworkspace.drawer.deleteDialog.title', 'Delete Workspace')}
                message={tr('agenticworkspace.drawer.deleteDialog.message', 'Delete "{name}"? This action cannot be undone.')
                    .replace('{name}', String(form.name || editWorkspace?.name || ''))}
                onCancel={() => { if (!deleting) setDeleteConfirmOpen(false); }}
                onConfirm={handleDeleteWorkspace}
                confirmText={deleting ? tr('common.deleting', 'Deleting...') : tr('agenticworkspace.drawer.deleteDialog.confirm', 'Delete')}
                cancelText={tr('common.cancel', 'Cancel')}
                variant="danger"
            />
        </StandardDrawer>
    );
};

export default CreateWorkspaceDrawer;
