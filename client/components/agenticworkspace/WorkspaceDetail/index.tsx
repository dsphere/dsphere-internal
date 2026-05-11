import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Loader2, Sparkles, X } from 'lucide-react';
import { api } from '../../../services/api';
import {
    AgenticWorkspace, AgenticWorkspaceDetail, AgenticWorkspaceTask, RDTask,
} from '../../../types';
import { useNotification } from '../../../contexts/useNotification';
import { useLanguage } from '../../../contexts/useLanguage';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import RDTaskPickerDrawer from '../../uicontrols/RDTaskPickerDrawer';
import CreateTaskDrawer from '../CreateTaskDrawer';
import CreateWorkspaceDrawer from '../CreateWorkspaceDrawer';
import WorkspaceDetailTab from './components/WorkspaceDetailTab';
import WorkspaceTasksTab from './components/WorkspaceTasksTab';
import CombinedTaskModal from './components/CombinedTaskModal';

interface SkillMatch {
    name: string;
    skillRecordId: string;
    score: number;
    reason?: string;
}

type TabId = 'DETAIL' | 'TASKS';

const WorkspaceDetail: React.FC = () => {
    const { workspaceId } = useParams<{ workspaceId: string }>();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };

    const tabFromUrl = String(searchParams.get('tab') || '').toUpperCase();
    const activeTab: TabId = tabFromUrl === 'RUNTIME'
        ? 'DETAIL'
        : tabFromUrl === 'DETAIL' || tabFromUrl === 'TASKS'
            ? (tabFromUrl as TabId)
            : 'TASKS';

    const [detail, setDetail] = useState<AgenticWorkspaceDetail | null>(null);
    const [tasks, setTasks] = useState<AgenticWorkspaceTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [tasksLoading, setTasksLoading] = useState(false);

    const [editOpen, setEditOpen] = useState(false);
    const [createTaskOpen, setCreateTaskOpen] = useState(false);
    const [rdPickerOpen, setRdPickerOpen] = useState(false);
    const [rdTasks, setRdTasks] = useState<RDTask[]>([]);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [taskToDelete, setTaskToDelete] = useState<AgenticWorkspaceTask | null>(null);
    const [startingTaskId, setStartingTaskId] = useState<string | null>(null);
    const [startingBatch, setStartingBatch] = useState(false);
    const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
    const [combinedPreviewOpen, setCombinedPreviewOpen] = useState(false);
    const [combinedTitle, setCombinedTitle] = useState('');
    const [combinedInstruction, setCombinedInstruction] = useState('');

    const [skillPreviewOpen, setSkillPreviewOpen] = useState(false);
    const [skillPreviewTask, setSkillPreviewTask] = useState<AgenticWorkspaceTask | null>(null);
    const [skillPreviewLoading, setSkillPreviewLoading] = useState(false);
    const [previewedSkills, setPreviewedSkills] = useState<SkillMatch[]>([]);
    const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);

    const loadDetail = useCallback(async () => {
        if (!workspaceId) return;
        try {
            setLoading(true);
            const d = await api.getAgenticWorkspace(workspaceId);
            setDetail(d);
        } catch {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.loadWorkspaceFailed', 'Failed to load workspace'), 'error');
        } finally {
            setLoading(false);
        }
    }, [workspaceId, showNotification, t]);

    const loadTasks = useCallback(async () => {
        if (!workspaceId) return;
        try {
            setTasksLoading(true);
            const list = await api.listAgenticTasks(workspaceId);
            setTasks(list || []);
        } catch {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.loadTasksFailed', 'Failed to load tasks'), 'error');
        } finally {
            setTasksLoading(false);
        }
    }, [workspaceId, showNotification, t]);

    useEffect(() => {
        void loadDetail();
    }, [loadDetail]);

    useEffect(() => {
        if (activeTab === 'TASKS') void loadTasks();
    }, [activeTab, loadTasks]);

    useEffect(() => {
        setSelectedTaskIds((prev) => prev.filter((id) => tasks.some((task) => task.id === id)));
    }, [tasks]);

    useEffect(() => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (selectedTaskIds.length > 0) {
                next.set('awSelectedTaskCount', String(selectedTaskIds.length));
            } else {
                next.delete('awSelectedTaskCount');
            }
            return next;
        }, { replace: true });
    }, [selectedTaskIds.length, setSearchParams]);

    const handleShowSkillPreview = async (task: AgenticWorkspaceTask) => {
        if (!workspaceId || task.taskType === 'rdtask') {
            handleStartTask(task);
            return;
        }
        setSkillPreviewTask(task);
        setSkillPreviewOpen(true);
        setSkillPreviewLoading(true);
        setPreviewedSkills([]);
        setSelectedSkillIds([]);
        try {
            const result = await api.previewSkillsForTask(workspaceId, task.id);
            setPreviewedSkills(result.skills || []);
            setSelectedSkillIds((result.skills || []).slice(0, 3).map((s) => s.skillRecordId));
        } catch {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.previewSkillsFailed', 'Failed to preview skills'), 'error');
        } finally {
            setSkillPreviewLoading(false);
        }
    };

    const handleStartTask = async (task: AgenticWorkspaceTask, skillIds?: string[]) => {
        if (!workspaceId) return;
        const linkedProductLineWithoutRepos = Boolean(
            task.taskType === 'rdtask'
            && workspace?.productLineId
            && (detail?.gitRepos?.length || 0) === 0
        );
        if (linkedProductLineWithoutRepos) {
            showNotification(tr('agenticworkspace.tasks.error.missingGitRepo', 'Cannot start: linked product line has no Git Repo configured.'), 'error');
            return;
        }
        setStartingTaskId(task.id);
        setSkillPreviewOpen(false);
        try {
            const exec = await api.startAgenticExecution(workspaceId, task.id, {
                selectedSkillIds: skillIds && skillIds.length > 0 ? skillIds : undefined,
            });
            showNotification(tr('agenticworkspace.taskDetail.notification.executionStarted', 'Execution started'), 'success');
            navigate(`/agentic-workspace/${workspaceId}/executions/${exec.id}`);
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.workspaceDetail.notification.startExecutionFailed', 'Failed to start execution'), 'error');
        } finally {
            setStartingTaskId(null);
            setSkillPreviewTask(null);
        }
    };

    const handleDeleteTask = async () => {
        if (!workspaceId || !taskToDelete) return;
        try {
            await api.deleteAgenticTask(workspaceId, taskToDelete.id);
            setTasks((prev) => prev.filter((t) => t.id !== taskToDelete.id));
            showNotification(tr('agenticworkspace.workspaceDetail.notification.taskRemoved', 'Task removed'), 'success');
        } catch {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.removeTaskFailed', 'Failed to remove task'), 'error');
        } finally {
            setTaskToDelete(null);
            setDeleteConfirmOpen(false);
        }
    };

    const handleOpenTaskDetail = (task: AgenticWorkspaceTask) => {
        if (!workspaceId) return;
        navigate(`/agentic-workspace/${workspaceId}/tasks/${task.id}`);
    };

    const handleToggleTaskSelection = (taskId: string) => {
        setSelectedTaskIds((prev) => (
            prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
        ));
    };

    const handleToggleSelectAllTasks = () => {
        setSelectedTaskIds((prev) => (prev.length === tasks.length ? [] : tasks.map((t) => t.id)));
    };

    const buildCombinedTaskPayload = (selected: AgenticWorkspaceTask[]) => {
        const suffix = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const title = `Combined Task (${selected.length}) - ${suffix}`;
        const sections = selected.map((task, index) => {
            const taskType = task.taskType === 'rdtask' ? 'RD Task' : 'General';
            const rdContext = task.rdTaskId || task.rdTaskTitle
                ? `\nRD Task Context: ${String(task.rdTaskTitle || '').trim() || 'Untitled'}${task.rdTaskId ? ` (${task.rdTaskId})` : ''}`
                : '';
            const instruction = String(task.instruction || '').trim() || 'No explicit instruction provided.';
            return `Task ${index + 1}: ${task.title}\nType: ${taskType}${rdContext}\nInstruction:\n${instruction}`;
        });
        const instruction = [
            `Execute the following ${selected.length} selected tasks as a single combined code-agent run.`,
            'Preserve each task section order and provide a clear step-by-step output in the final response.',
            '',
            sections.join('\n\n---\n\n'),
        ].join('\n');
        return { title, instruction };
    };

    const openCombinedPreview = () => {
        const selected = tasks.filter((task) => selectedTaskIds.includes(task.id));
        if (selected.length < 1) {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.selectTaskRequired', 'Select at least one task to start.'), 'error');
            return;
        }
        const invalidTasks = selected.filter((task) => (
            task.taskType === 'rdtask'
            && workspace?.productLineId
            && (detail?.gitRepos?.length || 0) === 0
        ));
        if (invalidTasks.length > 0) {
            showNotification(tr('agenticworkspace.tasks.error.missingGitRepo', 'Cannot start: linked product line has no Git Repo configured.'), 'error');
            return;
        }
        const combinedPayload = buildCombinedTaskPayload(selected);
        setCombinedTitle(combinedPayload.title);
        setCombinedInstruction(combinedPayload.instruction);
        setCombinedPreviewOpen(true);
    };

    const handleStartSelectedTasks = async () => {
        if (!workspaceId) return;
        const title = String(combinedTitle || '').trim();
        const instruction = String(combinedInstruction || '').trim();
        if (!title) {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.combinedTitleRequired', 'Combined task title is required.'), 'error');
            return;
        }
        if (!instruction) {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.combinedInstructionRequired', 'Combined instruction is required.'), 'error');
            return;
        }
        setStartingBatch(true);
        try {
            const combinedTask = await api.createAgenticTask(workspaceId, { title, instruction });
            setTasks((prev) => [...prev, combinedTask]);
            const exec = await api.startAgenticExecution(workspaceId, combinedTask.id);
            setSelectedTaskIds([]);
            setCombinedPreviewOpen(false);
            showNotification(tr('agenticworkspace.workspaceDetail.notification.combinedExecutionStarted', 'Combined execution started'), 'success');
            navigate(`/agentic-workspace/${workspaceId}/executions/${exec.id}`);
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.workspaceDetail.notification.startCombinedFailed', 'Failed to start combined execution'), 'error');
        } finally {
            setStartingBatch(false);
        }
    };

    const [rdTasksSearching, setRdTasksSearching] = useState(false);

    const handleOpenRdPicker = useCallback(() => {
        setRdTasks([]);
        setRdPickerOpen(true);
    }, []);

    const handleRdTaskSearch = useCallback(async (query: string) => {
        setRdTasksSearching(true);
        try {
            const result = await api.getRDTasksList(query, 1, 50);
            setRdTasks(Array.isArray(result?.tasks) ? result.tasks : []);
        } catch {
            setRdTasks([]);
        } finally {
            setRdTasksSearching(false);
        }
    }, []);

    const handleLinkRdTasks = async (selectedIds: string[]) => {
        if (!workspaceId) return;
        try {
            await api.linkAgenticRdTasks(workspaceId, selectedIds);
            showNotification(tr('agenticworkspace.workspaceDetail.notification.rdTasksLinked', 'RD tasks linked'), 'success');
            await loadTasks();
        } catch {
            showNotification(tr('agenticworkspace.workspaceDetail.notification.linkRdTasksFailed', 'Failed to link RD tasks'), 'error');
        }
    };

    const handleWorkspaceUpdated = (ws: AgenticWorkspace) => {
        setDetail((prev) => prev ? { ...prev, workspace: ws } : prev);
        setEditOpen(false);
    };

    useEffect(() => {
        if (!workspaceId) return;
        const action = String(searchParams.get('awAction') || '').trim().toUpperCase();
        if (!action) return;

        if (action === 'EDIT') {
            setEditOpen(true);
        } else if (action === 'ADD_TASK') {
            setCreateTaskOpen(true);
        } else if (action === 'LINK_RD_TASK') {
            void handleOpenRdPicker();
        } else if (action === 'START_SELECTED_TASKS') {
            openCombinedPreview();
        } else if (action === 'REFRESH_TASKS') {
            void loadTasks();
        }

        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete('awAction');
            next.delete('awActionAt');
            return next;
        }, { replace: true });
    }, [workspaceId, searchParams, setSearchParams, handleOpenRdPicker, loadTasks]);

    const workspace = detail?.workspace;
    const linkedTaskIds = tasks.filter((t) => t.rdTaskId).map((t) => t.rdTaskId as string);

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

            // Escape - close any open drawer/modal
            if (e.key === 'Escape') {
                if (combinedPreviewOpen && !startingBatch) {
                    setCombinedPreviewOpen(false);
                    return;
                }
                if (createTaskOpen) {
                    setCreateTaskOpen(false);
                    return;
                }
                if (editOpen) {
                    setEditOpen(false);
                    return;
                }
                if (rdPickerOpen) {
                    setRdPickerOpen(false);
                    return;
                }
                if (deleteConfirmOpen) {
                    setDeleteConfirmOpen(false);
                    setTaskToDelete(null);
                    return;
                }
            }

            // Skip other shortcuts if typing in an input field
            if (isInput) return;

            // Ctrl/Cmd + N - Create new task (when on TASKS tab)
            if ((e.ctrlKey || e.metaKey) && e.key === 'n' && activeTab === 'TASKS' && !loading) {
                e.preventDefault();
                setCreateTaskOpen(true);
                return;
            }

            // Enter - Start selected task(s) (when tasks are selected on TASKS tab)
            if (e.key === 'Enter' && activeTab === 'TASKS' && selectedTaskIds.length > 0 && !startingTaskId && !startingBatch) {
                e.preventDefault();
                if (selectedTaskIds.length === 1) {
                    const task = tasks.find((t) => t.id === selectedTaskIds[0]);
                    if (task) {
                        void handleStartTask(task);
                    }
                } else {
                    openCombinedPreview();
                }
                return;
            }

            // Tab navigation shortcuts: Ctrl/Cmd + 1/2
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
                if (e.key === '1') {
                    e.preventDefault();
                    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.set('tab', 'DETAIL'); return next; }, { replace: true });
                    return;
                }
                if (e.key === '2') {
                    e.preventDefault();
                    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.set('tab', 'TASKS'); return next; }, { replace: true });
                    return;
                }

                // Ctrl/Cmd + R - Refresh tasks list
                if (e.key === 'r' && activeTab === 'TASKS') {
                    e.preventDefault();
                    void loadTasks();
                    return;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [
        activeTab, loading, selectedTaskIds, tasks, startingTaskId, startingBatch,
        combinedPreviewOpen, createTaskOpen, editOpen, rdPickerOpen, deleteConfirmOpen,
        handleStartTask, openCombinedPreview
    ]);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full py-24">
                <Loader2 size={24} className="animate-spin text-indigo-400" />
            </div>
        );
    }

    if (!workspace) {
        return (
            <div className="flex items-center justify-center h-full py-24 text-gray-400 text-sm">
                Workspace not found.
            </div>
        );
    }

    return (
        <>
            <div className="flex h-full min-h-0 flex-col bg-white">
                {activeTab === 'DETAIL' && detail && (
                    <WorkspaceDetailTab detail={detail} />
                )}

                {activeTab === 'TASKS' && (
                    <WorkspaceTasksTab
                        workspace={workspace}
                        detail={detail}
                        tasks={tasks}
                        tasksLoading={tasksLoading}
                        selectedTaskIds={selectedTaskIds}
                        startingTaskId={startingTaskId}
                        onToggleTaskSelection={handleToggleTaskSelection}
                        onToggleSelectAllTasks={handleToggleSelectAllTasks}
                        onOpenTaskDetail={handleOpenTaskDetail}
                        onStartTask={handleShowSkillPreview}
                        onDeleteTask={(task) => { setTaskToDelete(task); setDeleteConfirmOpen(true); }}
                    />
                )}

            </div>

            <CreateWorkspaceDrawer
                isOpen={editOpen}
                onClose={() => setEditOpen(false)}
                editWorkspace={workspace}
                onUpdated={handleWorkspaceUpdated}
                onDeleted={() => {
                    setEditOpen(false);
                    navigate('/agentic-workspace?awRefresh=1');
                }}
            />

            <CreateTaskDrawer
                isOpen={createTaskOpen}
                onClose={() => setCreateTaskOpen(false)}
                workspaceId={workspaceId!}
                gitRepos={detail?.gitRepos || []}
                onCreated={(task) => {
                    setTasks((prev) => [...prev, task]);
                    setCreateTaskOpen(false);
                }}
            />

            <RDTaskPickerDrawer
                isOpen={rdPickerOpen}
                onClose={() => setRdPickerOpen(false)}
                tasks={rdTasks}
                selectedTaskIds={linkedTaskIds}
                onApply={handleLinkRdTasks}
                title={tr('agenticworkspace.workspaceDetail.drawer.linkRdTasksTitle', 'Link RD Tasks to Workspace')}
                onSearch={handleRdTaskSearch}
                isSearching={rdTasksSearching}
            />

            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                onCancel={() => { setDeleteConfirmOpen(false); setTaskToDelete(null); }}
                onConfirm={handleDeleteTask}
                title={tr('agenticworkspace.workspaceDetail.deleteDialog.title', 'Remove Task')}
                message={tr('agenticworkspace.workspaceDetail.deleteDialog.message', 'Remove "{title}" from this workspace? Execution history will be preserved.')
                    .replace('{title}', String(taskToDelete?.title || ''))}
                confirmText={tr('agenticworkspace.workspaceDetail.deleteDialog.confirm', 'Remove')}
                variant="danger"
            />

            <CombinedTaskModal
                isOpen={combinedPreviewOpen}
                title={combinedTitle}
                instruction={combinedInstruction}
                isStarting={startingBatch}
                onTitleChange={setCombinedTitle}
                onInstructionChange={setCombinedInstruction}
                onStart={() => void handleStartSelectedTasks()}
                onClose={() => setCombinedPreviewOpen(false)}
            />

            {skillPreviewOpen && skillPreviewTask && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
                    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md mx-4">
                        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700">
                            <div className="flex items-center gap-2">
                                <Sparkles className="w-5 h-5 text-purple-500" />
                                <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100">{tr('agenticworkspace.workspaceDetail.skillPreview.title', 'Suggested Skills')}</h3>
                            </div>
                            <button
                                onClick={() => { setSkillPreviewOpen(false); setSkillPreviewTask(null); }}
                                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-4">
                            <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                                Task: <span className="font-medium text-gray-900 dark:text-gray-100">{skillPreviewTask.title}</span>
                            </p>
                            {skillPreviewLoading ? (
                                <div className="flex items-center justify-center py-8">
                                    <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
                                    <span className="ml-2 text-sm text-gray-500">{tr('agenticworkspace.workspaceDetail.skillPreview.loading', 'Finding relevant skills...')}</span>
                                </div>
                            ) : previewedSkills.length > 0 ? (
                                <div className="space-y-2 max-h-64 overflow-y-auto">
                                    {previewedSkills.map((skill) => (
                                        <label
                                            key={skill.skillRecordId}
                                            className="flex items-start gap-3 p-2 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={selectedSkillIds.includes(skill.skillRecordId)}
                                                onChange={(e) => {
                                                    if (e.target.checked) {
                                                        setSelectedSkillIds((prev) => [...prev, skill.skillRecordId]);
                                                    } else {
                                                        setSelectedSkillIds((prev) => prev.filter((id) => id !== skill.skillRecordId));
                                                    }
                                                }}
                                                className="mt-1 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{skill.name}</div>
                                                {skill.reason && (
                                                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">{skill.reason}</div>
                                                )}
                                                <div className="text-xs text-purple-600 dark:text-purple-400 mt-1">
                                                    Score: {(skill.score * 100).toFixed(0)}%
                                                </div>
                                            </div>
                                        </label>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-gray-500 dark:text-gray-400 py-4 text-center">
                                    No matching skills found. You can still start the task without skills.
                                </p>
                            )}
                        </div>
                        <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 rounded-b-lg">
                            <button
                                onClick={() => { setSkillPreviewOpen(false); setSkillPreviewTask(null); }}
                                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => handleStartTask(skillPreviewTask, selectedSkillIds)}
                                disabled={startingTaskId === skillPreviewTask.id}
                                className="px-4 py-2 text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 rounded-md flex items-center gap-2"
                            >
                                {startingTaskId === skillPreviewTask.id && <Loader2 className="w-4 h-4 animate-spin" />}
                                Start Task
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default WorkspaceDetail;
