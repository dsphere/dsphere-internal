import React from 'react';
import { AlignLeft, ArrowLeft, ChevronDown, Edit, GitBranch, Link as LinkIcon, Loader2, MessageSquare, MoreVertical, Paperclip, Plus, Rocket, Sparkles, Target, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

type TaskTab = 'details' | 'tickets' | 'followup' | 'attachments' | 'environments';

interface RDTaskDrawerHeaderProps {
    isDetailDrawer: boolean;
    isHeaderTitleEditing: boolean;
    setIsHeaderTitleEditing: (value: boolean) => void;
    headerTitleInputRef: React.RefObject<HTMLInputElement>;
    title: string;
    onTitleChange: (value: string) => void;
    onTitleBlur: () => void;
    onTitleKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
    category?: string;
    onCategoryChange?: (value: string) => void;
    projectName: string;
    showIteration: boolean;
    iterationName: string;
    isAutoSaving: boolean;
    isEditing: boolean;
    onCancelEdit: () => void;
    onEditClick: () => void;
    canDelete: boolean;
    canConvertToCustomerqa: boolean;
    isMoreActionsOpen: boolean;
    onToggleMoreActions: () => void;
    onConvertToCustomerqa: () => void;
    onDispatchRdtask: () => void;
    onDispatchWorkflow?: () => void;
    onDeleteClick: () => void;
    moreActionsRef: React.RefObject<HTMLDivElement>;
    onClose: () => void;
    activeTab: TaskTab;
    setActiveTab: (tab: TaskTab) => void;
    ticketCount: number;
    attachmentCount: number;
    canOpenFollowups: boolean;
    canDispatchRdtask?: boolean;
    isDispatchingRdtask?: boolean;
    hasCursorBranch?: boolean;
    cursorBranchName?: string;
    isOpeningCursor?: boolean;
    onOpenCursor?: () => void;
    canConvertIssueToProductDemand?: boolean;
    isConvertingIssueToProductDemand?: boolean;
    onConvertIssueToProductDemand: () => void;
    onCreateSubtask?: () => void;
}

const RDTaskDrawerHeader: React.FC<RDTaskDrawerHeaderProps> = ({
    isDetailDrawer,
    isHeaderTitleEditing,
    setIsHeaderTitleEditing,
    headerTitleInputRef,
    title,
    onTitleChange,
    onTitleBlur,
    onTitleKeyDown,
    category,
    onCategoryChange,
    projectName,
    showIteration,
    iterationName,
    isAutoSaving,
    isEditing,
    onCancelEdit,
    onEditClick,
    canDelete,
    canConvertToCustomerqa,
    isMoreActionsOpen,
    onToggleMoreActions,
    onConvertToCustomerqa,
    onDispatchRdtask,
    onDispatchWorkflow,
    onDeleteClick,
    moreActionsRef,
    onClose,
    activeTab,
    setActiveTab,
    ticketCount,
    attachmentCount,
    canOpenFollowups,
    canDispatchRdtask = false,
    isDispatchingRdtask = false,
    hasCursorBranch = false,
    cursorBranchName,
    isOpeningCursor = false,
    onOpenCursor,
    canConvertIssueToProductDemand = false,
    isConvertingIssueToProductDemand = false,
    onConvertIssueToProductDemand,
    onCreateSubtask
}) => {
    const { t } = useLanguage();
    const [isConvertActionsOpen, setIsConvertActionsOpen] = React.useState(false);
    const convertActionsRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        if (!isConvertActionsOpen) return;
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (convertActionsRef.current && !convertActionsRef.current.contains(target)) {
                setIsConvertActionsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isConvertActionsOpen]);

    return (
        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-blue-700">
            {isDetailDrawer ? (
                <div className="flex justify-between items-center">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 text-white hover:bg-white/20 rounded-lg transition-colors shrink-0"
                            title={t('rdtask.drawer.backToList')}
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-3">
                            {isHeaderTitleEditing ? (
                                <div
                                    className="flex items-center gap-2"
                                    onBlur={(e) => {
                                        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                                        onTitleBlur();
                                    }}
                                >
                                    {onCategoryChange && (
                                        <div className="relative shrink-0">
                                            <select
                                                value={category || 'Issue'}
                                                onChange={(e) => onCategoryChange(e.target.value)}
                                                className="h-9 pl-2 pr-7 py-0 border border-white/30 rounded bg-white/15 text-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-white/60 appearance-none"
                                            >
                                                <option value="Product Demand" className="text-gray-900">{t('rdtask.drawer.category.productDemand')}</option>
                                                <option value="Issue" className="text-gray-900">{t('rdtask.drawer.category.issue')}</option>
                                                <option value="Dev Task" className="text-gray-900">{t('rdtask.drawer.category.devTask')}</option>
                                            </select>
                                            <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/70 pointer-events-none" size={14} />
                                        </div>
                                    )}
                                    <input
                                        ref={headerTitleInputRef}
                                        type="text"
                                        value={title}
                                        onChange={(e) => onTitleChange(e.target.value)}
                                        onKeyDown={onTitleKeyDown}
                                        className="text-xl font-bold text-white bg-white/15 border border-white/30 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-white/60 min-w-[460px] w-[460px] max-w-[60vw]"
                                        placeholder={t('rdtask.drawer.taskTitlePlaceholder')}
                                    />
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setIsHeaderTitleEditing(true)}
                                    className="text-xl font-bold text-white hover:text-blue-100 transition-colors text-left"
                                    title={t('common.edit')}
                                >
                                    {title || t('rdtask.drawer.taskTitlePlaceholder')}
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-blue-100 mt-1">
                            <span>
                                {projectName}
                                {showIteration ? ` / ${iterationName}` : ''}
                            </span>
                            {isAutoSaving && (
                                <span className="inline-flex items-center gap-1">
                                    <Loader2 size={12} className="animate-spin" />
                                    {t('rdtask.drawer.saving')}
                                </span>
                            )}
                        </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0" ref={moreActionsRef}>
                        {isEditing ? (
                            <button
                                type="button"
                                onClick={onCancelEdit}
                                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-white/15 border border-white/30 rounded-lg hover:bg-white/25 transition-colors"
                            >
                                {t('common.close')}
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={onEditClick}
                                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-white/15 border border-white/30 rounded-lg hover:bg-white/25 transition-colors"
                            >
                                <Edit size={14} />
                                {t('common.edit')}
                            </button>
                        )}
                        {onCreateSubtask && (
                            <button
                                type="button"
                                onClick={onCreateSubtask}
                                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-white/15 border border-white/30 rounded-lg hover:bg-white/25 transition-colors"
                            >
                                <Plus size={14} />
                                {t('rdtask.drawer.createSubtask')}
                            </button>
                        )}
                        {canDispatchRdtask && !hasCursorBranch && onDispatchWorkflow && (
                            <button
                                type="button"
                                onClick={onDispatchWorkflow}
                                disabled={isDispatchingRdtask}
                                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-emerald-500/80 border border-emerald-400/50 rounded-lg hover:bg-emerald-500 transition-colors disabled:opacity-60"
                            >
                                {isDispatchingRdtask ? <Loader2 size={14} className="animate-spin" /> : <Target size={14} />}
                                {t('rdtask.drawer.dispatch.workflowBtn')}
                            </button>
                        )}
                        {canDispatchRdtask && hasCursorBranch && (
                            <div className="inline-flex items-center gap-1.5 flex-wrap">
                                {cursorBranchName && (
                                    <span className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-white/15 border border-white/30 rounded-lg whitespace-nowrap shrink-0" title={cursorBranchName}>
                                        <GitBranch size={14} className="shrink-0" />
                                        {cursorBranchName}
                                    </span>
                                )}
                                {onDispatchWorkflow && (
                                    <button
                                        type="button"
                                        onClick={onDispatchWorkflow}
                                        disabled={isDispatchingRdtask}
                                        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-emerald-500/80 border border-emerald-400/50 rounded-lg hover:bg-emerald-500 transition-colors disabled:opacity-60"
                                    >
                                        {isDispatchingRdtask ? <Loader2 size={14} className="animate-spin" /> : <Target size={14} />}
                                        {t('rdtask.drawer.dispatch.workflowBtn')}
                                    </button>
                                )}
                                {onOpenCursor && (
                                    <button
                                        type="button"
                                        onClick={onOpenCursor}
                                        disabled={isOpeningCursor}
                                        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-violet-500/80 border border-violet-400/50 rounded-lg hover:bg-violet-500 transition-colors disabled:opacity-60"
                                    >
                                        {isOpeningCursor ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                                        {t('rdtask.drawer.openCursor')}
                                    </button>
                                )}
                            </div>
                        )}
                        {(canConvertIssueToProductDemand || canConvertToCustomerqa) && (
                            <div className="relative" ref={convertActionsRef}>
                                <button
                                    type="button"
                                    onClick={() => setIsConvertActionsOpen((prev) => !prev)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-white/15 border border-white/30 rounded-lg hover:bg-white/25 transition-colors"
                                    title={t('rdtask.drawer.convertAction')}
                                >
                                    <Sparkles size={14} />
                                    {t('rdtask.drawer.convertAction')}
                                    <ChevronDown size={14} />
                                </button>
                                {isConvertActionsOpen && (
                                    <div className="absolute right-0 mt-2 w-56 bg-white rounded-lg shadow-xl border border-gray-200 py-1 z-10">
                                        {canConvertIssueToProductDemand && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsConvertActionsOpen(false);
                                                    onConvertIssueToProductDemand();
                                                }}
                                                disabled={isConvertingIssueToProductDemand}
                                                className="w-full text-left px-3 py-2 text-sm text-indigo-700 hover:bg-indigo-50 flex items-center gap-2 disabled:opacity-60"
                                            >
                                                {isConvertingIssueToProductDemand ? <Loader2 size={14} className="animate-spin" /> : <Target size={14} />}
                                                {t('rdtask.drawer.convertIssueToProductDemand')}
                                            </button>
                                        )}
                                        {canConvertToCustomerqa && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsConvertActionsOpen(false);
                                                    onConvertToCustomerqa();
                                                }}
                                                className="w-full text-left px-3 py-2 text-sm text-purple-700 hover:bg-purple-50 flex items-center gap-2"
                                            >
                                                <Sparkles size={14} />
                                                {t('rdtask.drawer.convertToCustomerqa')}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                        {canDelete && (
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={onToggleMoreActions}
                                    className="p-2 text-white hover:bg-white/20 rounded-full transition-colors"
                                    title={t('common.moreActions')}
                                >
                                    <MoreVertical size={20} />
                                </button>
                                {isMoreActionsOpen && (
                                    <div className="absolute right-0 mt-2 w-44 bg-white rounded-lg shadow-xl border border-gray-200 py-1 z-10">
                                        <button
                                            type="button"
                                            onClick={onDeleteClick}
                                            className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                                        >
                                            <Trash2 size={14} />
                                            {t('rdtask.drawer.delete')}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 text-white hover:bg-white/20 rounded-full transition-colors"
                        >
                            <X size={24} />
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-3">
                            <div className="bg-white/20 p-2 rounded-lg text-white">
                                <Target size={24} />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-white">{t('rdtask.drawer.newTask')}</h2>
                                <p className="text-xs text-blue-100">{projectName}</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 text-white hover:bg-white/20 rounded-full transition-colors"
                        >
                            <X size={24} />
                        </button>
                    </div>
                    <div className="flex gap-6 text-sm font-medium overflow-x-auto">
                        <button
                            type="button"
                            onClick={() => setActiveTab('details')}
                            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'details'
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                                }`}
                        >
                            <AlignLeft size={16} /> {t('rdtask.drawer.tab.details')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('tickets')}
                            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'tickets'
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                                }`}
                        >
                            <LinkIcon size={16} /> {t('rdtask.drawer.tab.tickets')}
                            {ticketCount > 0 && (
                                <span className="px-1.5 py-0.5 bg-white/20 text-white text-xs rounded-full">
                                    {ticketCount}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('attachments')}
                            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'attachments'
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                                }`}
                        >
                            <Paperclip size={16} /> {t('rdtask.drawer.tab.attachments')}
                            {attachmentCount > 0 && (
                                <span className="px-1.5 py-0.5 bg-white/20 text-white text-xs rounded-full">
                                    {attachmentCount}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('environments')}
                            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'environments'
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                                }`}
                        >
                            <Rocket size={16} /> {t('rdtask.drawer.tab.environments')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('followup')}
                            disabled={!canOpenFollowups}
                            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'followup'
                                ? 'border-white text-white'
                                : (!canOpenFollowups ? 'text-blue-100/70 cursor-not-allowed' : 'border-transparent text-blue-100 hover:text-white')
                                }`}
                            title={!canOpenFollowups ? t('rdtask.drawer.saveToEnableFollowups') : ''}
                        >
                            <MessageSquare size={16} /> {t('rdtask.drawer.tab.followups')}
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};

export default RDTaskDrawerHeader;
