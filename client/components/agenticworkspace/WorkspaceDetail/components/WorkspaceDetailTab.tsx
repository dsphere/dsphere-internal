import React from 'react';
import { Bot } from 'lucide-react';
import { AgenticWorkspaceDetail } from '../../../../types';
import { timeAgo } from '../../../../utils/dateFormatters';
import { getWorkspaceStatusBadgeClass, getRunnerStatusBadgeClass, normalizeLogoUrl, capitalizeStatus } from '../../constants';
import { getVibeAgentLogoUrl } from '../../../uicontrols/VibeAgentBrand';
import { useLanguage } from '../../../../contexts/useLanguage';

interface WorkspaceDetailTabProps {
    detail: AgenticWorkspaceDetail;
}

const WorkspaceDetailTab: React.FC<WorkspaceDetailTabProps> = ({ detail }) => {
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    const workspace = detail.workspace;
    const cliBasicInfo = detail.cliBasicInfo || null;
    const productLineLogoUrl = normalizeLogoUrl(workspace.productLineLogoUrl);
    const codeAgentLogoUrl = getVibeAgentLogoUrl(workspace.codeAgentType);

    const isRuntimeOnline = workspace.runnerLastSeen
        ? Date.now() - new Date(workspace.runnerLastSeen).getTime() < 5 * 60 * 1000
        : false;

    return (
        <div className="p-6 space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                    <Bot size={15} className="text-gray-400" />
                    {tr('agenticworkspace.detailTab.title', 'Workspace Detail')}
                </h3>
                <div className="space-y-4">
                    <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{tr('agenticworkspace.detailTab.section.workspace', 'Workspace')}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.name', 'Name')}</div>
                                <div className="text-sm text-gray-800">{workspace.name || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.status', 'Status')}</div>
                                <div>
                                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getWorkspaceStatusBadgeClass(workspace.status)}`}>
                                        {capitalizeStatus(workspace.status)}
                                    </span>
                                </div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.productLine', 'Product Line')}</div>
                                <div className="flex items-center gap-2">
                                    {productLineLogoUrl ? (
                                        <img
                                            src={productLineLogoUrl}
                                            alt={workspace.productLineName || tr('agenticworkspace.detailTab.field.productLine', 'Product Line')}
                                            className="w-5 h-5 rounded object-cover border border-gray-200"
                                        />
                                    ) : null}
                                    <span className="text-sm text-gray-800">{workspace.productLineName || tr('agenticworkspace.common.emptyDash', '—')}</span>
                                </div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.lastUpdated', 'Last Updated')}</div>
                                <div className="text-sm text-gray-800">{timeAgo(workspace.updatedAt) || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                        </div>
                    </div>
                    <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{tr('agenticworkspace.detailTab.section.cliRuntime', 'CLI Runtime')}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.runtime', 'Runtime')}</div>
                                <div className="text-sm text-gray-800">{workspace.runnerAgentName || workspace.runnerAgentId || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.status', 'Status')}</div>
                                <div className="flex items-center gap-2">
                                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getRunnerStatusBadgeClass(workspace.runnerStatus || (isRuntimeOnline ? 'online' : 'offline'))}`}>
                                        {capitalizeStatus(workspace.runnerStatus || (workspace.runnerAgentId ? (isRuntimeOnline ? 'online' : 'offline') : 'not configured'))}
                                    </span>
                                </div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.runtimeId', 'Runtime ID')}</div>
                                <div className="text-sm text-gray-800 break-all">{workspace.runnerAgentId || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.lastSeen', 'Last Seen')}</div>
                                <div className="text-sm text-gray-800">{workspace.runnerLastSeen ? timeAgo(workspace.runnerLastSeen) : tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.osType', 'OS Type')}</div>
                                <div className="text-sm text-gray-800">{workspace.runnerOsType || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.osVersion', 'OS Version')}</div>
                                <div className="text-sm text-gray-800">{workspace.runnerOsVersion || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.runnerVersion', 'Runner Version')}</div>
                                <div className="text-sm text-gray-800">{workspace.runnerVersion || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.capabilities', 'Capabilities')}</div>
                                <div className="text-xs text-gray-700 font-mono bg-gray-50 border border-gray-100 rounded px-2 py-1 break-all">
                                    {workspace.runnerCapabilities
                                        ? JSON.stringify(workspace.runnerCapabilities)
                                        : tr('agenticworkspace.common.emptyDash', '—')}
                                </div>
                            </div>
                        </div>
                    </div>
                    <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{tr('agenticworkspace.detailTab.section.cliBasicInfo', 'CLI Basic Information')}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.hostOs', 'Host OS')}</div>
                                <div className="text-sm text-gray-800">{cliBasicInfo?.hostOs || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.userRole', 'User Role')}</div>
                                <div className="text-sm text-gray-800">{cliBasicInfo?.userRole || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.runnerVersion', 'Runner Version')}</div>
                                <div className="text-sm text-gray-800">{cliBasicInfo?.runnerVersion || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.runnerWorkspace', 'runner-workspace')}</div>
                                <div className="text-sm text-gray-800 break-all">{cliBasicInfo?.jobFolderPath || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.workspaceDir', 'Workspace Dir')}</div>
                                <div className="text-sm text-gray-800 break-all">{cliBasicInfo?.workspaceDir || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.logDir', 'Log Dir')}</div>
                                <div className="text-sm text-gray-800 break-all">{cliBasicInfo?.logDir || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.pollIntervalMs', 'Poll Interval (ms)')}</div>
                                <div className="text-sm text-gray-800">{cliBasicInfo?.pollIntervalMs ?? tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.heartbeatIntervalMs', 'Heartbeat Interval (ms)')}</div>
                                <div className="text-sm text-gray-800">{cliBasicInfo?.heartbeatIntervalMs ?? tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.requestTimeoutMs', 'Request Timeout (ms)')}</div>
                                <div className="text-sm text-gray-800">{cliBasicInfo?.requestTimeoutMs ?? tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.execTimeoutMs', 'Execution Timeout (ms)')}</div>
                                <div className="text-sm text-gray-800">{cliBasicInfo?.execTimeoutMs ?? tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                        </div>
                    </div>
                    <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{tr('agenticworkspace.detailTab.section.codeAgent', 'Code Agent')}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.codeAgent', 'Code Agent')}</div>
                                <div className="flex items-center gap-2">
                                    {codeAgentLogoUrl ? (
                                        <img
                                            src={codeAgentLogoUrl}
                                            alt={workspace.codeAgentName || tr('agenticworkspace.detailTab.field.codeAgent', 'Code Agent')}
                                            className="w-5 h-5 rounded object-cover border border-gray-200"
                                        />
                                    ) : null}
                                    <span className="text-sm text-gray-800">{workspace.codeAgentName || workspace.codeAgentId || tr('agenticworkspace.common.emptyDash', '—')}</span>
                                </div>
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.codeAgentId', 'Code Agent ID')}</div>
                                <div className="text-sm text-gray-800 break-all">{workspace.codeAgentId || tr('agenticworkspace.common.emptyDash', '—')}</div>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="space-y-2">
                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.description', 'Description')}</div>
                    <div className="text-sm text-gray-700 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 min-h-[64px]">
                        {workspace.description || tr('agenticworkspace.common.emptyDash', '—')}
                    </div>
                </div>
                <div className="space-y-2">
                    <div className="text-xs uppercase tracking-wide text-gray-500 font-medium">{tr('agenticworkspace.detailTab.field.gitRepos', 'Git Repos')}</div>
                    {detail.gitRepos && detail.gitRepos.length > 0 ? (
                        <div className="space-y-2">
                            {detail.gitRepos.map((repo, i) => (
                                <div key={i} className="border border-gray-100 rounded-lg px-3 py-2 bg-gray-50">
                                    <div className="text-xs font-mono text-gray-700 break-all">{repo.git_repo}</div>
                                    {repo.description ? (
                                        <div className="text-xs text-gray-500 mt-1">{repo.description}</div>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-sm text-gray-400">{tr('agenticworkspace.detailTab.empty.noGitRepos', 'No Git Repo configured.')}</div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default WorkspaceDetailTab;
