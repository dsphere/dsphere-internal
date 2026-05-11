import React from 'react';
import { Loader2, Square } from 'lucide-react';
import ListHoverActionButton from '../../uicontrols/ListHoverActionButton';
import MemberAvatarName from '../shared/MemberAvatarName';
import { InventoryReplayWorkflow } from './InventoryTestCasesTab';

interface InventoryReplayJobsTabProps {
    t: (key: string) => string;
    workflows: InventoryReplayWorkflow[];
    terminatingWorkflowId: string | null;
    onOpenWorkflow: (workflowId: string) => void;
    onTerminateWorkflow: (workflowId: string) => void;
}

const formatDateTime = (value?: string | null) => {
    if (!value) return '-';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '-';
    return parsed.toLocaleString();
};

const statusClassName = (status: InventoryReplayWorkflow['status']) => {
    if (status === 'running') return 'bg-blue-50 text-blue-700 border-blue-200';
    if (status === 'canceled') return 'bg-slate-100 text-slate-700 border-slate-200';
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
};

const statusLabel = (status: InventoryReplayWorkflow['status']) => {
    if (status === 'running') return 'qa.replay.running';
    if (status === 'canceled') return 'qa.replay.canceled';
    return 'qa.replay.finished';
};

const InventoryReplayJobsTab: React.FC<InventoryReplayJobsTabProps> = ({
    t,
    workflows,
    terminatingWorkflowId,
    onOpenWorkflow,
    onTerminateWorkflow
}) => (
    <div className="h-full flex flex-col animate-fade-in">
        <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                        <th className="px-4 py-3 font-medium">{t('qa.replayJobs.startTime') || 'Start Time'}</th>
                        <th className="px-4 py-3 font-medium">{t('qa.replayJobs.endTime') || 'End Time'}</th>
                        <th className="px-4 py-3 font-medium">{t('qa.inventory.table.status') || 'Status'}</th>
                        <th className="px-4 py-3 font-medium">{t('qa.inventory.table.caseCount') || 'Case Count'}</th>
                        <th className="px-4 py-3 font-medium">{t('qa.replayJobs.result') || 'Result'}</th>
                        <th className="px-4 py-3 font-medium">{t('qa.inventory.testCaseTable.executedBy') || 'Executed By'}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {workflows.length <= 0 ? (
                        <tr>
                            <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                                {t('qa.replay.empty') || 'No replay tasks yet.'}
                            </td>
                        </tr>
                    ) : workflows.map((workflow) => (
                        <tr
                            key={workflow.id}
                            className="group hover:bg-indigo-50/30 transition-colors cursor-pointer"
                            onClick={() => onOpenWorkflow(workflow.id)}
                        >
                            <td className="px-4 py-3 text-xs text-gray-700 whitespace-nowrap">{formatDateTime(workflow.startedAt)}</td>
                            <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">{formatDateTime(workflow.endedAt)}</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${statusClassName(workflow.status)}`}>
                                    {t(statusLabel(workflow.status))}
                                </span>
                            </td>
                            <td className="px-4 py-3 text-xs text-gray-700">{workflow.caseCount}</td>
                            <td className="px-4 py-3 text-xs text-gray-700">
                                {(t('qa.replayJobs.resultFormat') || '{passed}/{failed}')
                                    .replace('{passed}', String(workflow.passedCount))
                                    .replace('{failed}', String(workflow.failedCount))}
                            </td>
                            <td className="relative px-4 py-3 min-w-[180px]">
                                <MemberAvatarName
                                    name={workflow.executedByName || '-'}
                                    avatarUrl={workflow.executedByAvatarUrl || ''}
                                    size="xs"
                                    textClassName="text-gray-700 text-xs"
                                />
                                {workflow.status === 'running' ? (
                                    <div
                                        className="pointer-events-none absolute inset-y-0 right-4 z-10 flex items-center justify-end bg-gradient-to-l from-white via-white to-transparent pl-10 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-hover:from-indigo-50/80 group-hover:via-indigo-50/80"
                                        onClick={(event) => event.stopPropagation()}
                                    >
                                        <ListHoverActionButton
                                            label={terminatingWorkflowId === workflow.id
                                                ? (t('qa.replayJobs.stopping') || 'Stopping...')
                                                : (t('qa.replayJobs.stop') || 'Stop')}
                                            icon={terminatingWorkflowId === workflow.id
                                                ? <Loader2 size={11} className="animate-spin" />
                                                : <Square size={11} />}
                                            variant="danger"
                                            disabled={terminatingWorkflowId === workflow.id}
                                            onClick={() => onTerminateWorkflow(workflow.id)}
                                        />
                                    </div>
                                ) : null}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    </div>
);

export default InventoryReplayJobsTab;
