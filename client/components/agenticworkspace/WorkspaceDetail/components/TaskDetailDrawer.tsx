import React, { useEffect, useState } from 'react';
import { Bot, Edit2, FileText, Info, Loader2 } from 'lucide-react';
import { AgenticWorkspaceTask } from '../../../../types';
import { api } from '../../../../services/api';
import { useNotification } from '../../../../contexts/useNotification';
import { useLanguage } from '../../../../contexts/useLanguage';
import { TASK_TYPE_BADGE } from '../../constants';
import StandardDrawer from '../../../uicontrols/StandardDrawer';

interface TaskDetailDrawerProps {
    isOpen: boolean;
    task: AgenticWorkspaceTask | null;
    workspaceId: string;
    onClose: () => void;
    onTaskUpdated?: (task: AgenticWorkspaceTask) => void;
    defaultEditing?: boolean;
}

const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({
    isOpen,
    task,
    workspaceId,
    onClose,
    onTaskUpdated,
    defaultEditing = false,
}) => {
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [editTitle, setEditTitle] = useState('');
    const [editInstruction, setEditInstruction] = useState('');
    const sectionTitleClassName = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2';
    const sectionIconWrapClassName = 'inline-flex h-6 w-6 items-center justify-center rounded-md border border-gray-200 bg-gray-100 text-gray-500';

    const isRdTask = task?.taskType === 'rdtask';
    const canEdit = !isRdTask && task?.taskType === 'general';

    useEffect(() => {
        if (task) {
            setEditTitle(task.title || '');
            setEditInstruction(task.instruction || '');
        }
        setIsEditing(false);
    }, [task]);

    useEffect(() => {
        if (!isOpen) return;
        if (!defaultEditing || !canEdit || !task) return;
        setEditTitle(task.title || '');
        setEditInstruction(task.instruction || '');
        setIsEditing(true);
    }, [isOpen, defaultEditing, canEdit, task]);

    const handleStartEdit = () => {
        if (task) {
            setEditTitle(task.title || '');
            setEditInstruction(task.instruction || '');
            setIsEditing(true);
        }
    };

    const handleCancelEdit = () => {
        if (task) {
            setEditTitle(task.title || '');
            setEditInstruction(task.instruction || '');
        }
        setIsEditing(false);
    };

    const handleSave = async () => {
        if (!task || !workspaceId) return;

        const title = editTitle.trim();
        if (!title) {
            showNotification(tr('agenticworkspace.taskDrawer.validation.titleRequired', 'Task title is required'), 'error');
            return;
        }

        setIsSaving(true);
        try {
            const updated = await api.updateAgenticTask(workspaceId, task.id, {
                title,
                instruction: editInstruction.trim() || undefined,
            });
            showNotification(tr('agenticworkspace.taskDetailDrawer.notification.updated', 'Task updated'), 'success');
            setIsEditing(false);
            onTaskUpdated?.(updated);
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.taskDetailDrawer.notification.updateFailed', 'Failed to update task'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleClose = () => {
        setIsEditing(false);
        onClose();
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={handleClose}
            title={isEditing
                ? tr('agenticworkspace.taskDetailDrawer.title.edit', 'Edit Task')
                : tr('agenticworkspace.taskDetailDrawer.title.detail', 'Task Detail')}
            subtitle={task?.id ? `ID: ${task.id}` : undefined}
            headerIcon={<Bot size={18} />}
            widthClass="md:w-[750px]"
            footerRightActions={
                isEditing
                    ? [
                        {
                            id: 'cancel',
                            label: tr('common.cancel', 'Cancel'),
                            onClick: handleCancelEdit,
                            variant: 'secondary',
                            disabled: isSaving,
                        },
                        {
                            id: 'save',
                            label: isSaving
                                ? tr('common.saving', 'Saving…')
                                : tr('agenticworkspace.taskDetailDrawer.action.saveChanges', 'Save Changes'),
                            onClick: handleSave,
                            variant: 'primary',
                            disabled: isSaving,
                        },
                    ]
                    : [
                        ...(canEdit
                            ? [
                                {
                                    id: 'edit',
                                    label: tr('common.edit', 'Edit'),
                                    onClick: handleStartEdit,
                                    variant: 'secondary' as const,
                                    icon: <Edit2 size={14} />,
                                },
                            ]
                            : []),
                        {
                            id: 'close',
                            label: tr('common.close', 'Close'),
                            onClick: handleClose,
                            variant: 'secondary' as const,
                        },
                    ]
            }
        >
            <div className="p-6 space-y-6">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-3">
                    <h3 className={sectionTitleClassName}>
                        <span className={sectionIconWrapClassName}>
                            <Info size={14} />
                        </span>
                        {tr('agenticworkspace.taskDetailDrawer.section.overview', 'Task Overview')}
                    </h3>
                    {isEditing ? (
                        <>
                            <div>
                                <label className="text-xs uppercase tracking-wide text-gray-500 font-medium mb-1 block">
                                    {tr('agenticworkspace.taskDrawer.field.title', 'Task Title')} <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={editTitle}
                                    onChange={(e) => setEditTitle(e.target.value)}
                                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                                    placeholder={tr('agenticworkspace.taskDrawer.field.title.placeholder', 'Task title')}
                                    disabled={isSaving}
                                />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                        {tr('agenticworkspace.taskDetailDrawer.field.type', 'Type')}
                                    </div>
                                    <div className="mt-1">
                                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TASK_TYPE_BADGE[task?.taskType || 'general'] || TASK_TYPE_BADGE.general}`}>
                                            {task?.taskType === 'rdtask' ? 'RD Task' : 'General'}
                                        </span>
                                    </div>
                                </div>
                                <div>
                                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                        {tr('agenticworkspace.taskDetailDrawer.field.status', 'Status')}
                                    </div>
                                    <div className="text-sm text-gray-800 mt-1">{task?.status || '—'}</div>
                                </div>
                                <div>
                                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                        {tr('agenticworkspace.taskDetailDrawer.field.runs', 'Runs')}
                                    </div>
                                    <div className="text-sm text-gray-800 mt-1">{task?.executionCount ?? 0}</div>
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
                            <div>
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                    {tr('agenticworkspace.taskDrawer.field.title', 'Task Title')}
                                </div>
                                <div className="text-sm text-gray-800 mt-1">{task?.title || '—'}</div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                        {tr('agenticworkspace.taskDetailDrawer.field.type', 'Type')}
                                    </div>
                                    <div className="mt-1">
                                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TASK_TYPE_BADGE[task?.taskType || 'general'] || TASK_TYPE_BADGE.general}`}>
                                            {task?.taskType === 'rdtask' ? 'RD Task' : 'General'}
                                        </span>
                                    </div>
                                </div>
                                <div>
                                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                        {tr('agenticworkspace.taskDetailDrawer.field.status', 'Status')}
                                    </div>
                                    <div className="text-sm text-gray-800 mt-1">{task?.status || '—'}</div>
                                </div>
                                <div>
                                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                        {tr('agenticworkspace.taskDetailDrawer.field.runs', 'Runs')}
                                    </div>
                                    <div className="text-sm text-gray-800 mt-1">{task?.executionCount ?? 0}</div>
                                </div>
                            </div>
                            {task?.rdTaskId || task?.rdTaskTitle ? (
                                <div>
                                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">
                                        {tr('agenticworkspace.taskDetailDrawer.field.linkedRdTask', 'Linked RD Task')}
                                    </div>
                                    <div className="text-sm text-gray-800 mt-1">
                                        {task?.rdTaskTitle || tr('agenticworkspace.taskDetailDrawer.value.untitledRdTask', 'Untitled RD Task')}
                                        {task?.rdTaskId ? ` (${task.rdTaskId})` : ''}
                                    </div>
                                </div>
                            ) : null}
                        </>
                    )}
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <h3 className={sectionTitleClassName}>
                        <span className={sectionIconWrapClassName}>
                            <FileText size={14} />
                        </span>
                        <span>
                            {tr('agenticworkspace.taskDetailDrawer.section.description', 'Task Description')}
                            {isEditing && !isRdTask ? (
                                <span className="text-gray-400 normal-case ml-1">
                                    ({tr('common.optional', 'optional')})
                                </span>
                            ) : null}
                        </span>
                    </h3>
                    {isEditing ? (
                        <textarea
                            value={editInstruction}
                            onChange={(e) => setEditInstruction(e.target.value)}
                            rows={8}
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none resize-y"
                            placeholder={tr('agenticworkspace.taskDrawer.field.instruction.placeholder', 'Task description/instruction...')}
                            disabled={isSaving}
                        />
                    ) : (
                        <div className="text-sm text-gray-700 whitespace-pre-wrap break-words min-h-[120px]">
                            {task?.instruction || tr('agenticworkspace.taskDetailDrawer.value.noDescription', 'No description provided.')}
                        </div>
                    )}
                </div>

                {isRdTask && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
                        {tr('agenticworkspace.taskDetailDrawer.notice.rdTaskReadonly', 'RD-linked tasks cannot be edited. Changes should be made in the source RD task.')}
                    </div>
                )}
            </div>
        </StandardDrawer>
    );
};

export default TaskDetailDrawer;
