import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Code2, ExternalLink, Loader2, RefreshCw, Zap, Settings2, Cpu, Database } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { MemberSimpleDirectoryMember, VibeCodeAgentConfig, VibeCodePlatform, VibeCodingIdeType } from '../../types';
import CardListActionButton from '../uicontrols/CardListActionButton';
import ListHoverActionButton from '../uicontrols/ListHoverActionButton';
import StandardCardList from '../uicontrols/StandardCardList';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { getVibeAgentBrandMeta } from '../uicontrols/VibeAgentBrand';
import TechnicalMemberAvatar from './TechnicalMemberAvatar';

const IDE_OPTIONS: Array<{ value: VibeCodingIdeType; label: string }> = [
  { value: 'cursor', label: 'Cursor' },
  { value: 'qoder', label: 'Qoder' },
  { value: 'claude_code', label: 'Claude Code' },
  { value: 'trae', label: 'Trae' },
  { value: 'antigravity', label: 'Antigravity' },
  { value: 'codex', label: 'Codex' },
  { value: 'openclaw', label: 'OpenClaw' },
  { value: 'opencode', label: 'OpenCode' },
  { value: 'hermes', label: 'Hermes' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'pi', label: 'Pi' },
];

const PLATFORM_OPTIONS: Array<{ value: VibeCodePlatform; labelKey: string; fallback: string }> = [
  { value: 'windows', labelKey: 'technical.vibe.platform.windows', fallback: 'Windows' },
  { value: 'mac', labelKey: 'technical.vibe.platform.mac', fallback: 'Mac' },
  { value: 'linux', labelKey: 'technical.vibe.platform.linux', fallback: 'Linux' },
];

const VibeAgentOsIcon: React.FC<{ platform: string; size?: number }> = ({ platform, size = 18 }) => {
  const p = String(platform || '').trim().toLowerCase();
  if (p === 'windows') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
        <path d="M3 5.548l7.206-0.98v6.953H3V5.548z" fill="#0078D4" />
        <path d="M11.2 4.46L21 3v8.521h-9.8V4.46z" fill="#0078D4" />
        <path d="M11.2 12.479H21V21l-9.8-1.375V12.479z" fill="#0078D4" />
        <path d="M3 12.479h7.206v6.87L3 18.441V12.479z" fill="#0078D4" />
      </svg>
    );
  }
  if (p === 'mac' || p === 'macos' || p === 'darwin') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
        <path d="M18.71 19.5c-0.83 1.24-1.71 2.45-3.05 2.47-1.34 0.03-1.77-0.79-3.29-0.79-1.53 0-2 0.77-3.27 0.82-1.31 0.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c0.87-1.52 2.43-2.48 4.12-2.51 1.28-0.02 2.5 0.87 3.29 0.87 0.78 0 2.26-1.07 3.8-0.91 0.65 0.03 2.47 0.26 3.64 1.98-0.09 0.06-2.17 1.28-2.15 3.81 0.03 3.02 2.65 4.03 2.68 4.04-0.03 0.08-0.42 1.44-1.38 2.83M13 3.5c0.73-0.83 1.94-1.46 2.94-1.5 0.13 1.17-0.34 2.35-1.04 3.19-0.69 0.84-1.83 1.5-2.95 1.42-0.15-1.15 0.41-2.35 1.05-3.11z" fill="#555555" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
      <path d="M12.504 0c-0.155 0-0.312 0.015-0.47 0.043C8.082 0.693 5.424 2.457 5.424 5.235c0 2.068 1.193 3.607 3.472 4.586-1.188 0.617-2.062 1.265-2.614 1.95-0.756 0.935-1.136 2.065-1.136 3.386 0 2.696 1.928 4.843 5.37 4.843 3.3 0 5.904-2.052 5.904-5.043 0-1.404-0.456-2.543-1.356-3.398-0.678-0.638-1.543-1.076-2.608-1.41l-1.97-0.606c-1.246-0.385-1.87-0.916-1.87-1.592 0-0.874 0.81-1.524 2.11-1.524 1.532 0 2.492 0.795 2.492 2.014h3.156c0-2.673-1.88-4.441-5.47-4.441zm-0.358 12.052c1.428 0.416 2.146 1.058 2.146 1.925 0 1.128-0.978 1.938-2.336 1.938-1.52 0-2.454-0.826-2.454-2.164 0-0.864 0.45-1.47 1.33-1.802l1.314 0.103z" fill="#E95420" />
      <circle cx="12" cy="12" r="11" stroke="#E95420" strokeWidth="1" fill="none" />
    </svg>
  );
};

