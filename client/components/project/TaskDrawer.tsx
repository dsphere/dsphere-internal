import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Save, Calendar, Star, MessageSquare, Trash2, Edit2, Loader2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import DatePicker from '../uicontrols/DatePicker';
import MemberSingleSelect, { type Member } from '../uicontrols/MemberSingleSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import TodoFollowUpComposer, {
    type TodoFollowUpComposerMode,
    type TodoFollowUpComposerHandle
} from '../uicontrols/TodoFollowUpComposer';
import ConfirmDialog, { CONFIRM_DIALOG_OVERLAY_CLASSNAME } from '../uicontrols/ConfirmDialog';
import { StandardDrawerReadOnlyField } from '../uicontrols/StandardDrawer';
import { useDialog } from '../../hooks/useDialog';
import { api } from '../../services/api';
import type { TodoFollowUp } from '../../types';
import { formatDateForDisplay, formatDateTimeShort } from '../../utils/dateDisplay';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';

const FOLLOWUP_INPUT_MODE_KEY = 'dsphere_sales_todo_followup_input_mode';

function readInitialFollowUpInputMode(): TodoFollowUpComposerMode {
    try {
        return localStorage.getItem(FOLLOWUP_INPUT_MODE_KEY) === 'rich' ? 'rich' : 'simple';
    } catch {
        return 'simple';
    }
}

/** Same pattern as `RDTaskReadonlyDetails` / StandardDrawer readonly sections */
const ReadonlySectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{children}</div>
);

function isRichFollowUpContentEmpty(html: string): boolean {
    const text = String(html || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return !text;
}

export type SalesTodoDrawerTab = 'details' | 'followup';

interface TaskDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: {
        id?: string;
        title?: string;
        description?: string;
        dueDate?: string;
        assignedTo?: string;
        assignedToName?: string;
        isImportant?: boolean;
    } | null;
    onSave: (data: Record<string, unknown>) => Promise<void>;
    /** Delete existing todo (confirm in parent). Only for saved tasks. */
    onDelete?: (id: string) => void;
    members: Member[];
    /** @mention list; defaults to `members` when omitted (e.g. project-scoped directory subset). */
    mentionMembers?: Member[];
    readOnly?: boolean;
    /** When true and task is saved, drawer opens in task edit form (not read-only details). */
    initialEditMode?: boolean;
    /** Clear URL/edit intent after save or cancel (e.g. drop `taskEdit` query param). */
    onClearTaskEditParam?: () => void;
    activeTab?: SalesTodoDrawerTab;
    onTabChange?: (tab: SalesTodoDrawerTab) => void;
    onFollowUpsMutated?: () => void;
}

