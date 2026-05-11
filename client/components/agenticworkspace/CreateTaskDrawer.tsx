import React, { useState } from 'react';
import { FileText, GitBranch, Terminal } from 'lucide-react';
import { api } from '../../services/api';
import { AgenticWorkspaceGitRepo, AgenticWorkspaceTask } from '../../types';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface CreateTaskDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    workspaceId: string;
    gitRepos: AgenticWorkspaceGitRepo[];
    onCreated: (task: AgenticWorkspaceTask) => void;
}

const CreateTaskDrawer: React.FC<CreateTaskDrawerProps> = ({
    isOpen,
    onClose,
    workspaceId,
    gitRepos,
    onCreated,
}) => {
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    const [title, setTitle] = useState('');
    const [instruction, setInstruction] = useState('');
    const [saving, setSaving] = useState(false);
    const sectionTitleClassName = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2';
    const sectionIconWrapClassName = 'inline-flex h-6 w-6 items-center justify-center rounded-md border border-gray-200 bg-gray-100 text-gray-500';

    const handleClose = () => {
        setTitle('');
        setInstruction('');
        onClose();
    };

    const handleSave = async () => {
        if (!title.trim()) {
            showNotification(tr('agenticworkspace.taskDrawer.validation.titleRequired', 'Task title is required'), 'error');
            return;
        }
        setSaving(true);
        try {
            const task = await api.createAgenticTask(workspaceId, {
                title: title.trim(),
                instruction: instruction.trim() || undefined,
            });
            onCreated(task);
            showNotification(tr('agenticworkspace.taskDrawer.notification.created', 'Task created'), 'success');
            handleClose();
        } catch (e) {
            showNotification((e as Error).message || tr('agenticworkspace.taskDrawer.notification.createFailed', 'Failed to create task'), 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={handleClose}
            title={tr('agenticworkspace.taskDrawer.title.create', 'New Agentic Task')}
            subtitle={tr('agenticworkspace.taskDrawer.subtitle.create', 'Define a task to run in this workspace')}
            headerIcon={<Terminal size={20} />}
            widthClass="md:w-[600px]"
            footerRightActions={[
                { id: 'cancel', label: tr('common.cancel', 'Cancel'), onClick: handleClose, variant: 'secondary' },
                { id: 'save', label: saving ? tr('common.saving', 'Saving…') : tr('agenticworkspace.taskDrawer.action.create', 'Create Task'), onClick: handleSave, variant: 'primary', disabled: saving },
            ]}
        >
            <div className="p-6 space-y-6">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className={sectionTitleClassName}>
                        <span className={sectionIconWrapClassName}>
                            <FileText size={14} />
                        </span>
                        {tr('agenticworkspace.taskDrawer.section.taskConfig', 'Task Configuration')}
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {tr('agenticworkspace.taskDrawer.field.title', 'Task Title')} <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder={tr('agenticworkspace.taskDrawer.field.title.placeholder', 'e.g. Fix authentication bug')}
                            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                            autoFocus
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {tr('agenticworkspace.taskDrawer.field.instruction', 'Instruction')}
                        </label>
                        <textarea
                            value={instruction}
                            onChange={(e) => setInstruction(e.target.value)}
                            placeholder={tr('agenticworkspace.taskDrawer.field.instruction.placeholder', 'Describe what the AI coding agent should do…')}
                            rows={8}
                            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none"
                        />
                        <p className="mt-1 text-xs text-gray-400">
                            {tr('agenticworkspace.taskDrawer.field.instruction.hint', 'This instruction will be relayed to the CLI runtime along with the workspace git repos.')}
                        </p>
                    </div>
                </div>

                {gitRepos.length > 0 && (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-3">
                        <h3 className={sectionTitleClassName}>
                            <span className={sectionIconWrapClassName}>
                                <GitBranch size={14} />
                            </span>
                            {tr('agenticworkspace.taskDrawer.section.gitRepos', 'Git Repos')}
                        </h3>
                        <label className="block text-sm font-medium text-gray-500">
                            {tr('agenticworkspace.taskDrawer.field.gitRepos.source', 'From workspace product line')}
                        </label>
                        <div className="space-y-1">
                            {gitRepos.map((repo, i) => (
                                <div key={i} className="flex items-start gap-2 text-xs bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
                                    <span className="font-mono text-gray-600 break-all">{repo.git_repo}</span>
                                    {repo.description && (
                                        <span className="text-gray-400 shrink-0">— {repo.description}</span>
                                    )}
                                </div>
                            ))}
                        </div>
                        <p className="mt-1 text-xs text-gray-400">
                            {tr('agenticworkspace.taskDrawer.field.gitRepos.hint', 'These repos will be automatically pulled before execution.')}
                        </p>
                    </div>
                )}
            </div>
        </StandardDrawer>
    );
};

export default CreateTaskDrawer;
