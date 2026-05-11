import React, { useEffect, useMemo } from 'react';
import {
    ArrowLeft,
    BarChart3,
    ClipboardCheck,
    FileText,
    Loader2,
    Plus,
    Rocket,
    Sparkles,
    Target,
    Upload
} from 'lucide-react';
import type { ProductIteration, RDProject } from '../../../types';
import { useAuth } from '../../../contexts/useAuth';
import { canViewPageTab } from '../../../utils/accessControl';
import { RD_PROJECTS_TAB_KEY, type RdProjectsTabId } from '../../../constants/permissions';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import type { RDCodeReviewToolbarApi } from '../RDCodeReviewTab';
import { IterationDropdown } from './IterationDropdown';

export type RDTaskPageListTab = 'TASKS' | 'DASHBOARD' | 'WEEKLY_REPORT' | 'CODE_REVIEW';

export interface RDTaskPageCardShellProps {
    children: React.ReactNode;
    project?: RDProject | null;
    onBack?: () => void;
    listTab: RDTaskPageListTab;
    iterationFilter: string;
    iterations: ProductIteration[];
    updateParams: (updates: Record<string, string | null | undefined>) => void;
    t: (key: string) => string;
    localSearch: string;
    setLocalSearch: (value: string) => void;
    codeReviewSearch: string;
    setCodeReviewSearch: (value: string) => void;
    isGeneratingWeeklyReport: boolean;
    onGenerateWeeklyReport: () => void;
    onOpenAiModal: () => void;
    onAddTask: () => void;
    codeReviewToolbarApi: RDCodeReviewToolbarApi | null;
    tabsActions: React.ReactNode;
}