const TaskDrawer: React.FC<TaskDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave,
    onDelete,
    members,
    mentionMembers: mentionMembersProp,
    readOnly = false,
    initialEditMode = false,
    onClearTaskEditParam,
    activeTab = 'details',
    onTabChange: _onTabChange,
    onFollowUpsMutated
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [isSaving, setIsSaving] = useState(false);
    const [formData, setFormData] = useState({
        title: '',
        description: '',
        dueDate: '',
        assignedTo: '',
        isImportant: false
    });

    const [followUps, setFollowUps] = useState<TodoFollowUp[]>([]);
    const [loadingFollowUps, setLoadingFollowUps] = useState(false);
    const [newFollowUpContent, setNewFollowUpContent] = useState('');
    const [followUpInputMode, setFollowUpInputMode] = useState<TodoFollowUpComposerMode>(readInitialFollowUpInputMode);
    const [savingFollowUp, setSavingFollowUp] = useState(false);
    const [editingFollowUp, setEditingFollowUp] = useState<TodoFollowUp | null>(null);
    const [editFollowUpContent, setEditFollowUpContent] = useState('');
    const [isEditingTask, setIsEditingTask] = useState(false);

    const mentionMembersResolved = mentionMembersProp ?? members;

    const todoId = initialData?.id ? String(initialData.id) : '';
    const hasSavedTodo = Boolean(todoId);
    const followColumnRef = useRef<HTMLDivElement | null>(null);
    const newFollowUpComposerRef = useRef<TodoFollowUpComposerHandle | null>(null);

    /** Match `RDTaskDrawer` detail mode: full width from main sidebar (same key as Layout). */
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
        try {
            return localStorage.getItem('dsphere_sidebar_collapsed') === 'true';
        } catch {
            return false;
        }
    });

    useEffect(() => {
        const syncSidebarStateFromStorage = () => {
            try {
                setIsSidebarCollapsed(localStorage.getItem('dsphere_sidebar_collapsed') === 'true');
            } catch {
                setIsSidebarCollapsed(false);
            }
        };

        const handleSidebarStateChange = (event: Event) => {
            const detail = (event as CustomEvent<{ collapsed?: boolean }>).detail;
            if (typeof detail?.collapsed === 'boolean') {
                setIsSidebarCollapsed(detail.collapsed);
            } else {
                syncSidebarStateFromStorage();
            }
        };

        window.addEventListener('storage', syncSidebarStateFromStorage);
        window.addEventListener('dsphere:sidebar-collapsed-changed', handleSidebarStateChange as EventListener);

        return () => {
            window.removeEventListener('storage', syncSidebarStateFromStorage);
            window.removeEventListener('dsphere:sidebar-collapsed-changed', handleSidebarStateChange as EventListener);
        };
    }, []);

    const loadFollowUps = useCallback(async () => {
        if (!todoId) return;
        try {
            setLoadingFollowUps(true);
            const list = await api.getTodoFollowUps(todoId);
            setFollowUps(Array.isArray(list) ? list : []);
        } catch (e) {
            console.error('Failed to load todo follow-ups', e);
            setFollowUps([]);
        } finally {
            setLoadingFollowUps(false);
        }
    }, [todoId]);

    useEffect(() => {
        if (isOpen && initialData) {
            setFormData({
                title: initialData.title || '',
                description: initialData.description || '',
                dueDate: initialData.dueDate || '',
                assignedTo: initialData.assignedTo || '',
                isImportant: initialData.isImportant || false
            });
        } else if (isOpen && !initialData) {
            setFormData({
                title: '',
                description: '',
                dueDate: '',
                assignedTo: '',
                isImportant: false
            });
        }
    }, [isOpen, initialData]);

    useEffect(() => {
        if (!isOpen || !todoId) return;
        void loadFollowUps();
    }, [isOpen, todoId, loadFollowUps]);

    useEffect(() => {
        if (!isOpen || !hasSavedTodo || activeTab !== 'followup' || readOnly) return;
        if (loadingFollowUps) return;
        followColumnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const focusTid = window.setTimeout(() => {
            newFollowUpComposerRef.current?.focus();
        }, 100);
        return () => window.clearTimeout(focusTid);
    }, [isOpen, hasSavedTodo, activeTab, readOnly, loadingFollowUps]);

    useEffect(() => {
        if (isOpen && hasSavedTodo) {
            setIsEditingTask(Boolean(initialEditMode));
        }
    }, [isOpen, hasSavedTodo, initialData?.id, initialEditMode]);

    useEffect(() => {
        try {
            localStorage.setItem(FOLLOWUP_INPUT_MODE_KEY, followUpInputMode);
        } catch {
            /* ignore */
        }
    }, [followUpInputMode]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    const handleSubmit = async () => {
        if (readOnly) return;
        if (!formData.title.trim()) {
            return;
        }

        setIsSaving(true);
        try {
            await onSave(formData);
            if (hasSavedTodo) {
                setIsEditingTask(false);
                onClearTaskEditParam?.();
            } else {
                onClose();
            }
        } catch (error) {
            console.error('Failed to save task:', error);
        } finally {
            setIsSaving(false);
        }
    };

    const cancelTaskEdit = () => {
        if (!initialData) return;
        setFormData({
            title: initialData.title || '',
            description: initialData.description || '',
            dueDate: initialData.dueDate || '',
            assignedTo: initialData.assignedTo || '',
            isImportant: initialData.isImportant || false
        });
        setIsEditingTask(false);
        onClearTaskEditParam?.();
    };

    const assigneeDisplayName = useMemo(() => {
        const id = formData.assignedTo;
        const fallback = initialData?.assignedToName?.trim() || '';
        if (!id) return fallback;
        const m = members.find((x) => String(x.id) === String(id));
        return m?.name || fallback;
    }, [formData.assignedTo, members, initialData?.assignedToName]);

    const handleCreateFollowUp = async () => {
        if (readOnly || !todoId) return;
        if (isRichFollowUpContentEmpty(newFollowUpContent)) return;
        setSavingFollowUp(true);
        try {
            await api.createTodoFollowUp(todoId, newFollowUpContent);
            setNewFollowUpContent('');
            await loadFollowUps();
            onFollowUpsMutated?.();
        } catch (e) {
            console.error(e);
        } finally {
            setSavingFollowUp(false);
        }
    };

    const startEditFollowUp = (fu: TodoFollowUp) => {
        setEditingFollowUp(fu);
        setEditFollowUpContent(fu.content || '');
    };

    const handleSaveEditFollowUp = async () => {
        if (readOnly || !editingFollowUp) return;
        if (isRichFollowUpContentEmpty(editFollowUpContent)) return;
        setSavingFollowUp(true);
        try {
            await api.updateTodoFollowUp(editingFollowUp.id, editFollowUpContent);
            setEditingFollowUp(null);
            setEditFollowUpContent('');
            await loadFollowUps();
            onFollowUpsMutated?.();
        } catch (e) {
            console.error(e);
        } finally {
            setSavingFollowUp(false);
        }
    };

    const handleDeleteFollowUp = (fu: TodoFollowUp) => {
        showDialog(
            t('common.confirm') || 'Confirm',
            t('rdtask.drawer.followup.deleteConfirm') || 'Delete this follow-up?',
            'danger',
            async () => {
                try {
                    await api.deleteTodoFollowUp(fu.id);
                    await loadFollowUps();
                    onFollowUpsMutated?.();
                    if (editingFollowUp?.id === fu.id) {
                        setEditingFollowUp(null);
                        setEditFollowUpContent('');
                    }
                } catch (e) {
                    console.error(e);
                } finally {
                    closeDialog();
                }
            }
        );
    };

    if (!isOpen) return null;

    return createPortal(
        <>
            <div
                className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[70] transition-opacity"
                onClick={onClose}
                aria-hidden
            />

            <div
                className={
                    hasSavedTodo
                        ? `fixed inset-y-0 top-0 left-0 ${isSidebarCollapsed ? 'md:left-20' : 'md:left-64'} right-0 w-auto bg-white shadow-2xl z-[80] flex flex-col transform transition-transform animate-slide-in`
                        : 'fixed top-0 bottom-0 right-0 MiddleDrawerWidth bg-white shadow-2xl z-[80] flex flex-col transform transition-transform animate-slide-in'
                }
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-blue-700">
                    <div className="flex justify-between items-center gap-3">
                        {hasSavedTodo ? (
                            <>
                                <h2
                                    className="text-xl font-bold text-white truncate min-w-0 flex-1 pr-2"
                                    title={formData.title || undefined}
                                >
                                    {formData.title?.trim() ? formData.title : '—'}
                                </h2>
                                <div className="flex items-center gap-2 shrink-0">
                                    {!readOnly && (
                                        <>
                                            {isEditingTask ? (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={cancelTaskEdit}
                                                        disabled={isSaving}
                                                        className="px-3 py-1.5 text-sm font-medium text-white border border-white/40 rounded-lg hover:bg-white/10 transition-colors disabled:opacity-50"
                                                    >
                                                        {t('common.cancel')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleSubmit()}
                                                        disabled={isSaving || !formData.title.trim()}
                                                        className="px-3 py-1.5 text-sm font-medium text-blue-700 bg-white rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                                                    >
                                                        {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                                        {isSaving ? t('common.saving') : t('common.save')}
                                                    </button>
                                                </>
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => setIsEditingTask(true)}
                                                        className="px-3 py-1.5 text-sm font-medium text-white border border-white/40 rounded-lg hover:bg-white/10 transition-colors inline-flex items-center gap-1.5"
                                                    >
                                                        <Edit2 size={14} />
                                                        {t('common.edit')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => onDelete?.(todoId)}
                                                        className="px-3 py-1.5 text-sm font-medium text-white border border-red-300/60 rounded-lg hover:bg-red-500/30 transition-colors inline-flex items-center gap-1.5"
                                                    >
                                                        <Trash2 size={14} />
                                                        {t('common.delete')}
                                                    </button>
                                                </>
                                            )}
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="p-2 text-white hover:bg-white/20 rounded-full transition-colors"
                                        aria-label={t('common.close') || 'Close'}
                                    >
                                        <X size={22} />
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="min-w-0 flex-1">
                                    <h2 className="text-xl font-bold text-white">{t('project.tasks.new')}</h2>
                                    <p className="text-sm text-blue-100 mt-1">{t('project.tasks.newDescription')}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="p-2 text-white hover:bg-white/20 rounded-full transition-colors shrink-0"
                                    aria-label={t('common.close') || 'Close'}
                                >
                                    <X size={24} />
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {!hasSavedTodo ? (
                    <>
                        <div className="flex-1 overflow-hidden bg-gray-50/50 p-6">
                            <div className="h-full overflow-y-auto bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-6">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('project.tasks.form.title')} <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.title}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                        placeholder={t('project.tasks.placeholder.title')}
                                        autoFocus
                                        disabled={readOnly}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('project.tasks.form.description')}
                                    </label>
                                    <RichTextEditor
                                        value={formData.description}
                                        onChange={(value) => {
                                            if (readOnly) return;
                                            setFormData((prev) => ({ ...prev, description: value }));
                                        }}
                                        placeholder={t('project.tasks.placeholder.description')}
                                        className="min-h-[220px]"
                                    />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">
                                            <Calendar size={14} className="inline mr-1" />
                                            {t('project.tasks.form.dueDate')}
                                        </label>
                                        <DatePicker
                                            value={formData.dueDate}
                                            onChange={(date) => {
                                                if (readOnly) return;
                                                setFormData((prev) => ({ ...prev, dueDate: date }));
                                            }}
                                            placeholder={t('project.tasks.placeholder.dueDate')}
                                        />
                                    </div>

                                    <div>
                                        <MemberSingleSelect
                                            members={members}
                                            selectedId={formData.assignedTo}
                                            onChange={(id) => {
                                                if (readOnly) return;
                                                setFormData((prev) => ({ ...prev, assignedTo: id as string }));
                                            }}
                                            label={t('project.tasks.form.assignedTo')}
                                            placeholder={t('project.tasks.placeholder.assignedTo')}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={formData.isImportant}
                                            onChange={(e) => setFormData((prev) => ({ ...prev, isImportant: e.target.checked }))}
                                            className="w-4 h-4 text-yellow-600 border-gray-300 rounded focus:ring-yellow-500"
                                            disabled={readOnly}
                                        />
                                        <Star size={16} className={formData.isImportant ? 'fill-yellow-500 text-yellow-500' : 'text-gray-400'} />
                                        <span className="text-sm font-medium text-gray-700">{t('project.tasks.form.markImportant')}</span>
                                    </label>
                                </div>
                            </div>
                        </div>

                        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={isSaving}
                                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
                            >
                                {t('common.cancel')}
                            </button>
                            {!readOnly && (
                                <button
                                    type="button"
                                    onClick={handleSubmit}
                                    disabled={isSaving || !formData.title.trim()}
                                    className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    <Save size={16} />
                                    {isSaving ? t('common.saving') : t('common.save')}
                                </button>
                            )}
                        </div>
                    </>
                ) : (
                    <>
                        {/* Match `RDTaskDrawerBody` detail layout: `p-6 bg-gray-50` + `xl:grid-cols-5` (3+2) */}
                        <div className="flex-1 overflow-hidden p-6 bg-gray-50 min-h-0">
                            <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 h-full min-h-0">
                                <div className="xl:col-span-3 h-full flex flex-col overflow-hidden min-h-0">
                                    <div className="flex flex-col h-full min-h-0 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                                        {readOnly || !isEditingTask ? (
                                            <div className="flex-1 min-h-0 overflow-y-auto bg-gray-50 p-4 space-y-6">
                                                <div>
                                                    <ReadonlySectionLabel>{t('project.tasks.form.title')}</ReadonlySectionLabel>
                                                    <div className="mt-1 text-sm text-gray-900 leading-6 whitespace-pre-wrap">
                                                        {formData.title?.trim() ? formData.title : '—'}
                                                    </div>
                                                </div>
                                                <div>
                                                    <ReadonlySectionLabel>{t('project.tasks.form.description')}</ReadonlySectionLabel>
                                                    {!isRichFollowUpContentEmpty(formData.description || '') ? (
                                                        <div
                                                            className="mt-1 text-sm text-gray-900 leading-6 prose prose-sm max-w-none [&_p]:my-1 [&_img]:max-w-full"
                                                            dangerouslySetInnerHTML={{ __html: formData.description || '' }}
                                                        />
                                                    ) : (
                                                        <div className="mt-1 text-sm text-gray-400">—</div>
                                                    )}
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
                                                    <StandardDrawerReadOnlyField
                                                        label={t('project.tasks.form.dueDate')}
                                                        value={formData.dueDate ? formatDateForDisplay(formData.dueDate) : ''}
                                                    />
                                                    <StandardDrawerReadOnlyField
                                                        label={t('project.tasks.form.assignedTo')}
                                                        value={assigneeDisplayName}
                                                    />
                                                    <StandardDrawerReadOnlyField
                                                        label={t('project.tasks.form.markImportant')}
                                                        value={formData.isImportant ? t('common.yes') : t('common.no')}
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="flex-1 min-h-0 overflow-y-auto bg-gray-50 p-4 space-y-6">
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                                        {t('project.tasks.form.title')} <span className="text-red-500">*</span>
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={formData.title}
                                                        onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                                        placeholder={t('project.tasks.placeholder.title')}
                                                    />
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                                        {t('project.tasks.form.description')}
                                                    </label>
                                                    <RichTextEditor
                                                        value={formData.description}
                                                        onChange={(value) => setFormData((prev) => ({ ...prev, description: value }))}
                                                        placeholder={t('project.tasks.placeholder.description')}
                                                        className="min-h-[180px]"
                                                    />
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-2">
                                                            <Calendar size={14} className="inline mr-1" />
                                                            {t('project.tasks.form.dueDate')}
                                                        </label>
                                                        <DatePicker
                                                            value={formData.dueDate}
                                                            onChange={(date) => setFormData((prev) => ({ ...prev, dueDate: date }))}
                                                            placeholder={t('project.tasks.placeholder.dueDate')}
                                                        />
                                                    </div>

                                                    <div>
                                                        <MemberSingleSelect
                                                            members={members}
                                                            selectedId={formData.assignedTo}
                                                            onChange={(id) => setFormData((prev) => ({ ...prev, assignedTo: id as string }))}
                                                            label={t('project.tasks.form.assignedTo')}
                                                            placeholder={t('project.tasks.placeholder.assignedTo')}
                                                        />
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className="flex items-center gap-2 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={formData.isImportant}
                                                            onChange={(e) => setFormData((prev) => ({ ...prev, isImportant: e.target.checked }))}
                                                            className="w-4 h-4 text-yellow-600 border-gray-300 rounded focus:ring-yellow-500"
                                                        />
                                                        <Star size={16} className={formData.isImportant ? 'fill-yellow-500 text-yellow-500' : 'text-gray-400'} />
                                                        <span className="text-sm font-medium text-gray-700">{t('project.tasks.form.markImportant')}</span>
                                                    </label>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                    <div
                                        ref={followColumnRef}
                                        className="xl:col-span-2 h-full bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col overflow-hidden min-h-0"
                                    >
                                        <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 shrink-0">
                                            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                                                <MessageSquare size={16} className="text-blue-600 shrink-0" />
                                                {t('rdtask.drawer.tab.followups')}
                                            </h3>
                                        </div>
                                        <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-3 bg-gray-50">
                                            {loadingFollowUps ? (
                                                <div className="flex justify-center py-12 text-gray-500">
                                                    <Loader2 className="animate-spin" size={24} />
                                                </div>
                                            ) : followUps.length === 0 ? (
                                                <p className="text-sm text-gray-500 text-center py-8">
                                                    {t('rdtask.drawer.followup.noFollowups')}
                                                </p>
                                            ) : (
                                                <ul className="space-y-2">
                                                    {followUps.map((fu) => {
                                                        const canEditFu =
                                                            !readOnly &&
                                                            (String(user?.id) === String(fu.userId) || user?.role === 'Admin');
                                                        const fuAvatarUrl = getPrivateAvatarProxyUrl(fu.userAvatar);
                                                        const fuName = fu.userName || t('rdtask.drawer.followup.unknownUser');
                                                        const fuInitials = fuName.slice(0, 2).toUpperCase();
                                                        return (
                                                            <li
                                                                key={fu.id}
                                                                className="bg-white p-3 rounded-lg shadow-sm border border-gray-100 group"
                                                            >
                                                                {editingFollowUp?.id === fu.id ? (
                                                                    <TodoFollowUpComposer
                                                                        valueHtml={editFollowUpContent}
                                                                        onChangeHtml={(v) => !readOnly && setEditFollowUpContent(v)}
                                                                        mode={followUpInputMode}
                                                                        onModeChange={setFollowUpInputMode}
                                                                        mentionMembers={mentionMembersResolved}
                                                                        disabled={readOnly}
                                                                        saving={savingFollowUp}
                                                                        variant="edit"
                                                                        onSubmit={() => void handleSaveEditFollowUp()}
                                                                        onCancel={() => {
                                                                            setEditingFollowUp(null);
                                                                            setEditFollowUpContent('');
                                                                        }}
                                                                    />
                                                                ) : (
                                                                    <>
                                                                        <div className="flex items-start gap-2">
                                                                            {fuAvatarUrl && fuAvatarUrl.length > 10 ? (
                                                                                <img
                                                                                    src={fuAvatarUrl}
                                                                                    alt=""
                                                                                    className="w-8 h-8 rounded-full object-cover border border-gray-100 shrink-0 mt-0.5"
                                                                                />
                                                                            ) : (
                                                                                <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 text-xs font-bold shrink-0 mt-0.5">
                                                                                    {fuInitials}
                                                                                </div>
                                                                            )}
                                                                            <div className="min-w-0 flex-1 space-y-1">
                                                                                <div className="flex items-start justify-between gap-2">
                                                                                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                                                                        <span className="text-sm font-medium text-gray-900">{fuName}</span>
                                                                                        <span className="text-xs text-gray-500 whitespace-nowrap">
                                                                                            {fu.createdAt ? formatDateTimeShort(fu.createdAt) : ''}
                                                                                        </span>
                                                                                    </div>
                                                                                    {canEditFu && (
                                                                                        <div className="flex shrink-0 gap-0.5">
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => startEditFollowUp(fu)}
                                                                                                className="text-gray-400 hover:text-blue-600 opacity-0 group-hover:opacity-100 transition-all p-1"
                                                                                                title={t('common.edit')}
                                                                                            >
                                                                                                <Edit2 size={14} />
                                                                                            </button>
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => handleDeleteFollowUp(fu)}
                                                                                                className="text-gray-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-all p-1"
                                                                                                title={t('common.delete')}
                                                                                            >
                                                                                                <Trash2 size={14} />
                                                                                            </button>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                                <div
                                                                                    className="min-w-0 max-w-full break-words text-sm leading-relaxed text-gray-700 [overflow-wrap:anywhere] prose prose-sm max-w-none [&_p]:m-0 [&_p:first-child]:mt-0 [&_img]:max-w-full [&_.fu-mention]:font-medium"
                                                                                    dangerouslySetInnerHTML={{ __html: fu.content || '' }}
                                                                                />
                                                                            </div>
                                                                        </div>
                                                                    </>
                                                                )}
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            )}
                                        </div>

                                        {!readOnly && (
                                            <div className="shrink-0 border-t border-gray-200 p-4 bg-white shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.06)]">
                                                <TodoFollowUpComposer
                                                    ref={newFollowUpComposerRef}
                                                    valueHtml={newFollowUpContent}
                                                    onChangeHtml={setNewFollowUpContent}
                                                    mode={followUpInputMode}
                                                    onModeChange={setFollowUpInputMode}
                                                    mentionMembers={mentionMembersResolved}
                                                    saving={savingFollowUp}
                                                    variant="new"
                                                    onSubmit={() => void handleCreateFollowUp()}
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                    </>
                )}
            </div>
            <ConfirmDialog
                {...dialogConfig}
                onCancel={closeDialog}
                overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
            />
        </>,
        document.body
    );
};

export default TaskDrawer;
