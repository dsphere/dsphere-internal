import React, { useState } from 'react';
import { ChevronRight, GitBranch, Layers3, ExternalLink } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapIterationNode } from '../../../../types';

interface RoadmapIterationsTreeProps {
    loading: boolean;
    iterations: RoadmapIterationNode[];
    onNavigateIteration: (iteration: RoadmapIterationNode) => void;
    onNavigateTask: (task: RoadmapIterationNode['rdTasks'][number]) => void;
}

const RoadmapIterationsTree: React.FC<RoadmapIterationsTreeProps> = ({
    loading,
    iterations,
    onNavigateIteration,
    onNavigateTask
}) => {
    const { t } = useLanguage();
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

    /** Order comes from API（状态类型顺序 + 同状态内截止时间倒序）. */
    const toggleExpand = (id: string) => {
        setExpandedIds(prev => ({ ...prev, [id]: !prev[id] }));
    };

    if (loading) {
        return <div className="text-gray-500 py-6">{t('common.loading')}</div>;
    }

    if (iterations.length === 0) {
        return (
            <div className="text-center py-12 bg-white border border-dashed border-gray-300 rounded-lg">
                <Layers3 size={32} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500">{t('roadmap.iterations.empty')}</p>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {iterations.map(iteration => {
                const expanded = expandedIds[iteration.id] ?? true;
                return (
                    <div key={iteration.id} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                        <div className="flex items-center justify-between px-4 py-3 bg-gray-50">
                            <button
                                type="button"
                                onClick={() => toggleExpand(iteration.id)}
                                className="flex items-center gap-2 text-left flex-1"
                            >
                                <ChevronRight
                                    size={16}
                                    className={`text-gray-500 transition-transform ${expanded ? 'rotate-90' : ''}`}
                                />
                                <GitBranch size={16} className="text-indigo-600" />
                                <span className="font-medium text-gray-800">{iteration.name}</span>
                                <span className="text-xs text-gray-500">({iteration.rdTasks.length})</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => onNavigateIteration(iteration)}
                                className="text-sm px-2.5 py-1 text-blue-600 hover:bg-blue-50 rounded-md flex items-center gap-1"
                            >
                                <ExternalLink size={14} />
                                {t('roadmap.iterations.openIteration')}
                            </button>
                        </div>

                        {expanded && (
                            <div className="px-4 py-3">
                                {iteration.rdTasks.length === 0 ? (
                                    <p className="text-sm text-gray-500">{t('roadmap.iterations.noTasks')}</p>
                                ) : (
                                    <div className="space-y-2">
                                        {iteration.rdTasks.map(task => (
                                            <button
                                                key={task.id}
                                                type="button"
                                                onClick={() => onNavigateTask(task)}
                                                className="w-full text-left px-3 py-2 border border-gray-200 rounded-md hover:bg-blue-50 hover:border-blue-200 transition-colors"
                                            >
                                                <div className="font-medium text-gray-800">{task.title}</div>
                                                <div className="text-xs text-gray-500 mt-1">
                                                    {(task.status || 'New')} · {(task.priority || 'Medium')}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default RoadmapIterationsTree;