const formatDt = (v?: string | number | null) => {
    if (v == null) return '-';
    const ms = typeof v === 'number' ? v * 1000 : Date.parse(String(v));
    return Number.isFinite(ms) ? new Date(ms).toLocaleString() : '-';
};
const extractMacAddressFromMetadata = (metadata?: Record<string, unknown> | null) => {
  if (!metadata || typeof metadata !== 'object') return '';
  const candidates = [
    metadata.macAddress,
    metadata.mac_address,
    metadata.mac,
    metadata.macAddr,
    metadata.deviceMac,
    metadata.device_mac,
    metadata.ethernetMac,
    metadata.primaryMacAddress,
  ];
  return candidates
    .map((value) => String(value || '').trim())
    .find(Boolean) || '';
};

const formatAgentDeviceName = (agent: VibeCodeAgentConfig) => {
  const metadata = (agent.metadata || null) as Record<string, unknown> | null;
  const machineName = String(
    metadata?.machineName
    || metadata?.machine_name
    || agent.deviceName
    || ''
  ).trim();
  const macAddress = extractMacAddressFromMetadata(metadata);
  if (machineName && macAddress) return `${machineName}-${macAddress}`;
  if (machineName) return machineName;
  if (macAddress) return macAddress;
  return '-';
};
const formatRelativeTimeAgo = (value?: string | number | null, nowMs = Date.now()) => {
  if (value == null) return '-';
  const targetMs = typeof value === 'number' ? value * 1000 : Date.parse(String(value));
  if (!Number.isFinite(targetMs)) return '-';
  const diffSec = Math.max(0, Math.floor((nowMs - targetMs) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay}d ago`;
};

const getAgentLogoBadge = (agentType: VibeCodingIdeType) => {
  return getVibeAgentBrandMeta(agentType);
};

const TechnicalVibeCodingTab: React.FC = () => {
  const { t } = useLanguage();
  const tt = useCallback((key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  }, [t]);
  const drawerCardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4';
  const drawerCardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const [search, setSearch] = useState('');

  const [agents, setAgents] = useState<VibeCodeAgentConfig[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentSyncing, setAgentSyncing] = useState(false);
  const [agentLogoLoadFailed, setAgentLogoLoadFailed] = useState<Record<string, boolean>>({});
  const [lastAgentSyncAt, setLastAgentSyncAt] = useState<string | null>(null);
  const [syncStatusTickMs, setSyncStatusTickMs] = useState(() => Date.now());
  const [memberDirectory, setMemberDirectory] = useState<MemberSimpleDirectoryMember[]>([]);
  const [runnerAgentOnline, setRunnerAgentOnline] = useState(false);
  const [openDispatchingAgentId, setOpenDispatchingAgentId] = useState<string | null>(null);

  const [agentDrawerOpen, setAgentDrawerOpen] = useState(false);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [agentTesting, setAgentTesting] = useState(false);
  const [agentTestResult, setAgentTestResult] = useState<'idle' | 'success' | 'fail'>('idle');

  const platformLabel = useCallback(
    (p: VibeCodePlatform) => {
      const opt = PLATFORM_OPTIONS.find((x) => x.value === p);
      if (!opt) return p;
      const tr = t(opt.labelKey);
      return tr && tr !== opt.labelKey ? tr : opt.fallback;
    },
    [t]
  );

  const ideLabel = useCallback(
    (x: VibeCodingIdeType) => IDE_OPTIONS.find((o) => o.value === x)?.label || x,
    []
  );

  const loadAgents = useCallback(async () => {
    if (!user?.id) {
      setAgents([]);
      return;
    }
    setAgentsLoading(true);
    try {
      const rows = await api.listVibeCodeAgents();
      const nextRows = Array.isArray(rows) ? rows : [];
      setAgents(nextRows);
      const latestUpdateMs = nextRows.reduce((best, row) => {
        const updatedAt = (row as VibeCodeAgentConfig)?.updatedAt;
        const updatedMs = typeof updatedAt === 'number' ? updatedAt * 1000 : Date.parse(String(updatedAt || ''));
        return Number.isFinite(updatedMs) ? Math.max(best, updatedMs) : best;
      }, 0);
      if (latestUpdateMs > 0) {
        setLastAgentSyncAt(new Date(latestUpdateMs).toISOString());
      }
    } catch (e) {
      console.error(e);
      showNotification(t('technical.vibe.agentsLoadFailed') || 'Failed to load code agents.', 'error');
    } finally {
      setAgentsLoading(false);
    }
  }, [user?.id, showNotification, t]);

  const requestImmediateAgentSync = useCallback(async () => {
    if (!user?.id) {
      showNotification(t('technical.vibe.signInForAgents') || 'Sign in to configure your code agents.', 'error');
      return;
    }
    if (agentSyncing) return;

    setAgentSyncing(true);
    try {
      const kicked = await api.requestVibeCodeAgentsSyncNow();
      const clientRequestId = String(kicked?.clientRequestId || '').trim();
      showNotification(t('technical.vibe.syncRequested') || 'Code-agent sync requested. Waiting for CLI response...', 'success');

      let completed = false;
      for (let i = 0; i < 12; i += 1) {
        if (!clientRequestId) break;
         
        await new Promise((resolve) => setTimeout(resolve, 1500));
        let snap: Awaited<ReturnType<typeof api.getWebCliRelayStatus>> | null = null;
        try {
           
          snap = await api.getWebCliRelayStatus(clientRequestId);
        } catch {
          // ignore transient polling failures; we'll still refresh list afterwards
        }
        const status = String(snap?.job?.status || '').toLowerCase();
        if (!['completed', 'failed', 'cancelled'].includes(status)) continue;
        completed = true;
        if (status === 'completed' && Number(snap?.job?.exitCode ?? 0) === 0) {
          showNotification(t('technical.vibe.syncCompleted') || 'Code-agent sync completed.', 'success');
        } else if (status === 'completed') {
          showNotification(
            String(snap?.job?.errorMessage || snap?.job?.resultStderr || t('technical.vibe.syncFailed') || 'Code-agent sync failed.'),
            'error'
          );
        } else {
          showNotification(t('technical.vibe.syncCancelled') || 'Code-agent sync was cancelled.', 'error');
        }
        break;
      }
      if (!completed) {
        showNotification(t('technical.vibe.syncQueued') || 'Sync job queued. Agent list will refresh shortly.', 'success');
      }
      await loadAgents();
    } catch (e) {
      console.error(e);
      showNotification((e as Error)?.message || t('technical.vibe.syncRequestFailed') || 'Failed to request code-agent sync.', 'error');
    } finally {
      setAgentSyncing(false);
    }
  }, [agentSyncing, loadAgents, showNotification, t, user?.id]);

  const refreshRunnerAgentStatus = useCallback(async () => {
    try {
      const result = await api.getRunnerAgentStatus();
      setRunnerAgentOnline(result?.online === true);
    } catch {
      setRunnerAgentOnline(false);
    }
  }, []);

  useEffect(() => {
    if (!lastAgentSyncAt) return undefined;
    const timer = window.setInterval(() => {
      setSyncStatusTickMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [lastAgentSyncAt]);

  const lastSyncStatusText = useMemo(() => {
    if (agentSyncing) return t('technical.vibe.syncing') || 'Syncing...';
    return formatRelativeTimeAgo(lastAgentSyncAt, syncStatusTickMs);
  }, [agentSyncing, lastAgentSyncAt, syncStatusTickMs, t]);

  useEffect(() => {
    void loadAgents();
  }, [loadAgents]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const run = async () => {
      try {
        const result = await api.getRunnerAgentStatus();
        if (!active) return;
        setRunnerAgentOnline(result?.online === true);
      } catch {
        if (!active) return;
        setRunnerAgentOnline(false);
      }
    };
    void run();
    timer = window.setInterval(() => {
      void run();
    }, 15000);
    return () => {
      active = false;
      if (timer != null) window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const members = await api.getMemberSimpleDirectory();
        if (active) setMemberDirectory(Array.isArray(members) ? members : []);
      } catch {
        if (active) setMemberDirectory([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (!q) return true;
      return [a.agentName, a.userName, a.platform, a.agentPath, a.agentCliPath, ideLabel(a.agentType)]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [agents, search, ideLabel]);


  const memberMapById = useMemo(() => {
    const map = new Map<string, MemberSimpleDirectoryMember>();
    memberDirectory.forEach((member) => {
      map.set(String(member.id), member);
    });
    return map;
  }, [memberDirectory]);

  const memberMapByName = useMemo(() => {
    const map = new Map<string, MemberSimpleDirectoryMember>();
    memberDirectory.forEach((member) => {
      const key = String(member.name || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, member);
      }
    });
    return map;
  }, [memberDirectory]);

  const resolveMember = useCallback(
    (id?: string | number | null, fallbackName?: string | null) => {
      const byId = id != null ? memberMapById.get(String(id)) : undefined;
      if (byId) return byId;
      const nameKey = String(fallbackName || '').trim().toLowerCase();
      return nameKey ? memberMapByName.get(nameKey) : undefined;
    },
    [memberMapById, memberMapByName]
  );

  const openEditAgent = (a: VibeCodeAgentConfig) => {
    setEditingAgentId(a.id);
    setAgentTestResult('idle');
    setAgentDrawerOpen(true);
  };

  const editingAgent = useMemo(
    () => (editingAgentId ? agents.find((a) => a.id === editingAgentId) ?? null : null),
    [editingAgentId, agents]
  );

  const testAgentConnection = useCallback(async () => {
    if (!editingAgentId || agentTesting) return;
    setAgentTesting(true);
    setAgentTestResult('idle');
    try {
      const kicked = await api.testVibeCodeAgentConnection(editingAgentId);
      const clientRequestId = String(kicked?.clientRequestId || '').trim();
      if (!clientRequestId) {
        setAgentTestResult('fail');
        return;
      }
      let succeeded = false;
      for (let i = 0; i < 8; i += 1) {
         
        await new Promise((resolve) => setTimeout(resolve, 1500));
        let snap: Awaited<ReturnType<typeof api.getWebCliRelayStatus>> | null = null;
        try {
           
          snap = await api.getWebCliRelayStatus(clientRequestId);
        } catch { /* polling transient */ }
        const status = String(snap?.job?.status || '').toLowerCase();
        if (!['completed', 'failed', 'cancelled'].includes(status)) continue;
        succeeded = status === 'completed' && Number(snap?.job?.exitCode ?? 1) === 0;
        break;
      }
      setAgentTestResult(succeeded ? 'success' : 'fail');
      showNotification(
        succeeded ? 'Connection test passed.' : 'Connection test failed or timed out.',
        succeeded ? 'success' : 'error'
      );
    } catch {
      setAgentTestResult('fail');
      showNotification('Connection test failed.', 'error');
    } finally {
      setAgentTesting(false);
    }
  }, [editingAgentId, agentTesting, showNotification]);

  const dispatchOpenCodeAgent = useCallback(async (agent: VibeCodeAgentConfig) => {
    if (!user?.id) {
      showNotification(t('technical.vibe.signInForAgents') || 'Sign in to configure your code agents.', 'error');
      return;
    }
    if (!runnerAgentOnline) {
      showNotification(t('technical.dspherecli.offlineHint') || 'dsphere-cli is offline. Start dsphere-cli and try again.', 'error');
      return;
    }
    const clientRequestId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `open-agent-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    const quoteCliArg = (value: string) => JSON.stringify(String(value || ''));
    const workspacePath = String(agent.agentPath || '').trim();
    const directCommandParts = [
      'vibe-agent-open',
      '--agent-type',
      quoteCliArg(String(agent.agentType || '').trim()),
      '--workspace',
      quoteCliArg(workspacePath || '.'),
      '--agent-name',
      quoteCliArg(String(agent.agentName || '').trim() || String(agent.agentType || 'agent').trim())
    ];
    const normalizedAgentCliPath = String(agent.agentCliPath || '').trim();
    if (normalizedAgentCliPath) {
      directCommandParts.push('--agent-cli-path', quoteCliArg(normalizedAgentCliPath));
    }
    const normalizedPlatform = String(agent.platform || '').trim();
    if (normalizedPlatform) {
      directCommandParts.push('--platform', quoteCliArg(normalizedPlatform));
    }
    const relayMessage = directCommandParts.join(' ');
    try {
      setOpenDispatchingAgentId(agent.id);
      await api.enqueueWebCliRelay({
        message: relayMessage,
        clientRequestId,
      });
      showNotification(t('technical.vibe.openDispatched') || 'Open task dispatched to dsphere-cli.', 'success');
      let completed = false;
      for (let i = 0; i < 20; i += 1) {
         
        await new Promise((resolve) => setTimeout(resolve, 1000));
        let snap: Awaited<ReturnType<typeof api.getWebCliRelayStatus>> | null = null;
        try {
           
          snap = await api.getWebCliRelayStatus(clientRequestId);
        } catch {
          // ignore transient polling failures; continue polling
        }
        const status = String(snap?.job?.status || '').toLowerCase();
        if (!['completed', 'failed', 'cancelled'].includes(status)) continue;
        completed = true;
        if (status === 'completed' && Number(snap?.job?.exitCode ?? 0) === 0) {
          showNotification(t('technical.vibe.openCompleted') || 'Code agent opened in dsphere-cli.', 'success');
        } else if (status === 'completed') {
          showNotification(
            String(snap?.job?.errorMessage || snap?.job?.resultStderr || t('technical.vibe.openDispatchFailed') || 'Failed to open code agent in dsphere-cli.'),
            'error'
          );
        } else if (status === 'failed') {
          showNotification(
            String(snap?.job?.errorMessage || t('technical.vibe.openDispatchFailed') || 'Failed to open code agent in dsphere-cli.'),
            'error'
          );
        } else {
          showNotification(t('technical.vibe.openCancelled') || 'Open task was cancelled.', 'error');
        }
        break;
      }
      if (!completed) {
        showNotification(t('technical.vibe.openQueued') || 'Open task queued; dsphere-cli may still be processing.', 'success');
      }
      await refreshRunnerAgentStatus();
    } catch (error) {
      showNotification((error as Error)?.message || (t('technical.vibe.openDispatchFailed') || 'Failed to dispatch open task to dsphere-cli.'), 'error');
    } finally {
      setOpenDispatchingAgentId((current) => (current === agent.id ? null : current));
    }
  }, [refreshRunnerAgentStatus, runnerAgentOnline, showNotification, t, user?.id]);

  return (
    <>
      <StandardCardList
        title={t('technical.vibe.title') || 'Coding Agent'}
        subtitle={t('technical.vibe.subtitle') || 'Configure your code agent installs and manage global rule packs for all users.'}
        titleIcon={<Code2 className="text-indigo-600" size={20} />}
        searchPlaceholder={t('technical.vibe.searchAgents') || 'Search agents...'}
        searchValue={search}
        onSearchChange={setSearch}
        onSearchClear={() => setSearch('')}
        headerActions={
          <>
            <span className="text-xs text-gray-500 whitespace-nowrap">
              {(t('technical.vibe.lastSync') || 'Last Sync')}: {lastSyncStatusText}
            </span>
            <CardListActionButton
              label={agentSyncing ? (t('technical.vibe.syncing') || 'Syncing...') : (t('technical.vibe.syncNow') || 'Sync')}
              icon={agentSyncing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              onClick={() => void requestImmediateAgentSync()}
              disabled={!user?.id || agentSyncing}
            />
          </>
        }
      >
        <div className="overflow-x-auto">
          {!user?.id ? (
            <div className="px-6 py-12 text-center text-gray-500">
              {t('technical.vibe.signInForAgents') || 'Sign in to configure your code agents.'}
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                  <th className="px-6 py-4 font-medium w-[15%]">{t('technical.vibe.table.agentName') || 'Agent Name'}</th>
                  <th className="px-6 py-4 font-medium">{t('technical.vibe.table.user') || 'User'}</th>
                  <th className="px-6 py-4 font-medium">{t('technical.vibe.table.os') || 'OS'}</th>
                  <th className="px-6 py-4 font-medium">{t('technical.vibe.table.deviceName') || 'Device Name'}</th>
                  <th className="px-6 py-4 font-medium">{t('technical.vibe.table.agentPath') || 'Agent Path'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {agentsLoading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 size={16} className="animate-spin" />
                        {t('common.loading') || 'Loading...'}
                      </span>
                    </td>
                  </tr>
                ) : filteredAgents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                      {t('technical.vibe.emptyAgents') || 'No code agents yet.'}
                    </td>
                  </tr>
                ) : (
                  filteredAgents.map((a) => (
                    <tr
                      key={a.id}
                      className="group hover:bg-indigo-50/30 transition-colors cursor-pointer"
                      onClick={() => openEditAgent(a)}
                    >
                      <td className="px-6 py-4 text-sm font-medium text-gray-900 w-[15%]">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            {getAgentLogoBadge(a.agentType).logoUrl && !agentLogoLoadFailed[String(a.agentType)] ? (
                              <span
                                className={`inline-flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border ${getAgentLogoBadge(a.agentType).className}`}
                                aria-label={`${ideLabel(a.agentType)} logo`}
                              >
                                <img
                                  src={getAgentLogoBadge(a.agentType).logoUrl}
                                  alt={`${ideLabel(a.agentType)} Logo`}
                                  className="h-4 w-4 object-contain"
                                  onError={() => {
                                    const key = String(a.agentType || '');
                                    setAgentLogoLoadFailed((prev) => ({ ...prev, [key]: true }));
                                  }}
                                />
                              </span>
                            ) : (
                              <span
                                className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full border px-1.5 text-[10px] font-semibold tracking-wide ${getAgentLogoBadge(a.agentType).className}`}
                                aria-label={`${ideLabel(a.agentType)} logo`}
                              >
                                {getAgentLogoBadge(a.agentType).initials}
                              </span>
                            )}
                            <span className="truncate">{a.agentName}</span>
                          </div>
                          <div className="opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                            <ListHoverActionButton
                              label={openDispatchingAgentId === a.id ? (t('common.loading') || 'Loading...') : (t('technical.vibe.open') || 'Open')}
                              icon={openDispatchingAgentId === a.id ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
                              onClick={() => void dispatchOpenCodeAgent(a)}
                              disabled={openDispatchingAgentId === a.id || !runnerAgentOnline}
                              title={
                                runnerAgentOnline
                                  ? (t('technical.vibe.openInCli') || 'Dispatch open task to dsphere-cli')
                                  : (t('technical.dspherecli.offlineHint') || 'dsphere-cli is offline. Start dsphere-cli and try again.')
                              }
                              variant="primary"
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <TechnicalMemberAvatar
                          name={a.userName || (a.userId ? String(a.userId) : '-') || '-'}
                          avatarUrl={resolveMember(a.userId, a.userName)?.avatarUrl}
                          textClassName="text-sm text-gray-700"
                        />
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-2 text-sm text-gray-800">
                          <VibeAgentOsIcon platform={a.platform} size={18} />
                          {platformLabel(a.platform as VibeCodePlatform)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700">{formatAgentDeviceName(a)}</td>
                      <td className="px-6 py-4 text-sm text-gray-600 max-w-xs">
                        <div className="space-y-1">
                          <div className="truncate" title={a.agentPath}>
                            <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-700 mr-1.5">
                              {t('technical.vibe.table.agentPath') || 'Agent Path'}
                            </span>
                            <span>{a.agentPath || '-'}</span>
                          </div>
                          <div className="truncate text-gray-500" title={a.agentCliPath}>
                            <span className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700 mr-1.5">
                              {t('technical.vibe.table.agentCliPath') || 'Agent CLI Path'}
                            </span>
                            <span>{a.agentCliPath || '-'}</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </StandardCardList>

      <StandardDrawer
        isOpen={agentDrawerOpen}
        onClose={() => { setAgentDrawerOpen(false); setAgentTestResult('idle'); }}
        title={editingAgent?.agentName || (t('technical.vibe.drawer.viewAgent') || 'Code Agent')}
        widthClass="NormalDrawerWidth"
        headerIcon={<Code2 size={18} />}
        headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
        zIndexClass="z-50"
        readOnly
        readOnlyStyleMode="sales-overview"
      >
        {editingAgent ? (
          <div className="space-y-6">
            {/* Identity hero */}
            <div className="flex items-center gap-4">
              {(() => {
                const brand = getAgentLogoBadge(editingAgent.agentType);
                return brand.logoUrl && !agentLogoLoadFailed[editingAgent.agentType] ? (
                  <span className={`inline-flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border ${brand.className}`}>
                    <img
                      src={brand.logoUrl}
                      alt={ideLabel(editingAgent.agentType)}
                      className="h-8 w-8 object-contain"
                      onError={() => setAgentLogoLoadFailed((prev) => ({ ...prev, [editingAgent.agentType]: true }))}
                    />
                  </span>
                ) : (
                  <span className={`inline-flex h-12 w-12 items-center justify-center rounded-xl border text-sm font-bold tracking-wide ${brand.className}`}>
                    {brand.initials}
                  </span>
                );
              })()}
              <div className="min-w-0 flex-1">
                <div className="text-lg font-semibold text-gray-900 truncate">{editingAgent.agentName}</div>
                <div className="text-sm text-gray-500">
                  {ideLabel(editingAgent.agentType)} &middot; {platformLabel(editingAgent.platform as VibeCodePlatform)}
                </div>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                editingAgent.status === 'online'
                  ? 'bg-green-50 text-green-700 border border-green-200'
                  : 'bg-gray-100 text-gray-600 border border-gray-200'
              }`}>
                <span className={`h-1.5 w-1.5 rounded-full ${editingAgent.status === 'online' ? 'bg-green-500' : 'bg-gray-400'}`} />
                {editingAgent.status || t('technical.vibe.drawer.field.offline') || 'offline'}
              </span>
            </div>

            {/* Agent Configuration */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={drawerCardTitleClass}>
                <span className={drawerCardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{tt('technical.vibe.drawer.section.config', 'Agent Configuration')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.field.agentType') || 'Agent Type'}</div>
                  <div className="text-sm text-gray-900 mt-1">{ideLabel(editingAgent.agentType)}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.field.platform') || 'Platform'}</div>
                  <div className="text-sm text-gray-900 mt-1">{platformLabel(editingAgent.platform as VibeCodePlatform)}</div>
                </div>
                <div className="md:col-span-2">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.field.agentPath') || 'Agent Path'}</div>
                  <div className="text-sm text-gray-900 mt-1 break-all">{editingAgent.agentPath || '-'}</div>
                </div>
                <div className="md:col-span-2">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.field.agentCliPath') || 'Agent CLI Path'}</div>
                  <div className="text-sm text-gray-900 mt-1 break-all">{editingAgent.agentCliPath || '-'}</div>
                </div>
              </div>
            </div>

            {/* Runtime & Status */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={drawerCardTitleClass}>
                <span className={drawerCardTitleIconClass}>
                  <Cpu size={14} />
                </span>
                <span>{tt('technical.vibe.drawer.section.runtime', 'Runtime & Status')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.runtimeMode') || 'Runtime Mode'}</div>
                  <div className="text-sm text-gray-900 mt-1">{editingAgent.runtimeMode || 'local'}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.status') || 'Status'}</div>
                  <div className="mt-1">
                    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${
                      editingAgent.status === 'online' ? 'text-green-600' : 'text-gray-500'
                    }`}>
                      <span className={`h-2 w-2 rounded-full ${editingAgent.status === 'online' ? 'bg-green-500' : 'bg-gray-400'}`} />
                      {editingAgent.status || t('technical.vibe.drawer.field.offline') || 'offline'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.lastSeen') || 'Last Seen'}</div>
                  <div className="text-sm text-gray-900 mt-1">{formatRelativeTimeAgo(editingAgent.lastSeenAt)}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.owner') || 'Owner'}</div>
                  <div className="mt-1">
                    <TechnicalMemberAvatar
                      name={editingAgent.userName || (editingAgent.userId ? String(editingAgent.userId) : '-')}
                      avatarUrl={resolveMember(editingAgent.userId, editingAgent.userName)?.avatarUrl}
                      textClassName="text-sm text-gray-900"
                    />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.device') || 'Device'}</div>
                  <div className="text-sm text-gray-900 mt-1">
                    {formatAgentDeviceName(editingAgent)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.daemonId') || 'Daemon ID'}</div>
                  <div className="text-sm text-gray-900 mt-1">{editingAgent.daemonId || '-'}</div>
                </div>
                <div className="md:col-span-2">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.cliVersion') || 'CLI Version'}</div>
                  <div className="text-sm text-gray-900 mt-1">
                    {editingAgent.cliVersion ? (
                      <>
                        <code className="px-1.5 py-0.5 bg-gray-100 rounded text-xs font-mono">{editingAgent.cliVersion}</code>
                        {editingAgent.cliVersionLatest && editingAgent.cliVersionLatest !== editingAgent.cliVersion && (
                          <span className="ml-2 text-xs text-amber-600 font-medium">
                            v{editingAgent.cliVersionLatest} {t('technical.vibe.drawer.field.cliVersionAvailable') || 'available'}
                          </span>
                        )}
                      </>
                    ) : '-'}
                  </div>
                </div>
              </div>
            </div>

            {/* Connection & Diagnostics */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={drawerCardTitleClass}>
                <span className={drawerCardTitleIconClass}>
                  <BarChart3 size={14} />
                </span>
                <span>{tt('technical.vibe.drawer.section.diagnostics', 'Connection & Diagnostics')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.connectionTest') || 'Connection Test'}</div>
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      disabled={agentTesting}
                      onClick={() => void testAgentConnection()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 transition-colors"
                    >
                      {agentTesting ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                      {agentTesting ? (t('technical.vibe.drawer.field.testing') || 'Testing...') : (t('technical.vibe.drawer.field.testConnection') || 'Test Connection')}
                    </button>
                    {agentTestResult === 'success' && <span className="text-xs text-green-600 font-medium">{t('technical.vibe.drawer.field.connected') || 'Connected'}</span>}
                    {agentTestResult === 'fail' && <span className="text-xs text-red-600 font-medium">{t('technical.vibe.drawer.field.connectionFailed') || 'Failed'}</span>}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.tokenUsage') || 'Token Usage'}</div>
                  <div className="mt-2 bg-gray-50 rounded-lg border border-gray-200 px-4 py-5 flex flex-col items-center justify-center">
                    <BarChart3 size={24} className="text-gray-300 mb-1" />
                    <span className="text-sm text-gray-400">{t('technical.vibe.drawer.field.noUsageData') || 'No usage data yet'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Metadata */}
            {editingAgent.metadata && Object.keys(editingAgent.metadata).length > 0 && (
              <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                <h3 className={drawerCardTitleClass}>
                  <span className={drawerCardTitleIconClass}>
                    <Database size={14} />
                  </span>
                  <span>{tt('technical.vibe.drawer.field.metadata', 'Metadata')}</span>
                </h3>
                <pre className="bg-gray-50 rounded-lg border border-gray-200 px-4 py-3 text-xs text-gray-700 font-mono overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(editingAgent.metadata, null, 2)}
                </pre>
              </div>
            )}

            {/* Timestamps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.created') || 'Created'}</div>
                <div className="text-sm text-gray-900 mt-1">{formatDt(editingAgent.createdAt ?? undefined)}</div>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('technical.vibe.drawer.field.updated') || 'Updated'}</div>
                <div className="text-sm text-gray-900 mt-1">{formatDt(editingAgent.updatedAt ?? undefined)}</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="px-6 py-12 text-center text-gray-400">{t('technical.vibe.drawer.noAgentSelected') || 'No agent selected.'}</div>
        )}
      </StandardDrawer>
    </>
  );
};

export default TechnicalVibeCodingTab;
