import React from 'react';
import { Bot, Circle, Loader2 } from 'lucide-react';
import { AgenticWorkspace } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface WorkspaceListProps {
    workspaces: AgenticWorkspace[];
    loading: boolean;
    activeWorkspaceId?: string;
    onSelect: (ws: AgenticWorkspace) => void;
}

const WorkspaceList: React.FC<WorkspaceListProps> = React.memo(({ workspaces, loading, activeWorkspaceId, onSelect }) => {
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    if (loading) {
        return (
            <div className="flex items-center justify-center py-12 text-gray-400">
                <Loader2 size={20} className="animate-spin mr-2" />
                <span className="text-sm">{tr('agenticworkspace.list.loading', 'Loading…')}</span>
            </div>
        );
    }

    if (!workspaces.length) {
        return (
            <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
                <Bot size={28} className="text-gray-200 mb-2" />
                <p className="text-xs text-gray-400">{tr('agenticworkspace.catalog.empty', 'No workspaces yet')}</p>
            </div>
        );
    }

    return (
        <div className="flex-1 overflow-y-auto py-1">
            {workspaces.map((ws) => {
                const isActive = ws.id === activeWorkspaceId;
                const hasActiveExec = ws.activeExecutionCount > 0;
                return (
                    <button
                        key={ws.id}
                        type="button"
                        onClick={() => onSelect(ws)}
                        className={`w-full text-left px-4 py-3 border-b border-gray-50 transition-colors ${
                            isActive
                                ? 'bg-indigo-50 border-l-2 border-l-indigo-600'
                                : 'hover:bg-gray-50 border-l-2 border-l-transparent'
                        }`}
                    >
                        <div className="flex items-start gap-2">
                            <div className={`mt-0.5 flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${isActive ? 'bg-indigo-100' : 'bg-gray-100'}`}>
                                <Bot size={12} className={isActive ? 'text-indigo-600' : 'text-gray-500'} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <span className={`text-sm font-medium truncate ${isActive ? 'text-indigo-700' : 'text-gray-800'}`}>
                                        {ws.name}
                                    </span>
                                    {hasActiveExec && (
                                        <Circle size={6} className="text-green-500 fill-green-500 flex-shrink-0 animate-pulse" />
                                    )}
                                </div>
                                {ws.productLineName && (
                                    <p className="text-xs text-gray-400 truncate mt-0.5">{ws.productLineName}</p>
                                )}
                                <div className="flex items-center gap-2 mt-1">
                                    {ws.runnerAgentName && (
                                        <span className="text-[10px] text-gray-400 bg-gray-100 rounded px-1 py-0.5 truncate max-w-[100px]">
                                            {ws.runnerAgentName}
                                        </span>
                                    )}
                                    {ws.taskCount > 0 && (
                                        <span className="text-[10px] text-gray-400">{ws.taskCount} tasks</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </button>
                );
            })}
        </div>
    );
});

WorkspaceList.displayName = 'WorkspaceList';

export default WorkspaceList;