export const RDTaskPageCardShell: React.FC<RDTaskPageCardShellProps> = ({
    children,
    project,
    onBack,
    listTab,
    iterationFilter,
    iterations,
    updateParams,
    t,
    localSearch,
    setLocalSearch,
    codeReviewSearch,
    setCodeReviewSearch,
    isGeneratingWeeklyReport,
    onGenerateWeeklyReport,
    onOpenAiModal,
    onAddTask,
    codeReviewToolbarApi,
    tabsActions
}) => {
    const { user } = useAuth();
    const allowedRdTabs = useMemo(() => {
        const all: RdProjectsTabId[] = ['TASKS', 'DASHBOARD', 'WEEKLY_REPORT', 'CODE_REVIEW'];
        return all.filter((id) => canViewPageTab(user, RD_PROJECTS_TAB_KEY, id));
    }, [user]);

    useEffect(() => {
        if (!allowedRdTabs.length) return;
        if (!allowedRdTabs.includes(listTab as RdProjectsTabId) && allowedRdTabs[0]) {
            updateParams({ listTab: allowedRdTabs[0] });
        }
    }, [allowedRdTabs, listTab, updateParams]);

    const shellTab: RDTaskPageListTab = allowedRdTabs.includes(listTab as RdProjectsTabId)
        ? listTab
        : ((allowedRdTabs[0] as RDTaskPageListTab | undefined) ?? listTab);

    const tabs = useMemo(
        () =>
            [
                { id: 'TASKS' as const, label: t('rdtask.page.tab.tasks') || 'Tasks', icon: <Target size={14} />, accent: 'indigo' as const },
                { id: 'DASHBOARD' as const, label: t('rdtask.page.tab.dashboard') || 'Dashboard', icon: <BarChart3 size={14} />, accent: 'indigo' as const },
                { id: 'WEEKLY_REPORT' as const, label: t('rdtask.page.tab.weeklyReport') || 'Weekly Report', icon: <FileText size={14} />, accent: 'indigo' as const },
                { id: 'CODE_REVIEW' as const, label: t('rdproject.tab.codeReview') || 'Code Review', icon: <ClipboardCheck size={14} />, accent: 'indigo' as const }
            ].filter((tab) => allowedRdTabs.includes(tab.id)),
        [allowedRdTabs, t]
    );

    const showTabRow = allowedRdTabs.length > 1;

    return (
    <StandardCardList
        title={(
            <div className="flex items-center gap-2 min-w-0">
                <span className="shrink-0">{project?.name || t('sidebar.rdProjects') || 'R&D Workspace'}</span>
                {shellTab !== 'CODE_REVIEW' ? (
                    <>
                        <span className="text-gray-400 font-normal shrink-0">/</span>
                        <IterationDropdown
                            value={iterationFilter}
                            iterations={iterations}
                            onChange={(v) => updateParams({ iteration: v, page: '1' })}
                            t={t}
                        />
                    </>
                ) : null}
            </div>
        )}
        subtitle={t('rdtask.page.subtitle')}
        titleIcon={(
            <>
                {onBack && (
                    <button
                        type="button"
                        onClick={onBack}
                        className="p-1.5 -ml-1 hover:bg-white/70 rounded-full transition-colors text-gray-500"
                    >
                        <ArrowLeft size={18} />
                    </button>
                )}
                <Rocket className="text-blue-600" size={20} />
            </>
        )}
        searchPlaceholder={
            shellTab === 'TASKS'
                ? t('rdtask.page.search')
                : shellTab === 'CODE_REVIEW'
                    ? (t('rdproject.codeReview.search') || 'Search code reviews...')
                    : undefined
        }
        searchValue={shellTab === 'TASKS' ? localSearch : shellTab === 'CODE_REVIEW' ? codeReviewSearch : undefined}
        onSearchChange={shellTab === 'TASKS' ? setLocalSearch : shellTab === 'CODE_REVIEW' ? setCodeReviewSearch : undefined}
        onSearchClear={
            shellTab === 'TASKS'
                ? (() => setLocalSearch(''))
                : shellTab === 'CODE_REVIEW'
                    ? (() => setCodeReviewSearch(''))
                    : undefined
        }
        headerActions={(
            <>
                {shellTab === 'WEEKLY_REPORT' && (
                    <button
                        type="button"
                        disabled={isGeneratingWeeklyReport}
                        onClick={() => {
                            void onGenerateWeeklyReport();
                        }}
                        className={STANDARD_CARD_LIST_STYLES.headerActionButtonSecondary}
                    >
                        {isGeneratingWeeklyReport ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
                        {t('rdtask.page.weeklyReport.generate')}
                    </button>
                )}
                {shellTab === 'TASKS' && (
                    <button
                        type="button"
                        onClick={() => onOpenAiModal()}
                        className={STANDARD_CARD_LIST_STYLES.headerActionButtonSecondary}
                    >
                        <Sparkles size={16} /> {t('rdtask.ai.createTask')}
                    </button>
                )}
                {shellTab === 'TASKS' && (
                    <button
                        type="button"
                        onClick={() => onAddTask()}
                        className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                    >
                        <Plus size={18} /> {t('rdtask.page.addTask')}
                    </button>
                )}
                {shellTab === 'CODE_REVIEW' && (
                    <>
                        <button
                            type="button"
                            onClick={() => codeReviewToolbarApi?.refresh()}
                            disabled={codeReviewToolbarApi?.isOptionsLoading}
                            className="flex items-center gap-2 px-3 py-2 bg-white text-gray-700 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                            title={t('common.refresh') || 'Refresh'}
                        >
                            {codeReviewToolbarApi?.isOptionsLoading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                            {t('common.refresh') || 'Refresh'}
                        </button>
                        <button
                            type="button"
                            onClick={() => codeReviewToolbarApi?.openNewReview()}
                            className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                        >
                            <Plus size={18} /> {t('rdproject.codeReview.new') || 'New Review'}
                        </button>
                    </>
                )}
            </>
        )}
        tabs={showTabRow ? tabs : []}
        activeTab={shellTab}
        onTabChange={(tabId) => updateParams({ listTab: tabId })}
        tabsActions={tabsActions}
    >
        {children}
    </StandardCardList>
    );
};
