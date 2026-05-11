import React, { useMemo } from 'react';
import { Bot, Boxes, Circle, FileText } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import type { OrchestratorTask, OrchestratorTaskStatus, OrchestratorTaskType } from './types';

interface TaskCardProps {
  task: OrchestratorTask;
  selected?: boolean;
  onClick: (taskId: string) => void;
}

function renderTypeIcon(taskType: OrchestratorTaskType) {
  if (taskType === 'prd.refine') return <FileText size={12} className="shrink-0" />;
  if (taskType === 'arch.design') return <Boxes size={12} className="shrink-0" />;
  return <Bot size={12} className="shrink-0" />;
}

const STATUS_STYLE: Record<OrchestratorTaskStatus, string> = {
  pending: 'bg-gray-100 text-gray-600',
  preparing: 'bg-blue-100 text-blue-700 animate-pulse',
  agent_running: 'bg-indigo-100 text-indigo-700 animate-pulse',
  agent_exited: 'bg-orange-100 text-orange-700',
  archived: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-700',
  failed: 'bg-red-100 text-red-700',
};

const ACTIVE_STATUSES: OrchestratorTaskStatus[] = ['preparing', 'agent_running'];

function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffMs = ts - Date.now();
  const diffSec = Math.round(diffMs / 1000);
  const absSec = Math.abs(diffSec);
  try {
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    if (absSec < 60) return rtf.format(diffSec, 'second');
    if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (absSec < 604800) return rtf.format(Math.round(diffSec / 86400), 'day');
    return new Date(ts).toLocaleDateString();
  } catch {
    return new Date(ts).toLocaleString();
  }
}

const TASK_TYPE_KEY: Record<string, string> = {
  'prd.refine': 'dsphere.orchestrator.taskType.prdRefine',
  'arch.design': 'dsphere.orchestrator.taskType.archDesign',
};

const TaskCard: React.FC<TaskCardProps> = ({ task, selected = false, onClick }) => {
  const { t } = useLanguage();
  const status = task.status;
  const statusStyle = STATUS_STYLE[status] ?? 'bg-gray-100 text-gray-600';
  const statusLabel = useMemo(
    () => t(`dsphere.orchestrator.status.${status}`) || String(status),
    [t, status],
  );
  const typeKey = TASK_TYPE_KEY[task.task_type as string];
  const typeLabel = useMemo(
    () => (typeKey ? t(typeKey) : String(task.task_type)),
    [t, typeKey, task.task_type],
  );
  const isActive = ACTIVE_STATUSES.includes(status);

  return (
    <button
      type="button"
      onClick={() => onClick(task.id)}
      className={`w-full text-left px-4 py-3 border-b border-gray-50 transition-colors ${
        selected
          ? 'bg-indigo-50 border-l-2 border-l-indigo-600'
          : 'hover:bg-gray-50 border-l-2 border-l-transparent'
      }`}
    >
      <div className="flex items-start gap-2">
        <div
          className={`mt-0.5 flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${
            selected ? 'bg-indigo-100' : 'bg-gray-100'
          }`}
        >
          <span className={selected ? 'text-indigo-600' : 'text-gray-500'}>
            {renderTypeIcon(task.task_type)}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className={`text-sm font-medium truncate leading-snug ${
                selected ? 'text-indigo-700' : 'text-gray-800'
              }`}
              title={task.title}
            >
              {task.title}
            </span>
            {isActive && (
              <Circle size={6} className="text-indigo-500 fill-indigo-500 flex-shrink-0 animate-pulse" />
            )}
          </div>
          <p className="text-xs text-gray-400 truncate mt-0.5">{typeLabel}</p>
          <div className="flex items-center gap-2 mt-1.5">
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${statusStyle}`}>
              {statusLabel}
            </span>
            <span className="text-[10px] text-gray-400 truncate">{formatRelativeTime(task.updated_at)}</span>
          </div>
        </div>
      </div>
    </button>
  );
};

export default TaskCard;
