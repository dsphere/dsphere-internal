import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Todo, SalesMember } from '../../types';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { useLanguage } from '../../contexts/useLanguage';
import { Plus, Trash2, Calendar, Star, Circle, CheckCircle2, Loader2, User as UserIcon, Edit2, Code, Sparkles, MessageSquare } from 'lucide-react';
import { formatDateTimeShort } from '../../utils/dateDisplay';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog, { CONFIRM_DIALOG_OVERLAY_CLASSNAME } from '../uicontrols/ConfirmDialog';
import TaskDrawer from './TaskDrawer';
import type { Member } from '../uicontrols/MemberSingleSelect';

interface ProjectDrawerTasksProps {
    projectId: string;
    projectName?: string;
    projectProductLineIds?: string[];
    customerId?: string;
    onTaskUpdate?: (projectId: string, count: number) => void;
    members?: SalesMember[];
    /** Involved member IDs on the project; used to scope @mentions. */
    projectMemberIds?: string[];
}

const ProjectDrawerTasks: React.FC<ProjectDrawerTasksProps> = ({
    projectId,
    projectName,
    projectProductLineIds = [],
    customerId,
    onTaskUpdate,
    members = [],
    projectMemberIds
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showError, showDialog, closeDialog } = useDialog();
    const [tasks, setTasks] = useState<Todo[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchParams, setSearchParams] = useSearchParams();
    const [convertTask, setConvertTask] = useState<Todo | null>(null);
    const [selectedCategory, setSelectedCategory] = useState<'Product Demand' | 'Issue' | 'Dev Task'>('Product Demand');
    const [converting, setConverting] = useState(false);
    const extractErrorMessage = (error: unknown) => {
        if (error && typeof error === 'object' && 'message' in error) {
            return String((error as { message?: unknown }).message || '').trim();
        }
        return '';
    };

    const mentionMembersForTask = useMemo((): Member[] => {
        const toMember = (m: SalesMember): Member => ({
            id: m.id,
            name: m.name || '-',
            avatarUrl: m.avatarUrl,
            email: m.email,
            title: m.roleTitle,
            teamName: m.teamName
        });
        const base = members.map(toMember);
        if (!projectMemberIds?.length) return base;
        const idSet = new Set(projectMemberIds.map(String));
        const filtered = base.filter((m) => idSet.has(String(m.id)));
        return filtered.length > 0 ? filtered : base;
    }, [members, projectMemberIds]);

    const formatTaskDate = (value?: string) => {
        const raw = String(value || '').trim();
        if (!raw) return '';
        const normalized = raw.slice(0, 10).replace(/-/g, '/');
        return normalized;
    };

    const sanitizeRichPreview = (html: string) => {
        if (!html) return '';
        if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return html;

        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const allowedTags = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'span', 'a']);
        const nodes = Array.from(doc.body.querySelectorAll('*'));

        for (const node of nodes) {
            const tag = node.tagName.toLowerCase();
            if (!allowedTags.has(tag)) {
                const text = doc.createTextNode(node.textContent || '');
                node.replaceWith(text);
                continue;
            }

            for (const attr of Array.from(node.attributes)) {
                const name = attr.name.toLowerCase();
                if (name.startsWith('on') || name === 'style') {
                    node.removeAttribute(attr.name);
                    continue;
                }
                if (tag === 'a' && name === 'href') {
                    const href = (attr.value || '').trim().toLowerCase();
                    if (!href || href.startsWith('javascript:')) {
                        node.removeAttribute(attr.name);
                    } else {
                        node.setAttribute('target', '_blank');
                        node.setAttribute('rel', 'noopener noreferrer');
                    }
                    continue;
                }
                if (name !== 'href' && name !== 'target' && name !== 'rel') {
                    node.removeAttribute(attr.name);
                }
            }
        }

        return doc.body.innerHTML;
    };

    // Drawer state from URL
    const taskId = searchParams.get('taskId');
    const taskEdit = searchParams.get('taskEdit') === '1';
    const taskTab = (searchParams.get('taskTab') as 'details' | 'followup') || 'details';
    const isCalendarReadonly = searchParams.get('calendarReadonly') === '1';
    const isDrawerOpen = taskId !== null;
    const sameTaskId = (a: string | number | undefined | null, b: string | number | undefined | null) =>
        String(a ?? '') === String(b ?? '');
    
    const editingTask = useMemo(() => 
        taskId && taskId !== 'new' 
            ? tasks.find(t => sameTaskId(t.id, taskId)) || null 
            : null
    , [tasks, taskId]);

    useEffect(() => {
        loadTasks();
    }, [projectId]);

    useEffect(() => {
        if (!loading && onTaskUpdate) {
            const count = tasks.filter(t => t.status === 'Pending').length;
            onTaskUpdate(projectId, count);
        }
    }, [tasks, projectId, onTaskUpdate, loading]);

    const loadTasks = async () => {
        try {
            setLoading(true);
            const data = await api.getTodos({ projectId });
            // Filter by customer if provided
            const filteredTasks = customerId
                ? data.filter(task => task.customerIds && task.customerIds.includes(customerId))
                : data;
            setTasks(filteredTasks);
        } catch (error) {
            console.error("Failed to load tasks", error);
            const detail = extractErrorMessage(error);
            showError(detail ? `${t('common.error')}：${detail}` : (t('common.error') || 'Failed to load tasks'));
        } finally {
            setLoading(false);
        }
    };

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

    const handleSave = async (formData: any) => {
        try {
            if (editingTask?.id) {
                // Update existing task
                const updatedTask = await api.updateTodo({
                    id: editingTask.id,
                    ...formData,
                    projectId,
                    customerIds: customerId ? [customerId] : [],
                    status: editingTask.status
                });
                reportUsage('TASKS', 'edit');
                setTasks(prev => prev.map(t => sameTaskId(t.id, editingTask.id) ? updatedTask : t));
                updateParams({ taskEdit: null });
                // Keep drawer open after update (title bar save); list state refreshes via setTasks.
            } else {
                // Create new task
                const newTask = await api.createTodo({
                    ...formData,
                    projectId,
                    customerIds: customerId ? [customerId] : [],
                    status: 'Pending'
                });
                reportUsage('TASKS', 'create');
                setTasks(prev => [newTask, ...prev]);
                updateParams({ taskId: null, calendarReadonly: null, taskTab: null, taskEdit: null });
            }
        } catch (error: any) {
            console.error("Failed to save task", error);
            const detail = extractErrorMessage(error) || 'Unknown error';
            showError(`${t('common.error') || 'Error'}：${detail}`);
        }
    };

    /** Open drawer in read-only detail view (default). */
    const handleOpenTask = (task: Todo) => {
        updateParams({ taskId: String(task.id), calendarReadonly: null, taskTab: null, taskEdit: null });
    };

    /** Open drawer and focus edit form (edit button / explicit edit intent). */
    const handleEditTask = (task: Todo) => {
        updateParams({ taskId: String(task.id), calendarReadonly: null, taskTab: null, taskEdit: '1' });
    };

    const handleOpenFollowUp = (task: Todo) => {
        updateParams({ taskId: String(task.id), taskTab: 'followup', calendarReadonly: null, taskEdit: null });
    };

    const openLinkedRDTask = (task: Todo) => {
        if (!task.linkedRDTaskId) return;
        updateParams({ tab: 'RDTASKS', rdTaskId: task.linkedRDTaskId, rdTaskTab: 'details', taskTab: null, taskEdit: null });
    };

    const openConvertDialog = (task: Todo) => {
        setConvertTask(task);
        setSelectedCategory('Product Demand');
    };

    const buildRDTaskDescription = (task: Todo) => {
        const metaRows = [
            `${t('project.tasks.convert.sourceProject') || 'Source Sales Project'}: ${projectName || projectId}`,
            `${t('project.tasks.convert.sourceTask') || 'Source Sales Task'}: #${task.id}`,
            task.dueDate ? `${t('project.tasks.convert.sourceDueDate') || 'Source Due Date'}: ${task.dueDate}` : ''
        ].filter(Boolean);

        const sourceDescription = task.description?.trim() || '';
        const sourceBlock = sourceDescription
            ? `<div><strong>${t('project.tasks.convert.sourceDescription') || 'Source Description'}:</strong><div>${sourceDescription}</div></div>`
            : '';
        const metaBlock = `<ul>${metaRows.map((row) => `<li>${row}</li>`).join('')}</ul>`;
        return `${sourceBlock}${metaBlock}`;
    };

    const handleConvertToRDTask = async () => {
        if (!convertTask || !selectedCategory) return;
        try {
            setConverting(true);
            let defaultProductLineId = projectProductLineIds.find((id) => String(id || '').trim());
            if (!defaultProductLineId) {
                const projects = await api.getProjects();
                const sourceProject = projects.find((project) => String(project.id) === String(projectId));
                defaultProductLineId = sourceProject?.productLineIds?.find((id) => String(id || '').trim());
            }

            let normalizedAssignedTo = String(convertTask.assignedTo || '').trim();
            if (!normalizedAssignedTo && convertTask.assignedToName) {
                const matched = members.find((member) => member.name === convertTask.assignedToName);
                normalizedAssignedTo = String(matched?.id || '').trim();
            }
            if (normalizedAssignedTo && !/^\d+$/.test(normalizedAssignedTo)) {
                normalizedAssignedTo = '';
            }
            const createdTask = await api.createRDTask({
                projectId: '',
                title: convertTask.title,
                description: buildRDTaskDescription(convertTask),
                status: 'New',
                priority: convertTask.isImportant ? 'High' : 'Medium',
                category: selectedCategory,
                dueDate: convertTask.dueDate || undefined,
                customerIds: customerId ? [customerId] : (convertTask.customerIds || []),
                assignedTo: normalizedAssignedTo || undefined,
                productLineId: defaultProductLineId || undefined
            });
            reportUsage('RD_PROJECTS', 'task_create');

            const updatedTodo = await api.updateTodo({
                id: convertTask.id,
                linkedRDTaskId: createdTask.id,
                linkedRDTaskTitle: createdTask.title,
                linkedRDTaskCategory: selectedCategory,
                linkedRDProjectId: createdTask.projectId || '',
                linkedRDProjectName: ''
            });

            setTasks((prev) => prev.map((task) => sameTaskId(task.id, convertTask.id) ? updatedTodo : task));
            setConvertTask(null);
        } catch (error: any) {
            console.error('Failed to convert todo to RD task', error);
            showError(t('project.tasks.convert.failed') || 'Failed to convert task to RD task');
        } finally {
            setConverting(false);
        }
    };

    const toggleStatus = async (task: Todo) => {
        const newStatus = task.status === 'Pending' ? 'Completed' : 'Pending';
        // Optimistic update
        setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: newStatus } : t));

        try {
            await api.updateTodo({ id: task.id, status: newStatus });
            reportUsage('TASKS', 'edit');
        } catch (error) {
            console.error("Failed to update status", error);
            loadTasks(); // Revert on failure
        }
    };

    const deleteTask = async (id: string) => {
        showDialog(
            t('project.tasks.deleteConfirmTitle'),
            t('project.tasks.deleteConfirmMessage'),
            'danger',
            async () => {
                try {
                    await api.deleteTodo(id);
                    setTasks(prev => prev.filter(t => t.id !== id));
                    updateParams({ taskId: null, calendarReadonly: null, taskTab: null, taskEdit: null });
                } catch (error) {
                    console.error("Failed to delete task", error);
                }
                closeDialog();
            },
            t('common.delete')
        );
    };

    return (
        <div className="space-y-6">
            {/* Task List */}
            <div className="space-y-3 pr-2">
                {loading ? (
                    <div className="flex justify-center py-8"><Loader2 className="animate-spin text-gray-400" /></div>
                ) : tasks.length === 0 ? (
                    <div className="text-center py-12 px-4 text-gray-400 bg-gray-50 rounded-xl border border-dashed text-sm flex flex-col items-center gap-2">
                        <CheckCircle2 size={32} className="text-gray-300" />
                        <p>{t('project.tasks.empty')}</p>
                        <button
                            onClick={() => updateParams({ taskId: 'new', calendarReadonly: null, taskTab: null, taskEdit: null })}
                            className="mt-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm"
                        >
                            <Plus size={16} />
                            {t('project.tasks.add') || 'Add To-Do'}
                        </button>
                    </div>
                ) : (
                    tasks.map(task => (
                        <div
                            key={task.id}
                            className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition-all group relative"
                        >
                            <div className="flex items-start gap-3">
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        void toggleStatus(task);
                                    }}
                                    className="mt-0.5 flex-shrink-0 transition-all"
                                >
                                    {task.status === 'Completed' ? (
                                        <CheckCircle2 size={20} className="text-green-500 fill-green-100" />
                                    ) : (
                                        <Circle size={20} className="text-gray-300 hover:text-blue-500" />
                                    )}
                                </button>

                                <div
                                    className="flex-1 min-w-0 cursor-pointer"
                                    onClick={() => handleOpenTask(task)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            handleOpenTask(task);
                                        }
                                    }}
                                    role="button"
                                    tabIndex={0}
                                >
                                    <div
                                        className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 font-medium text-gray-900 ${
                                            task.status === 'Completed' ? 'line-through text-gray-400' : ''
                                        }`}
                                    >
                                        <span className="min-w-0">{task.title}</span>
                                        {task.isImportant && (
                                            <Star size={14} className="inline shrink-0 fill-yellow-500 text-yellow-500" />
                                        )}
                                        {(task.followUpCount ?? 0) > 0 && (
                                            <button
                                                type="button"
                                                className="inline-flex shrink-0 items-center gap-1 rounded border border-violet-100 bg-violet-50 px-1.5 py-0.5 text-xs font-normal text-violet-700 hover:bg-violet-100 transition-colors"
                                                title={t('rdtask.page.addFollowUp') || ''}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleOpenFollowUp(task);
                                                }}
                                            >
                                                <MessageSquare size={12} className="shrink-0" />
                                                {task.followUpCount}
                                            </button>
                                        )}
                                    </div>
                                    {task.description && (
                                        <div
                                            className="text-sm text-gray-600 mt-1 line-clamp-2 [&_p]:m-0 [&_ul]:my-0 [&_ol]:my-0"
                                            dangerouslySetInnerHTML={{ __html: sanitizeRichPreview(task.description) }}
                                        />
                                    )}
                                    <div className="flex gap-2 mt-2 flex-wrap text-xs">
                                        {task.dueDate && (
                                            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-50 text-gray-600 transition-colors">
                                                <Calendar size={12} /> {formatTaskDate(task.dueDate)}
                                            </span>
                                        )}
                                        {task.assignedToName && (
                                            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 transition-colors" title={task.assignedToName}>
                                                <UserIcon size={12} /> {task.assignedToName}
                                            </span>
                                        )}
                                    </div>
                                    {task.linkedRDTaskId && (
                                        <div className="mt-3 pt-3 border-t border-gray-100">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openLinkedRDTask(task);
                                                }}
                                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium bg-gray-50 text-gray-700 border border-gray-200 hover:bg-gray-100 transition-colors"
                                            >
                                                <Code size={12} />
                                                <span>{t('project.tasks.convert.linkedLabel') || 'Linked Task'}:</span>
                                                {task.linkedRDTaskCategory && (
                                                    <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                                        task.linkedRDTaskCategory === 'Issue'
                                                            ? 'bg-red-50 text-red-600 border-red-200'
                                                            : task.linkedRDTaskCategory === 'Dev Task'
                                                                ? 'bg-amber-50 text-amber-600 border-amber-200'
                                                                : 'bg-blue-50 text-blue-600 border-blue-200'
                                                    }`}>
                                                        {task.linkedRDTaskCategory === 'Product Demand'
                                                            ? t('rdtask.drawer.category.productDemand')
                                                            : task.linkedRDTaskCategory === 'Issue'
                                                                ? t('rdtask.drawer.category.issue')
                                                                : t('rdtask.drawer.category.devTask')}
                                                    </span>
                                                )}
                                                <span className="text-gray-900">{task.linkedRDTaskTitle || `#${task.linkedRDTaskId}`}</span>
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {(() => {
                                    const latestPlain = String(task.latestFollowUp?.content || '')
                                        .replace(/<[^>]+>/g, '')
                                        .trim();
                                    const hasLatestPreview = Boolean(latestPlain);
                                    const overlayBase =
                                        'z-10 flex items-center justify-end gap-1.5 opacity-0 transition-opacity duration-150 pointer-events-none group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100';
                                    return (
                                        <div
                                            className={`relative shrink-0 overflow-visible w-[min(100%,13rem)] ${hasLatestPreview ? 'min-h-[2.75rem]' : ''}`}
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            {hasLatestPreview ? (
                                                <div className="w-full text-xs text-right transition-opacity duration-150 group-hover:opacity-0 group-hover:pointer-events-none group-focus-within:opacity-0">
                                                    <div className="text-gray-500">
                                                        <span className="font-medium text-gray-700">{task.latestFollowUp?.userName || '-'}</span>
                                                        <span className="mx-1 text-gray-400">·</span>
                                                        <span>
                                                            {task.latestFollowUp?.createdAt
                                                                ? formatDateTimeShort(task.latestFollowUp.createdAt)
                                                                : ''}
                                                        </span>
                                                    </div>
                                                    <p className="mt-0.5 text-gray-500 line-clamp-2 break-words">{latestPlain}</p>
                                                </div>
                                            ) : null}
                                            <div
                                                className={
                                                    hasLatestPreview
                                                        ? `absolute inset-0 overflow-visible ${overlayBase} bg-white`
                                                        : `absolute right-0 top-0 overflow-visible ${overlayBase}`
                                                }
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenFollowUp(task)}
                                                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-blue-100 bg-blue-50 px-2 py-1.5 text-xs font-medium leading-none text-blue-600 hover:bg-blue-100"
                                                    title={t('rdtask.page.addFollowUp') || ''}
                                                >
                                                    <MessageSquare size={12} className="shrink-0" />
                                                    <span>{t('rdtask.page.followUp')}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openConvertDialog(task)}
                                                    disabled={!!task.linkedRDTaskId}
                                                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-xs font-medium leading-none text-indigo-600 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    <Sparkles size={12} className="shrink-0" />
                                                    <span>{t('project.tasks.convert.button') || 'Convert To RDTask'}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleEditTask(task)}
                                                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-blue-200 bg-blue-50 px-2 py-1.5 text-xs font-medium leading-none text-blue-600 transition-colors hover:bg-blue-100"
                                                >
                                                    <Edit2 size={12} className="shrink-0" />
                                                    <span>{t('common.edit')}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => deleteTask(task.id)}
                                                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-medium leading-none text-red-600 transition-colors hover:bg-red-100"
                                                >
                                                    <Trash2 size={12} className="shrink-0" />
                                                    <span>{t('common.delete')}</span>
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>
                    ))
                )}
            </div>

            {/* Task Drawer */}
            <TaskDrawer
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ taskId: null, calendarReadonly: null, taskTab: null, taskEdit: null })}
                initialData={taskId === 'new' ? null : editingTask}
                onSave={handleSave}
                onDelete={deleteTask}
                members={members}
                mentionMembers={mentionMembersForTask}
                readOnly={isCalendarReadonly}
                initialEditMode={taskEdit}
                onClearTaskEditParam={() => updateParams({ taskEdit: null })}
                activeTab={taskTab}
                onTabChange={(tab) => updateParams({ taskTab: tab })}
                onFollowUpsMutated={() => void loadTasks()}
            />

            {convertTask && (
                <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/40" onClick={() => !converting && setConvertTask(null)} />
                    <div className="relative w-full max-w-lg rounded-xl bg-white border border-gray-200 shadow-2xl p-5">
                        <h3 className="text-lg font-semibold text-gray-900">
                            {t('project.tasks.convert.dialogTitle') || 'Convert To-Do to Task'}
                        </h3>
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('project.tasks.convert.selectCategory') || 'Task Type'} <span className="text-red-500">*</span>
                            </label>
                            <select
                                value={selectedCategory}
                                onChange={(e) => setSelectedCategory(e.target.value as typeof selectedCategory)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                            >
                                <option value="Product Demand">{t('rdtask.drawer.category.productDemand')}</option>
                                <option value="Issue">{t('rdtask.drawer.category.issue')}</option>
                                <option value="Dev Task">{t('rdtask.drawer.category.devTask')}</option>
                            </select>
                        </div>
                        <div className="mt-5 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setConvertTask(null)}
                                disabled={converting}
                                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={handleConvertToRDTask}
                                disabled={converting || !selectedCategory}
                                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
                            >
                                {converting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                                <span>{t('project.tasks.convert.confirm') || 'Create Task'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Dialogs — z above TaskDrawer (z-80) */}
            <ConfirmDialog
                {...dialogConfig}
                onCancel={closeDialog}
                overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
            />
        </div>
    );
};

export default ProjectDrawerTasks;
