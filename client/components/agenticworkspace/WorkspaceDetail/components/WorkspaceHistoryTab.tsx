import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Circle, History, Loader2, Search } from 'lucide-react';
import { AgenticWorkspaceExecution } from '../../../../types';
import { timeAgo, formatDuration } from '../../../../utils/dateFormatters';
import { EXECUTION_STATUS_BADGE, capitalizeStatus } from '../../constants';
import { STANDARD_CARD_LIST_STYLES } from '../../../uicontrols/StandardCardList';
import { useLanguage } from '../../../../contexts/useLanguage';

type SortKey = 'started' | 'duration' | 'status' | 'task';
type SortDirection = 'asc' | 'desc';

interface WorkspaceHistoryTabProps {
    workspaceId: string;
    executions: AgenticWorkspaceExecution[];
    executionsLoading: boolean;
}

const WorkspaceHistoryTab: React.FC<WorkspaceHistoryTabProps> = React.memo(({
    workspaceId,
    executions,
    executionsLoading,
}) => {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    const searchQuery = searchParams.get('awHistorySearch') || '';
    const [sortKey, setSortKey] = useState<SortKey>('started');
    const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

    const handleSort = (key: SortKey) => {
        if (sortKey === key) {
            setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortKey(key);
            setSortDirection('desc');
        }
    };

    const filteredAndSortedExecutions = useMemo(() => {
        let result = executions;

        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            result = result.filter((exec) =>
                (exec.taskTitle || '').toLowerCase().includes(query) ||
                (exec.userName || '').toLowerCase().includes(query) ||
                (exec.status || '').toLowerCase().includes(query)
            );
        }

        result = [...result].sort((a, b) => {
            let comparison = 0;
            switch (sortKey) {
                case 'started': {
                    const dateA = new Date(a.startedAt || a.createdAt || 0).getTime();
                    const dateB = new Date(b.startedAt || b.createdAt || 0).getTime();
                    comparison = dateA - dateB;
                    break;
                }
                case 'duration': {
                    const durationA = a.completedAt && a.startedAt
                        ? new Date(a.completedAt).getTime() - new Date(a.startedAt).getTime()
                        : 0;
                    const durationB = b.completedAt && b.startedAt
                        ? new Date(b.completedAt).getTime() - new Date(b.startedAt).getTime()
                        : 0;
                    comparison = durationA - durationB;
                    break;
                }
                case 'status':
                    comparison = (a.status || '').localeCompare(b.status || '');
                    break;
                case 'task':
                    comparison = (a.taskTitle || '').localeCompare(b.taskTitle || '');
                    break;
            }
            return sortDirection === 'asc' ? comparison : -comparison;
        });

        return result;
    }, [executions, searchQuery, sortKey, sortDirection]);

    const SortIcon = ({ column }: { column: SortKey }) => {
        if (sortKey !== column) return null;
        return sortDirection === 'asc'
            ? <ArrowUp size={12} className="text-indigo-600" />
            : <ArrowDown size={12} className="text-indigo-600" />;
    };

    const sortableHeaderClass = `${STANDARD_CARD_LIST_STYLES.listHeadCell} cursor-pointer hover:bg-gray-50 select-none`;

    const clearSearch = () => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete('awHistorySearch');
            return next;
        }, { replace: true });
    };

    if (executionsLoading) {
        return (
            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                <div className="flex items-center justify-center py-12">
                    <Loader2 size={18} className="animate-spin text-gray-300 mr-2" />
                    <span className="text-sm text-gray-400">{tr('agenticworkspace.list.loading', 'Loading…')}</span>
                </div>
            </div>
        );
    }

    if (executions.length === 0) {
        return (
            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                <div className="flex flex-col items-center justify-center py-16 text-center">
                    <History size={32} className="text-gray-200 mb-3" />
                    <p className="text-sm text-gray-400">{tr('agenticworkspace.taskDetail.empty.noExecutions', 'No execution history yet.')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
            {searchQuery && (
                <div className="px-4 py-2 border-b border-gray-100 flex items-center justify-between bg-gray-50">
                    <div className="text-xs text-gray-500">
                        {filteredAndSortedExecutions.length === executions.length
                            ? tr('agenticworkspace.workspaceHistory.summary.total', '{count} executions').replace('{count}', String(executions.length))
                            : tr('agenticworkspace.workspaceHistory.summary.filtered', 'Showing {shown} of {total}')
                                .replace('{shown}', String(filteredAndSortedExecutions.length))
                                .replace('{total}', String(executions.length))}
                    </div>
                </div>
            )}

            {filteredAndSortedExecutions.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Search size={24} className="text-gray-200 mb-3" />
                    <p className="text-sm text-gray-400">
                        {searchQuery
                            ? tr('agenticworkspace.workspaceHistory.empty.noSearchMatch', 'No executions match your search.')
                            : tr('agenticworkspace.taskDetail.empty.noExecutions', 'No execution history yet.')}
                    </p>
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={clearSearch}
                            className="mt-2 text-xs text-indigo-600 hover:text-indigo-700"
                        >
                            {tr('agenticworkspace.workspaceHistory.action.clearSearch', 'Clear search')}
                        </button>
                    )}
                </div>
            ) : (
                <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                    <thead>
                        <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                            <th className={sortableHeaderClass} onClick={() => handleSort('task')}>
                                <div className="flex items-center gap-1">{tr('agenticworkspace.tasks.table.task', 'Task')} <SortIcon column="task" /></div>
                            </th>
                            <th className={sortableHeaderClass} onClick={() => handleSort('status')}>
                                <div className="flex items-center gap-1">{tr('agenticworkspace.taskDetail.execution.status', 'Status')} <SortIcon column="status" /></div>
                            </th>
                            <th className={sortableHeaderClass} onClick={() => handleSort('started')}>
                                <div className="flex items-center gap-1">{tr('agenticworkspace.taskDetail.execution.started', 'Started')} <SortIcon column="started" /></div>
                            </th>
                            <th className={sortableHeaderClass} onClick={() => handleSort('duration')}>
                                <div className="flex items-center gap-1">{tr('agenticworkspace.taskDetail.execution.duration', 'Duration')} <SortIcon column="duration" /></div>
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                        {filteredAndSortedExecutions.map((exec) => {
                            const isActive = exec.status === 'running' || exec.status === 'queued';
                            return (
                                <tr
                                    key={exec.id}
                                    className={`${STANDARD_CARD_LIST_STYLES.listRow} cursor-pointer`}
                                    onClick={() => navigate(`/agentic-workspace/${workspaceId}/executions/${exec.id}`)}
                                >
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <div className="flex items-center gap-2">
                                            {isActive && <Circle size={7} className="text-green-500 fill-green-500 animate-pulse shrink-0" />}
                                            <span className="text-sm text-gray-800">{exec.taskTitle || tr('agenticworkspace.common.emptyDash', '—')}</span>
                                        </div>
                                        <div className="text-xs text-gray-400 mt-0.5">{exec.userName || ''}</div>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${EXECUTION_STATUS_BADGE[exec.status] || 'bg-gray-100 text-gray-500'}`}>
                                            {capitalizeStatus(exec.status)}
                                        </span>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <span className="text-sm text-gray-600">{timeAgo(exec.startedAt || exec.createdAt)}</span>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <span className="text-sm text-gray-500">
                                            {formatDuration(exec.startedAt, exec.completedAt)}
                                        </span>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
        </div>
    );
});

WorkspaceHistoryTab.displayName = 'WorkspaceHistoryTab';

export default WorkspaceHistoryTab;
