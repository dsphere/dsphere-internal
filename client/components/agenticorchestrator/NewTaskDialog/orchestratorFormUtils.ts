import type { LLMComboxOption } from '../../uicontrols/LLMCombox';
import type { CLIRuntimeOption } from '../../uicontrols/CLIRuntimeSelect';
import type { CodeAgentOption } from '../../uicontrols/CodeAgentSelect';
import type { SelectableModel } from '../../../hooks/useSelectableModels';

export const mapRunnersToCliOptions = (
  runnerAgents: any[],
  userNameFallback: string,
  userAvatarUrlFallback?: string | null,
): CLIRuntimeOption[] =>
  runnerAgents.map((runner) => ({
    id: String(runner?.id || runner?.machineId || runner?.machine_name || '').trim(),
    userName: String(runner?.userName || runner?.ownerUserName || userNameFallback).trim() || 'Unknown User',
    userAvatarUrl: String(runner?.userAvatarUrl || runner?.ownerUserAvatarUrl || userAvatarUrlFallback || '').trim() || undefined,
    status: String(runner?.status || '').trim() || undefined,
    osType: String(runner?.osType || runner?.os_type || '').trim() || undefined,
    deviceName: String(runner?.deviceName || runner?.device_name || '').trim() || undefined,
    machineName: String(runner?.machineName || runner?.machine_name || '').trim() || undefined,
    macAddress: String(runner?.macAddress || runner?.mac_address || '').trim() || undefined,
  }));

export const mapVibeAgentsToCodeOptions = (agents: any[]): CodeAgentOption[] =>
  agents.map((agent) => ({
    id: String(agent?.id || ''),
    name: String(agent?.agentName || agent?.name || agent?.agent_name || '').trim() || undefined,
    deviceName: String(agent?.deviceName || agent?.device_name || '').trim() || undefined,
    logoUrl: String(agent?.logoUrl || '').trim() || undefined,
    agentType: String(agent?.agentType || agent?.agent_type || '').trim() || undefined,
  }));

export const selectableModelsToLlmOptions = (items: SelectableModel[]): LLMComboxOption[] =>
  items.map((item) => ({
    value: item.id,
    label: `${item.provider} / ${item.model_name}`,
    provider: item.provider,
    modelName: item.model_name,
    meta: !item.compatible && item.incompatible_reason ? item.incompatible_reason : undefined,
  }));
