import React, { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Bot, Edit, FileText, Plus, Search, Terminal, X } from 'lucide-react';
import { api } from '../../services/api';
import { AgenticWorkspace } from '../../types';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import StandardMainPage from '../uicontrols/StandardMainPage';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import WorkspaceList from './WorkspaceList';
import CreateWorkspaceDrawer from './CreateWorkspaceDrawer';

type PageTab = 'CATALOG' | 'DETAIL' | 'TASKS';
type DetailToolbarAction = 'EDIT' | 'LINK_RD_TASK' | 'ADD_TASK' | 'START_SELECTED_TASKS';

const AgenticWorkspacePage: React.FC = () => {
    const { workspaceId } = useParams<{ workspaceId: string }>();
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { showNotification } = useNotification();
    const { t } = useLanguage();

    const [workspaces, setWorkspaces] = useState<AgenticWorkspace[]>([]);
    const [loading, setLoading] = useState(true);
    const [createOpen, setCreateOpen] = useState(false);

    const loadWorkspaces = useCallback(async () => {
        try {
            const list = await api.listAgenticWorkspaces();
            setWorkspaces(list || []);
        } catch (e) {
            showNotification(t('agenticworkspace.notification.loadFailed'), 'error');
        } finally {
            setLoading(false);
        }
    }, [showNotification]);

    useEffect(() => {
        void loadWorkspaces();
    }, [loadWorkspaces]);

    useEffect(() => {
        const shouldRefresh = String(searchParams.get('awRefresh') || '').trim() === '1';
        if (!shouldRefresh) return;
        void (async () => {
            await loadWorkspaces();
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.delete('awRefresh');
                return next;
            }, { replace: true });
        })();
    }, [searchParams, setSearchParams, loadWorkspaces]);

    const handleCreated = (ws: AgenticWorkspace) => {
        setWorkspaces((prev) => [ws, ...prev]);
        navigate(`/agentic-workspace/${ws.id}?tab=TASKS`);
    };

    const hasDetail = !!workspaceId;
    const selectedWorkspace = workspaceId ? workspaces.find((ws) => ws.id === workspaceId) : null;
    const isRdTaskWorkspace = selectedWorkspace?.workspaceType === 'rdtask';
    const isExecutionDetailRoute = location.pathname.includes('/executions/');
    const isTaskDetailRoute = location.pathname.includes('/tasks/');
    const activeTabFromUrl = String(searchParams.get('tab') || '').toUpperCase();
    const activeTab: PageTab = isExecutionDetailRoute
        ? 'TASKS'
        : isTaskDetailRoute
        ? 'TASKS'
        : activeTabFromUrl === 'RUNTIME'
        ? 'DETAIL'
        : activeTabFromUrl === 'DETAIL'
        || activeTabFromUrl === 'TASKS'
        ? (activeTabFromUrl as PageTab)
        : 'CATALOG';
    const effectiveActiveTab: PageTab = hasDetail ? activeTab : 'CATALOG';
    const selectedTasksCount = Math.max(0, Number(searchParams.get('awSelectedTaskCount') || 0) || 0);
    const catalogCountTemplate = t('agenticworkspace.catalog.count');
    const [catalogCountSingular, catalogCountPlural] = catalogCountTemplate.split('|').map((part) => part.trim());
    const catalogCountPattern = workspaces.length === 1
        ? (catalogCountSingular || catalogCountTemplate)
        : (catalogCountPlural || catalogCountSingular || catalogCountTemplate);
    const catalogCountLabel = catalogCountPattern.replace(/\{count\}/g, String(workspaces.length));
    const tabs: Array<{ id: PageTab; label: string; icon: React.ReactNode; count?: number }> = [
        { id: 'CATALOG', label: t('agenticworkspace.tabs.catalog'), icon: <Bot size={14} />, count: workspaces.length },
        ...(hasDetail ? [
            { id: 'DETAIL' as PageTab, label: t('agenticworkspace.tabs.detail'), icon: <Edit size={14} /> },
        ] : []),
    ];

    const switchTab = (tabId: PageTab) => {
        if (tabId !== 'CATALOG' && !hasDetail) {
            showNotification(t('agenticworkspace.notification.selectWorkspace'), 'warning');
            return;
        }
        const nextSearch = new URLSearchParams(searchParams);
        if (tabId === 'CATALOG') {
            nextSearch.delete('tab');
        } else {
            nextSearch.set('tab', tabId);
        }
        const nextSearchString = nextSearch.toString();
        const nextPath = hasDetail ? `/agentic-workspace/${workspaceId}` : '/agentic-workspace';
        if (isExecutionDetailRoute || location.pathname !== nextPath) {
            navigate(`${nextPath}${nextSearchString ? `?${nextSearchString}` : ''}`);
            return;
        }
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (tabId === 'CATALOG') {
                next.delete('tab');
            } else {
                next.set('tab', tabId);
            }
            return next;
        }, { replace: true });
    };

    const triggerDetailAction = (action: DetailToolbarAction) => {
        if (!hasDetail) return;
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('awAction', action);
            next.set('awActionAt', String(Date.now()));
            return next;
        }, { replace: true });
    };

    return (
        <StandardMainPage
            pageIcon={<Bot size={24} className="text-indigo-600" />}
            title={t('agenticworkspace.title')}
            subtitle={t('agenticworkspace.subtitle')}
            middleClassName={`${STANDARD_CARD_LIST_STYLES.container} flex flex-col gap-0 overflow-hidden min-h-[600px]`}
        >
            <div className={STANDARD_CARD_LIST_STYLES.titleSection}>
                <div className={STANDARD_CARD_LIST_STYLES.headerRow}>
                    <div>
                        <h2 className={STANDARD_CARD_LIST_STYLES.title}>
                            <Bot size={20} className="text-indigo-600" />
                            {t('agenticworkspace.catalog.title')}
                        </h2>
                        <p className={STANDARD_CARD_LIST_STYLES.subtitle}>
                            {catalogCountLabel}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        {hasDetail ? (
                            <>
                                {effectiveActiveTab === 'DETAIL' ? (
                                    <CardListActionButton
                                        variant="secondary"
                                        label={t('agenticworkspace.action.edit')}
                                        icon={<Edit size={14} />}
                                        onClick={() => triggerDetailAction('EDIT')}
                                    />
                                ) : null}
                                {effectiveActiveTab === 'TASKS' && !isTaskDetailRoute && !isExecutionDetailRoute ? (
                                    <>
                                        <div className={STANDARD_CARD_LIST_STYLES.searchBoxWrap}>
                                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                                            <input
                                                type="text"
                                                placeholder={t('agenticworkspace.tasks.searchPlaceholder')}
                                                value={searchParams.get('awTaskSearch') || ''}
                                                onChange={(e) => setSearchParams((prev) => {
                                                    const next = new URLSearchParams(prev);
                                                    if (e.target.value) {
                                                        next.set('awTaskSearch', e.target.value);
                                                    } else {
                                                        next.delete('awTaskSearch');
                                                    }
                                                    return next;
                                                }, { replace: true })}
                                                className={STANDARD_CARD_LIST_STYLES.searchBoxInput}
                                            />
                                            {searchParams.get('awTaskSearch') ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setSearchParams((prev) => {
                                                        const next = new URLSearchParams(prev);
                                                        next.delete('awTaskSearch');
                                                        return next;
                                                    }, { replace: true })}
                                                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                                    aria-label={t('agenticworkspace.action.clearSearch')}
                                                >
                                                    <X size={16} />
                                                </button>
                                            ) : null}
                                        </div>
                                        {selectedTasksCount > 0 ? (
                                            <CardListActionButton
                                                variant="primary"
                                                label={t('agenticworkspace.action.startSelected').replace('{count}', String(selectedTasksCount))}
                                                icon={<Terminal size={13} />}
                                                onClick={() => triggerDetailAction('START_SELECTED_TASKS')}
                                            />
                                        ) : (
                                            <>
                                                {isRdTaskWorkspace && (
                                                    <CardListActionButton
                                                        variant="secondary"
                                                        label={t('agenticworkspace.action.linkRdTask')}
                                                        icon={<Terminal size={13} />}
                                                        onClick={() => triggerDetailAction('LINK_RD_TASK')}
                                                    />
                                                )}
                                                <CardListActionButton
                                                    variant="primary"
                                                    label={t('agenticworkspace.action.addTask')}
                                                    icon={<Plus size={13} />}
                                                    onClick={() => triggerDetailAction('ADD_TASK')}
                                                />
                                                <CardListActionButton
                                                    variant="secondary"
                                                    label={t('agenticworkspace.action.detail')}
                                                    icon={<FileText size={13} />}
                                                    className="text-gray-600 hover:text-gray-900 border-gray-200"
                                                    onClick={() => triggerDetailAction('EDIT')}
                                                />
                                            </>
                                        )}
                                    </>
                                ) : null}
                            </>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className={STANDARD_CARD_LIST_STYLES.tabsWrap}>
                <div className={STANDARD_CARD_LIST_STYLES.tabsRow}>
                    {tabs.map((tab) => {
                        const isActive = tab.id === effectiveActiveTab;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => switchTab(tab.id)}
                                disabled={tab.id !== 'CATALOG' && !hasDetail}
                                className={`${STANDARD_CARD_LIST_STYLES.tabBase} ${
                                    isActive ? 'border-indigo-600 text-indigo-600' : STANDARD_CARD_LIST_STYLES.tabInactive
                                }`}
                            >
                                <div className="flex items-center gap-2">
                                    {tab.icon}
                                    {tab.label}
                                    {typeof tab.count === 'number' ? (
                                        <span className="px-1.5 py-0.5 text-xs rounded-full bg-indigo-100 text-indigo-700">
                                            {tab.count}
                                        </span>
                                    ) : null}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="flex flex-1 min-h-0">
                {/* Left panel — workspace list */}
                <div className="w-64 min-w-[14rem] border-r border-gray-200 bg-gray-50 flex flex-col shrink-0">
                    <WorkspaceList
                        workspaces={workspaces}
                        loading={loading}
                        activeWorkspaceId={workspaceId}
                        onSelect={(ws) => navigate(`/agentic-workspace/${ws.id}?tab=TASKS`)}
                    />
                    <div className="border-t border-gray-200 p-3 bg-white">
                        <CardListActionButton
                            variant="primary"
                            label={t('agenticworkspace.action.new')}
                            icon={<Plus size={14} />}
                            onClick={() => setCreateOpen(true)}
                            className="w-full justify-center"
                        />
                    </div>
                </div>

                {/* Right panel — detail / empty state */}
                <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-white">
                    {hasDetail ? (
                        <Outlet />
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full py-24 text-center">
                            <Bot size={48} className="text-gray-200 mb-4" />
                            <p className="text-gray-500 text-sm">{t('agenticworkspace.emptyState.title')}</p>
                            <button
                                type="button"
                                onClick={() => setCreateOpen(true)}
                                className="mt-4 flex items-center gap-2 px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                            >
                                <Plus size={15} />
                                {t('agenticworkspace.emptyState.action')}
                            </button>
                        </div>
                    )}
                </div>
            </div>

            <CreateWorkspaceDrawer
                isOpen={createOpen}
                onClose={() => setCreateOpen(false)}
                onCreated={handleCreated}
            />
        </StandardMainPage>
    );
};

export default AgenticWorkspacePage;
