import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Bot, CheckCircle, ChevronDown, ChevronRight, Chrome, Code2, Cog, Download, FolderGit2, GitBranch, Globe, List, ListChecks, ListTodo, Loader2, MousePointer2, PlayCircle, Plus, Puzzle, Terminal } from 'lucide-react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { DSphereBrowserExtensionConfig, MemberSimpleDirectoryMember, QARunnerAgent, QARunnerClientConfig, QARunnerUserConfig, VibeCodeAgentConfig, VibeCodingIdeType } from '../../types';
import { getVibeAgentBrandMeta } from '../uicontrols/VibeAgentBrand';
import { canViewPageTab } from '../../utils/accessControl';
import { TECHNICAL_CENTER_TAB_KEY, type TechnicalCenterTabId } from '../../constants/permissions';
import CardListActionButton from '../uicontrols/CardListActionButton';
import { type FileSelectPreviewItem } from '../uicontrols/FileSelectPreviewCard';
import ListHoverActionButton from '../uicontrols/ListHoverActionButton';
import PrivateOssFilePreview, { resolvePrivateOssPreviewUrl } from '../uicontrols/PrivateOssFilePreview';
import StandardCardList from '../uicontrols/StandardCardList';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardMainPage from '../uicontrols/StandardMainPage';
import TabSelector, { type TabOption } from '../uicontrols/TabSelector';
import TechnicalMemberAvatar from './TechnicalMemberAvatar';
import TechnicalCliAiModelAssignments from './TechnicalCliAiModelAssignments';
import TechnicalAutomationTasksTab from './TechnicalAutomationTasksTab';
import TechnicalKnowledgeSourcesTab from './TechnicalKnowledgeSourcesTab';
import TechnicalSourceProjectsTab from './TechnicalSourceProjectsTab';
import TechnicalVibeCodingTab from './TechnicalVibeCodingTab';
import BrowserExtensionDrawer from './dspherecli/BrowserExtensionDrawer';
import BrowserExtensionList from './dspherecli/BrowserExtensionList';
import RunnerConfigDrawer from './dspherecli/RunnerConfigDrawer';
import RunnerClientDrawer from './dspherecli/RunnerClientDrawer';
import RunnerClientList from './dspherecli/RunnerClientList';

const RUNNER_ROLE_OPTIONS: Array<QARunnerUserConfig['userRole']> = ['developer', 'reviewer', 'operator', 'admin'];
const RUNNER_CLIENT_SYSTEM_OPTIONS: Array<QARunnerClientConfig['systemType']> = [
  'WINDOWS_INTEL_X64',
  'WINDOWS_ARM_X64',
  'MACOSX_INTEL',
  'MACOSX_M'
];
const BROWSER_EXTENSION_OPTIONS: Array<DSphereBrowserExtensionConfig['browser']> = ['chrome', 'firefox', 'microsoft_edge'];
const DEFAULT_RUNNER_SETTINGS: NonNullable<QARunnerUserConfig['settings']> = {
  runnerVersion: '',
  pollIntervalMs: 5000,
  heartbeatIntervalMs: 8000,
  requestTimeoutMs: 10000,
  execTimeoutMs: 300000,
  agentRuntimeEnabled: false,
  workspaceRootDir: '.runner-workspace',
  keepRunWorkspace: false,
  verbose: false,
  headless: false,
  schedulerMaxConcurrentGlobal: 1,
  schedulerMaxConcurrentManual: 1,
  schedulerMaxConcurrentRuleScan: 1,
  schedulerMaxConcurrentRdtask: 1,
  schedulerMaxConcurrentSkillInstall: 1,
  schedulerMaxConcurrentQaRun: 1,
  schedulerMaxConcurrentWebCliRelay: 1,
  schedulerDynamicConcurrencyEnabled: false,
  schedulerPrioritySchedulingEnabled: false,
  schedulerCreditPolicyEnabled: false,
  schedulerTaskTypeLimitBrowser: 2,
  schedulerTaskTypeLimitApiFile: 8,
  schedulerTaskTypeLimitLightweight: 12,
  schedulerWorkerPoolSize: 2,
  schedulerWeightWebCliRelay: 5,
  schedulerWeightManual: 2,
  schedulerWeightRuleScan: 2,
  schedulerWeightRdtask: 2,
  schedulerWeightSkillInstall: 2,
  schedulerWeightQaRun: 3,
  relayWorkerTimeoutMs: 300000,
  relayInProcess: false,
  navigatorAdaptiveSettleEnabled: true,
  navigatorTieredVerifyEnabled: true,
  navigatorParallelCaptureEnabled: true,
  navigatorMergedPlanVerifyEnabled: false,
  navigatorIncrementalDomEnabled: true,
  navigatorPlanCacheEnabled: true,
  navigatorPersistentBridgeEnabled: false,
  navigatorSmartDomPruningEnabled: true,
  navigatorActionLookaheadEnabled: false,
  navigatorExtensionQueueEnabled: false,
  navigatorRoutePrefetchEnabled: false,
  navigatorSpeculativePlanEnabled: false,
  navigatorModelRoutingEnabled: false,
  navigatorStreamingPlanEnabled: false,
  navigatorExtensionReadinessGateEnabled: false,
  navigatorExtensionReadinessGateTimeoutMs: 8000,
  navigatorNetworkVerificationEnabled: true,
  navigatorNetworkVerificationWindowMs: 1200,
  navigatorNetworkVerificationMaxEvents: 40,
  browserNavigateFastPathEnabled: true,
  inProcessCommandChainEnabled: true,
  commandChainCheckpointEnabled: false,
  isolatedExtractorEnabled: false,
  printAiConversation: true,
  automationTimeoutMs: 180000,
  otelEnabled: false,
  otelExporter: 'console',
  otelOtlpEndpoint: '',
  uploadChunkSizeBytes: 512000,
  maxArtifactUploadBytes: 104857600,
  memoryVectorIndexEnabled: false,
  memoryVectorEmbeddingDimensions: 1536
};

const formatDateTime = (value?: string) => (value ? new Date(value).toLocaleString() : '-');
const formatFileSizeMb = (bytes?: number | null) => {
  if (bytes == null || Number.isNaN(Number(bytes))) return '-';
  const mb = Number(bytes) / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
};
const buildRunnerClientDownloadUrl = (item: Pick<QARunnerClientConfig, 'runnerFilePath' | 'runnerFileUrl'>) => {
  const filePath = String(item.runnerFilePath || '').trim();
  if (filePath) return `/api/oss/proxy?key=${encodeURIComponent(filePath)}`;
  return String(item.runnerFileUrl || '').trim();
};
const buildBrowserExtensionDownloadUrl = (item: Pick<DSphereBrowserExtensionConfig, 'filePath' | 'fileUrl'>) => {
  const filePath = String(item.filePath || '').trim();
  if (filePath) return `/api/oss/proxy?key=${encodeURIComponent(filePath)}`;
  return String(item.fileUrl || '').trim();
};
type RunnerProfileHostOs = 'windows' | 'macos' | 'linux';

const detectDefaultRunnerHostOs = (): RunnerProfileHostOs => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'windows';
  const ua = navigator.userAgent || '';
  if (/Mac|iPhone|iPad|iPod/i.test(ua) || (navigator.platform || '').includes('Mac')) return 'macos';
  if (/\bLinux\b/i.test(ua) && !/Android/i.test(ua)) return 'linux';
  return 'windows';
};

const normalizeRunnerProfileHostOs = (value?: string | null): RunnerProfileHostOs => {
  const v = String(value || '').trim().toLowerCase();
  if (v === 'macos' || v === 'darwin') return 'macos';
  if (v === 'linux') return 'linux';
  return 'windows';
};

const getRunnerProfileOsDisplayLabel = (os: RunnerProfileHostOs, translate: (key: string) => string): string => {
  if (os === 'macos') {
    const key = 'technical.dspherecli.hostOs.mac';
    const label = translate(key);
    return label !== key ? label : 'Mac';
  }
  if (os === 'linux') {
    const key = 'technical.dspherecli.hostOs.linux';
    const label = translate(key);
    return label !== key ? label : 'Linux';
  }
  const key = 'technical.dspherecli.hostOs.windows';
  const label = translate(key);
  return label !== key ? label : 'Windows';
};

const RunnerOsIcon: React.FC<{ os: RunnerProfileHostOs; size?: number }> = ({ os, size = 18 }) => {
  if (os === 'windows') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
        <path d="M3 5.548l7.206-0.98v6.953H3V5.548z" fill="#0078D4"/>
        <path d="M11.2 4.46L21 3v8.521h-9.8V4.46z" fill="#0078D4"/>
        <path d="M11.2 12.479H21V21l-9.8-1.375V12.479z" fill="#0078D4"/>
        <path d="M3 12.479h7.206v6.87L3 18.441V12.479z" fill="#0078D4"/>
      </svg>
    );
  }
  if (os === 'macos') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
        <path d="M18.71 19.5c-0.83 1.24-1.71 2.45-3.05 2.47-1.34 0.03-1.77-0.79-3.29-0.79-1.53 0-2 0.77-3.27 0.82-1.31 0.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c0.87-1.52 2.43-2.48 4.12-2.51 1.28-0.02 2.5 0.87 3.29 0.87 0.78 0 2.26-1.07 3.8-0.91 0.65 0.03 2.47 0.26 3.64 1.98-0.09 0.06-2.17 1.28-2.15 3.81 0.03 3.02 2.65 4.03 2.68 4.04-0.03 0.08-0.42 1.44-1.38 2.83M13 3.5c0.73-0.83 1.94-1.46 2.94-1.5 0.13 1.17-0.34 2.35-1.04 3.19-0.69 0.84-1.83 1.5-2.95 1.42-0.15-1.15 0.41-2.35 1.05-3.11z" fill="#555555"/>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
      <path d="M12.504 0c-0.155 0-0.312 0.015-0.47 0.043C8.082 0.693 5.424 2.457 5.424 5.235c0 2.068 1.193 3.607 3.472 4.586-1.188 0.617-2.062 1.265-2.614 1.95-0.756 0.935-1.136 2.065-1.136 3.386 0 2.696 1.928 4.843 5.37 4.843 3.3 0 5.904-2.052 5.904-5.043 0-1.404-0.456-2.543-1.356-3.398-0.678-0.638-1.543-1.076-2.608-1.41l-1.97-0.606c-1.246-0.385-1.87-0.916-1.87-1.592 0-0.874 0.81-1.524 2.11-1.524 1.532 0 2.492 0.795 2.492 2.014h3.156c0-2.673-1.88-4.441-5.47-4.441zm-0.358 12.052c1.428 0.416 2.146 1.058 2.146 1.925 0 1.128-0.978 1.938-2.336 1.938-1.52 0-2.454-0.826-2.454-2.164 0-0.864 0.45-1.47 1.33-1.802l1.314 0.103z" fill="#E95420"/>
      <circle cx="12" cy="12" r="11" stroke="#E95420" strokeWidth="1" fill="none"/>
    </svg>
  );
};

const normalizeOsTypeToHostOs = (osType: string | null | undefined): RunnerProfileHostOs | null => {
  if (!osType) return null;
  const v = osType.trim().toLowerCase();
  if (v === 'win32' || v === 'windows') return 'windows';
  if (v === 'darwin' || v === 'macos') return 'macos';
  if (v === 'linux') return 'linux';
  return null;
};

const createEmptyRunnerClientForm = () => ({
  systemType: 'WINDOWS_INTEL_X64' as QARunnerClientConfig['systemType'],
  runnerFileName: '',
  runnerFilePath: '',
  runnerFileUrl: '',
  fileSizeBytes: null as number | null
});
const createEmptyBrowserExtensionForm = () => ({
  browser: 'chrome' as DSphereBrowserExtensionConfig['browser'],
  version: '',
  fileName: '',
  filePath: '',
  fileUrl: '',
  fileSizeBytes: null as number | null
});

const TECHNICAL_CENTER_TAB_SEGMENTS: Record<TechnicalCenterTabId, string> = {
  vibe: 'vibe',
  runner: 'runner',
  sourceProjects: 'source-projects',
  browserRecording: 'browser-recording',
  automationTasks: 'automation-tasks',
  knowledgeSources: 'knowledge-sources',
};

const parseTechnicalCenterTabFromSegment = (value?: string | null): TechnicalCenterTabId | null => {
  const segment = String(value || '').trim().toLowerCase();
  if (segment === TECHNICAL_CENTER_TAB_SEGMENTS.vibe) return 'vibe';
  if (segment === TECHNICAL_CENTER_TAB_SEGMENTS.runner) return 'runner';
  if (segment === TECHNICAL_CENTER_TAB_SEGMENTS.sourceProjects) return 'sourceProjects';
  if (segment === TECHNICAL_CENTER_TAB_SEGMENTS.browserRecording) return 'automationTasks';
  if (segment === TECHNICAL_CENTER_TAB_SEGMENTS.automationTasks) return 'automationTasks';
  if (segment === TECHNICAL_CENTER_TAB_SEGMENTS.knowledgeSources) return 'knowledgeSources';
  return null;
};

const buildTechnicalCenterTabPath = (tab: TechnicalCenterTabId) => `/technical-center/${TECHNICAL_CENTER_TAB_SEGMENTS[tab]}`;

const extractMacAddressFromMetadata = (metadata?: Record<string, unknown> | null) => {
  if (!metadata || typeof metadata !== 'object') return '';
  const candidates = [
    metadata.macAddress, metadata.mac_address, metadata.mac, metadata.macAddr,
    metadata.deviceMac, metadata.device_mac, metadata.ethernetMac, metadata.primaryMacAddress,
  ];
  return candidates.map((v) => String(v || '').trim()).find(Boolean) || '';
};

const formatCodeAgentDeviceName = (agent: VibeCodeAgentConfig) => {
  const metadata = (agent.metadata || null) as Record<string, unknown> | null;
  const machineName = String(metadata?.machineName || metadata?.machine_name || agent.deviceName || '').trim();
  const macAddress = extractMacAddressFromMetadata(metadata);
  if (machineName && macAddress) return `${machineName}-${macAddress}`;
  if (machineName) return machineName;
  if (macAddress) return macAddress;
  return '-';
};

const normalizeAgentPlatformToHostOs = (platform?: string | null): RunnerProfileHostOs => {
  const v = String(platform || '').trim().toLowerCase();
  if (v === 'mac' || v === 'macos' || v === 'darwin') return 'macos';
  if (v === 'linux') return 'linux';
  return 'windows';
};

const TechnicalCenterPage: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const { topTab } = useParams<{ topTab?: string }>();
  const allowedTechTabs = useMemo(() => {
    const all: TechnicalCenterTabId[] = ['runner', 'vibe', 'sourceProjects', 'automationTasks', 'knowledgeSources'];
    return all.filter((id) => canViewPageTab(user, TECHNICAL_CENTER_TAB_KEY, id));
  }, [user]);
  const routeTechnicalTab = useMemo(
    () => parseTechnicalCenterTabFromSegment(topTab),
    [topTab]
  );

  const activeTechnicalTab = useMemo((): TechnicalCenterTabId | null => {
    if (!allowedTechTabs.length) return null;
    if (routeTechnicalTab && allowedTechTabs.includes(routeTechnicalTab)) {
      return routeTechnicalTab;
    }
    return allowedTechTabs[0];
  }, [allowedTechTabs, routeTechnicalTab]);

  useEffect(() => {
    if (activeTechnicalTab == null) return;
    const expectedPath = buildTechnicalCenterTabPath(activeTechnicalTab);
    if (location.pathname !== expectedPath) {
      navigate(expectedPath, { replace: true });
    }
  }, [activeTechnicalTab, location.pathname, navigate]);
  const [runnerListTab, setRunnerListTab] = useState<'rdtask' | 'browserExtension' | 'aiModel'>('rdtask');
  const [runnerConfig, setRunnerConfig] = useState<QARunnerUserConfig | null>(null);
  const [runnerUserConfigsList, setRunnerUserConfigsList] = useState<QARunnerUserConfig[]>([]);
  const [runnerAgentsList, setRunnerAgentsList] = useState<QARunnerAgent[]>([]);
  const [runnerLoading, setRunnerLoading] = useState(false);
  const [runnerSaving, setRunnerSaving] = useState(false);
  const [isRunnerConfigDrawerOpen, setIsRunnerConfigDrawerOpen] = useState(false);
  const [isInstallInstructionsDrawerOpen, setIsInstallInstructionsDrawerOpen] = useState(false);
  const [runnerAgentOnline, setRunnerAgentOnline] = useState(false);
  const [runnerAgentOsType, setRunnerAgentOsType] = useState<string | null>(null);
  const [runnerAgentMachineName, setRunnerAgentMachineName] = useState<string | null>(null);
  const [runnerAgentMacAddress, setRunnerAgentMacAddress] = useState<string | null>(null);
  const [runnerClientLoading, setRunnerClientLoading] = useState(false);
  const [runnerClientSaving, setRunnerClientSaving] = useState(false);
  const [runnerClients, setRunnerClients] = useState<QARunnerClientConfig[]>([]);
  const [isRunnerClientDrawerOpen, setIsRunnerClientDrawerOpen] = useState(false);
  const [editingRunnerClientId, setEditingRunnerClientId] = useState<string | null>(null);
  const [runnerClientForm, setRunnerClientForm] = useState(createEmptyRunnerClientForm());
  const [runnerClientSelectedFiles, setRunnerClientSelectedFiles] = useState<File[]>([]);
  const [runnerClientPreviewFile, setRunnerClientPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);
  const [downloadingRunnerClientId, setDownloadingRunnerClientId] = useState<string | null>(null);
  const [browserExtensionLoading, setBrowserExtensionLoading] = useState(false);
  const [browserExtensionSaving, setBrowserExtensionSaving] = useState(false);
  const [browserExtensions, setBrowserExtensions] = useState<DSphereBrowserExtensionConfig[]>([]);
  const [isBrowserExtensionDrawerOpen, setIsBrowserExtensionDrawerOpen] = useState(false);
  const [editingBrowserExtensionId, setEditingBrowserExtensionId] = useState<string | null>(null);
  const [browserExtensionForm, setBrowserExtensionForm] = useState(createEmptyBrowserExtensionForm());
  const [browserExtensionSelectedFiles, setBrowserExtensionSelectedFiles] = useState<File[]>([]);
  const [downloadingBrowserExtensionId, setDownloadingBrowserExtensionId] = useState<string | null>(null);
  const [isBrowserExtensionInstallGuideOpen, setIsBrowserExtensionInstallGuideOpen] = useState(false);
  const [memberDirectory, setMemberDirectory] = useState<MemberSimpleDirectoryMember[]>([]);
  const [runnerForm, setRunnerForm] = useState<{ jobFolderPath: string; userRole: QARunnerUserConfig['userRole']; settings: NonNullable<QARunnerUserConfig['settings']> }>({
    jobFolderPath: '',
    userRole: 'developer',
    settings: { ...DEFAULT_RUNNER_SETTINGS }
  });
  const [runnerConfigHostOs, setRunnerConfigHostOs] = useState<RunnerProfileHostOs>(() => detectDefaultRunnerHostOs());
  const [runnerConfigDrawerTab, setRunnerConfigDrawerTab] = useState<'basic' | 'runtime' | 'scheduler' | 'navigator' | 'codeAgent'>('basic');
  const [runnerConfigDrawerMode, setRunnerConfigDrawerMode] = useState<'add' | 'edit'>('edit');
  const [runnerCodeAgents, setRunnerCodeAgents] = useState<VibeCodeAgentConfig[]>([]);
  const [runnerCodeAgentsLoading, setRunnerCodeAgentsLoading] = useState(false);
  const [expandedRunnerRows, setExpandedRunnerRows] = useState<Set<string>>(new Set());
  const [agentLogoErrors, setAgentLogoErrors] = useState<Record<string, boolean>>({});

  const getI18nText = useCallback((key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  }, [t]);

  const fetchRunnerUserConfigsListRows = useCallback(async (): Promise<QARunnerUserConfig[]> => {
    if (!user?.id) return [];
    const list = await api.listQARunnerUserConfigs(String(user.id));
    return Array.isArray(list) ? list : [];
  }, [user?.id]);

  const refreshRunnerUserConfigsList = useCallback(async () => {
    if (!user?.id) {
      setRunnerUserConfigsList([]);
      setRunnerConfig(null);
      setRunnerForm({
        jobFolderPath: '',
        userRole: 'developer',
        settings: { ...DEFAULT_RUNNER_SETTINGS }
      });
      return;
    }
    try {
      setRunnerLoading(true);
      const rows = await fetchRunnerUserConfigsListRows();
      setRunnerUserConfigsList(rows);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.center.loadFailed') || 'Failed to load technical center data.', 'error');
    } finally {
      setRunnerLoading(false);
    }
  }, [fetchRunnerUserConfigsListRows, showNotification, t, user?.id]);

  const refreshRunnerAgentStatus = useCallback(async () => {
    try {
      const result = await api.getRunnerAgentStatus();
      setRunnerAgentOnline(result?.online === true);
      setRunnerAgentOsType(result?.runner?.osType || null);
      setRunnerAgentMachineName(result?.runner?.deviceName || result?.runner?.machineName || null);
      setRunnerAgentMacAddress(result?.runner?.macAddress || null);
    } catch {
      setRunnerAgentOnline(false);
      setRunnerAgentOsType(null);
      setRunnerAgentMachineName(null);
      setRunnerAgentMacAddress(null);
    }
  }, []);

  const refreshRunnerAgents = useCallback(async () => {
    if (!user?.id) {
      setRunnerAgentsList([]);
      return;
    }
    try {
      const rows = await api.listRunnerAgents(String(user.id));
      setRunnerAgentsList(Array.isArray(rows) ? rows : []);
    } catch {
      setRunnerAgentsList([]);
    }
  }, [user?.id]);

  useEffect(() => {
    void refreshRunnerUserConfigsList();
    void refreshRunnerAgentStatus();
    void refreshRunnerAgents();
  }, [refreshRunnerUserConfigsList, refreshRunnerAgentStatus, refreshRunnerAgents]);

  const runtimeOwnerByHostOs = useMemo(() => {
    const map = new Map<RunnerProfileHostOs, QARunnerAgent>();
    const sorted = [...runnerAgentsList].sort((a, b) => {
      const ta = Date.parse(String(a.lastHeartbeatAt || a.updatedAt || a.createdAt || '')) || 0;
      const tb = Date.parse(String(b.lastHeartbeatAt || b.updatedAt || b.createdAt || '')) || 0;
      return tb - ta;
    });
    sorted.forEach((agent) => {
      const host = normalizeOsTypeToHostOs(agent.osType);
      if (map.has(host)) return;
      map.set(host, agent);
    });
    return map;
  }, [runnerAgentsList]);

  useEffect(() => {
    if (!user?.id) return;
    const match = runnerUserConfigsList.find((c) => normalizeRunnerProfileHostOs(c.hostOs) === runnerConfigHostOs);
    setRunnerConfig(match || null);
    if (!isRunnerConfigDrawerOpen) {
      setRunnerForm({
        jobFolderPath: String(match?.jobFolderPath || ''),
        userRole: (match?.userRole || 'developer') as QARunnerUserConfig['userRole'],
        settings: { ...DEFAULT_RUNNER_SETTINGS, ...(match?.settings || {}) }
      });
    }
  }, [runnerUserConfigsList, runnerConfigHostOs, user?.id, isRunnerConfigDrawerOpen]);

  useEffect(() => {
    if (!isRunnerConfigDrawerOpen) return;
    let cancelled = false;
    setRunnerCodeAgentsLoading(true);
    void api.listVibeCodeAgents()
      .then((rows) => {
        if (cancelled) return;
        setRunnerCodeAgents(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (cancelled) return;
        setRunnerCodeAgents([]);
      })
      .finally(() => {
        if (!cancelled) setRunnerCodeAgentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isRunnerConfigDrawerOpen]);

  useEffect(() => {
    if (activeTechnicalTab !== 'runner' || runnerListTab !== 'rdtask' || !user?.id) return;
    let cancelled = false;
    setRunnerCodeAgentsLoading(true);
    void api.listVibeCodeAgents()
      .then((rows) => { if (!cancelled) setRunnerCodeAgents(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (!cancelled) setRunnerCodeAgents([]); })
      .finally(() => { if (!cancelled) setRunnerCodeAgentsLoading(false); });
    return () => { cancelled = true; };
  }, [activeTechnicalTab, runnerListTab, user?.id]);

  const missingRunnerProfileHostOses = useMemo((): RunnerProfileHostOs[] => {
    const have = new Set(runnerUserConfigsList.map((c) => normalizeRunnerProfileHostOs(c.hostOs)));
    return (['windows', 'macos', 'linux'] as const).filter((os) => !have.has(os));
  }, [runnerUserConfigsList]);

  const loadRunnerClients = useCallback(async () => {
    if (!user?.id) {
      setRunnerClients([]);
      return;
    }
    try {
      setRunnerClientLoading(true);
      const rows = await api.listQARunnerClientConfigs(String(user.id));
      setRunnerClients(Array.isArray(rows) ? rows : []);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.error.load') || 'Failed to load runner client configs.', 'error');
    } finally {
      setRunnerClientLoading(false);
    }
  }, [showNotification, t, user?.id]);

  useEffect(() => {
    void loadRunnerClients();
  }, [loadRunnerClients]);

  const loadBrowserExtensions = useCallback(async () => {
    if (!user?.id) {
      setBrowserExtensions([]);
      return;
    }
    try {
      setBrowserExtensionLoading(true);
      const rows = await api.listDSphereBrowserExtensionConfigs(String(user.id));
      setBrowserExtensions(Array.isArray(rows) ? rows : []);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.browserExtension.error.load') || 'Failed to load browser extension configs.', 'error');
    } finally {
      setBrowserExtensionLoading(false);
    }
  }, [showNotification, t, user?.id]);

  useEffect(() => {
    void loadBrowserExtensions();
  }, [loadBrowserExtensions]);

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

  const closeRunnerConfigDrawer = () => {
    setIsRunnerConfigDrawerOpen(false);
    setRunnerConfigDrawerMode('edit');
  };

  const handleAddRunnerConfigHostOsChange = (next: RunnerProfileHostOs) => {
    setRunnerConfigHostOs(next);
    setRunnerForm({
      jobFolderPath: '',
      userRole: 'developer',
      settings: { ...DEFAULT_RUNNER_SETTINGS }
    });
  };

  const openRunnerConfigDrawerForProfile = (hostOs: RunnerProfileHostOs) => {
    setRunnerConfigDrawerMode('edit');
    setRunnerConfigHostOs(hostOs);
    const match = runnerUserConfigsList.find((c) => normalizeRunnerProfileHostOs(c.hostOs) === hostOs);
    setRunnerForm({
      jobFolderPath: String(match?.jobFolderPath || ''),
      userRole: (match?.userRole || 'developer') as QARunnerUserConfig['userRole'],
      settings: { ...DEFAULT_RUNNER_SETTINGS, ...(match?.settings || {}) }
    });
    setRunnerConfig(match || null);
    setRunnerConfigDrawerTab('basic');
    setIsRunnerConfigDrawerOpen(true);
  };

  const saveRunnerConfig = async () => {
    const jobFolderPath = String(runnerForm.jobFolderPath || '').trim();
    if (!jobFolderPath) {
      showNotification(t('qa.dspherecli.validation.jobFolderPathRequired') || 'runner-workspace is required.', 'error');
      return;
    }
    if (!user?.id) {
      showNotification(t('technical.dspherecli.signInRequired') || 'Sign in to save runner configuration.', 'error');
      return;
    }
    try {
      setRunnerSaving(true);
      const updated = await api.updateQARunnerConfig({
        userId: String(user.id),
        hostOs: runnerConfigHostOs,
        jobFolderPath,
        userRole: String(runnerForm.userRole || 'developer'),
        settings: {
          ...runnerForm.settings,
          runnerVersion: String(runnerForm.settings.runnerVersion || '').trim(),
          workspaceRootDir: String(runnerForm.settings.workspaceRootDir || '').trim()
        }
      });
      setRunnerConfig(updated);
      setRunnerForm({
        jobFolderPath: String(updated?.jobFolderPath || ''),
        userRole: (updated?.userRole || 'developer') as QARunnerUserConfig['userRole'],
        settings: { ...DEFAULT_RUNNER_SETTINGS, ...(updated?.settings || {}) }
      });
      try {
        const rows = await fetchRunnerUserConfigsListRows();
        setRunnerUserConfigsList(rows);
      } catch {
        /* list refresh best-effort; saved row is already in `updated` */
      }
      showNotification(t('technical.center.saveSuccess') || 'Runner configuration saved.', 'success');
      closeRunnerConfigDrawer();
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.center.saveFailed') || 'Failed to save runner configuration.', 'error');
    } finally {
      setRunnerSaving(false);
    }
  };

  const openCreateRunnerClientDrawer = () => {
    setEditingRunnerClientId(null);
    setRunnerClientSelectedFiles([]);
    setRunnerClientForm(createEmptyRunnerClientForm());
    setIsRunnerClientDrawerOpen(true);
  };

  const openEditRunnerClientDrawer = (item: QARunnerClientConfig) => {
    setEditingRunnerClientId(item.id);
    setRunnerClientSelectedFiles([]);
    setRunnerClientForm({
      systemType: item.systemType || 'WINDOWS_INTEL_X64',
      runnerFileName: String(item.runnerFileName || ''),
      runnerFilePath: String(item.runnerFilePath || ''),
      runnerFileUrl: String(item.runnerFileUrl || ''),
      fileSizeBytes: item.fileSizeBytes != null ? Number(item.fileSizeBytes) : null
    });
    setIsRunnerClientDrawerOpen(true);
  };

  const uploadRunnerClientFile = async (files: File[]) => {
    const selected = Array.isArray(files) ? files[0] : null;
    if (!selected) return;
    setRunnerClientSelectedFiles([selected]);
    try {
      setRunnerClientSaving(true);
      const uploadResult = await api.uploadFile(selected, 'technical-runner-client');
      setRunnerClientForm((prev) => ({
        ...prev,
        runnerFileName: String(uploadResult?.fileName || selected.name),
        runnerFilePath: String(uploadResult?.filePath || ''),
        runnerFileUrl: String(uploadResult?.ossUrl || uploadResult?.url || ''),
        fileSizeBytes: Number(uploadResult?.size || selected.size || 0) || null
      }));
      showNotification(t('technical.dspherecli.uploadSuccess') || 'Runner file uploaded.', 'success');
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.error.upload') || 'Failed to upload runner file.', 'error');
    } finally {
      setRunnerClientSaving(false);
    }
  };

  const saveRunnerClientConfig = async () => {
    if (!user?.id) {
      showNotification(t('technical.dspherecli.signInRequired') || 'Sign in to save runner client configuration.', 'error');
      return;
    }
    const runnerFileName = String(runnerClientForm.runnerFileName || '').trim();
    const runnerFilePath = String(runnerClientForm.runnerFilePath || '').trim();
    if (!runnerFileName || !runnerFilePath) {
      showNotification(t('technical.dspherecli.error.fileRequired') || 'Runner file is required.', 'error');
      return;
    }

    try {
      setRunnerClientSaving(true);
      const saved = await api.upsertQARunnerClientConfig({
        userId: String(user.id),
        id: editingRunnerClientId || undefined,
        systemType: runnerClientForm.systemType as 'WINDOWS_INTEL_X64' | 'WINDOWS_ARM_X64' | 'MACOSX_INTEL' | 'MACOSX_M',
        runnerFileName,
        runnerFilePath,
        runnerFileUrl: String(runnerClientForm.runnerFileUrl || '').trim() || undefined,
        fileSizeBytes: runnerClientForm.fileSizeBytes != null ? Number(runnerClientForm.fileSizeBytes) : null
      });
      setRunnerClients((prev) => {
        const others = prev.filter((item) => item.id !== saved.id);
        return [saved, ...others];
      });
      setIsRunnerClientDrawerOpen(false);
      setEditingRunnerClientId(null);
      setRunnerClientForm(createEmptyRunnerClientForm());
      setRunnerClientSelectedFiles([]);
      showNotification(t('technical.dspherecli.saveSuccess') || 'Runner client config saved.', 'success');
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.error.save') || 'Failed to save runner client config.', 'error');
    } finally {
      setRunnerClientSaving(false);
    }
  };

  const downloadRunnerClient = async (item: QARunnerClientConfig) => {
    const sourceUrl = buildRunnerClientDownloadUrl(item);
    if (!sourceUrl) {
      showNotification(t('technical.dspherecli.error.downloadUrlMissing') || 'Runner file download URL is missing.', 'error');
      return;
    }
    try {
      setDownloadingRunnerClientId(String(item.id));
      const response = await fetch(sourceUrl, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(t('technical.dspherecli.error.download') || 'Failed to download runner file.');
      }
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = String(item.runnerFileName || 'runner-client');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.error.download') || 'Failed to download runner file.', 'error');
    } finally {
      setDownloadingRunnerClientId(null);
    }
  };

  const openCreateBrowserExtensionDrawer = () => {
    setEditingBrowserExtensionId(null);
    setBrowserExtensionSelectedFiles([]);
    setBrowserExtensionForm(createEmptyBrowserExtensionForm());
    setIsBrowserExtensionDrawerOpen(true);
  };

  const openEditBrowserExtensionDrawer = (item: DSphereBrowserExtensionConfig) => {
    setEditingBrowserExtensionId(item.id);
    setBrowserExtensionSelectedFiles([]);
    setBrowserExtensionForm({
      browser: item.browser || 'chrome',
      version: String(item.version || ''),
      fileName: String(item.fileName || ''),
      filePath: String(item.filePath || ''),
      fileUrl: String(item.fileUrl || ''),
      fileSizeBytes: item.fileSizeBytes != null ? Number(item.fileSizeBytes) : null
    });
    setIsBrowserExtensionDrawerOpen(true);
  };

  const uploadBrowserExtensionZip = async (files: File[]) => {
    const selected = Array.isArray(files) ? files[0] : null;
    if (!selected) return;
    if (!String(selected.name || '').toLowerCase().endsWith('.zip')) {
      showNotification(t('technical.dspherecli.browserExtension.error.zipRequired') || 'Please upload a ZIP file.', 'error');
      return;
    }
    setBrowserExtensionSelectedFiles([selected]);
    try {
      setBrowserExtensionSaving(true);
      const uploadResult = await api.uploadFile(selected, 'technical-browser-extension');
      setBrowserExtensionForm((prev) => ({
        ...prev,
        fileName: String(uploadResult?.fileName || selected.name),
        filePath: String(uploadResult?.filePath || ''),
        fileUrl: String(uploadResult?.ossUrl || uploadResult?.url || ''),
        fileSizeBytes: Number(uploadResult?.size || selected.size || 0) || null
      }));
      showNotification(t('technical.dspherecli.browserExtension.uploadSuccess') || 'Browser extension ZIP uploaded.', 'success');
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.browserExtension.error.upload') || 'Failed to upload browser extension ZIP.', 'error');
    } finally {
      setBrowserExtensionSaving(false);
    }
  };

  const saveBrowserExtensionConfig = async () => {
    if (!user?.id) {
      showNotification(t('technical.dspherecli.signInRequired') || 'Sign in to save browser extension configuration.', 'error');
      return;
    }
    const version = String(browserExtensionForm.version || '').trim();
    const fileName = String(browserExtensionForm.fileName || '').trim();
    const filePath = String(browserExtensionForm.filePath || '').trim();
    if (!version || !fileName || !filePath) {
      showNotification(t('technical.dspherecli.browserExtension.error.required') || 'Version and ZIP file are required.', 'error');
      return;
    }
    if (!fileName.toLowerCase().endsWith('.zip')) {
      showNotification(t('technical.dspherecli.browserExtension.error.zipRequired') || 'ZIP file is required.', 'error');
      return;
    }
    try {
      setBrowserExtensionSaving(true);
      const saved = await api.upsertDSphereBrowserExtensionConfig({
        userId: String(user.id),
        id: editingBrowserExtensionId || undefined,
        browser: browserExtensionForm.browser as 'chrome' | 'firefox' | 'microsoft_edge',
        version,
        fileName,
        filePath,
        fileUrl: String(browserExtensionForm.fileUrl || '').trim() || undefined,
        fileSizeBytes: browserExtensionForm.fileSizeBytes != null ? Number(browserExtensionForm.fileSizeBytes) : null
      });
      setBrowserExtensions((prev) => {
        const others = prev.filter((item) => item.id !== saved.id);
        return [saved, ...others];
      });
      setIsBrowserExtensionDrawerOpen(false);
      setEditingBrowserExtensionId(null);
      setBrowserExtensionForm(createEmptyBrowserExtensionForm());
      setBrowserExtensionSelectedFiles([]);
      showNotification(t('technical.dspherecli.browserExtension.saveSuccess') || 'Browser extension config saved.', 'success');
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.browserExtension.error.save') || 'Failed to save browser extension config.', 'error');
    } finally {
      setBrowserExtensionSaving(false);
    }
  };

  const downloadBrowserExtension = async (item: DSphereBrowserExtensionConfig) => {
    const sourceUrl = buildBrowserExtensionDownloadUrl(item);
    if (!sourceUrl) {
      showNotification(t('technical.dspherecli.browserExtension.error.downloadUrlMissing') || 'Browser extension ZIP download URL is missing.', 'error');
      return;
    }
    try {
      setDownloadingBrowserExtensionId(String(item.id));
      const response = await fetch(sourceUrl, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(t('technical.dspherecli.browserExtension.error.download') || 'Failed to download browser extension ZIP.');
      }
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = String(item.fileName || 'dsphere-browser-extension.zip');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.dspherecli.browserExtension.error.download') || 'Failed to download browser extension ZIP.', 'error');
    } finally {
      setDownloadingBrowserExtensionId(null);
    }
  };

  const runnerTabs = useMemo(() => ([
    {
      id: 'rdtask',
      label: t('technical.runner.tab.rdtask') || 'Runner Config'
    },
    {
      id: 'browserExtension',
      label: t('technical.runner.tab.browserExtension') || 'DSphere Browser Extension'
    },
    {
      id: 'aiModel',
      label: t('technical.runner.tab.aiModel') || 'AI Model'
    }
  ]), [t]);

  const getRunnerClientSystemLabel = useCallback((value?: string) => {
    const key = `technical.dspherecli.systemType.${String(value || '')}`;
    const translated = t(key);
    if (translated && translated !== key) return translated;
    switch (String(value || '')) {
      case 'WINDOWS_INTEL_X64':
        return 'Windows Intel x64';
      case 'WINDOWS_ARM_X64':
        return 'Windows Arm x64';
      case 'MACOSX_INTEL':
        return 'MACOSX INTEL';
      case 'MACOSX_M':
        return 'MACOSX M';
      default:
        return String(value || '-');
    }
  }, [t]);

  const getBrowserExtensionLabel = useCallback((value?: string) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'chrome') return t('technical.dspherecli.browserExtension.browser.chrome') || 'Chrome';
    if (normalized === 'firefox') return t('technical.dspherecli.browserExtension.browser.firefox') || 'Firefox';
    if (normalized === 'microsoft_edge' || normalized === 'edge') return t('technical.dspherecli.browserExtension.browser.microsoftEdge') || 'Microsoft Edge';
    return value || '-';
  }, [t]);

  const memberMap = useMemo(() => {
    const map = new Map<string, MemberSimpleDirectoryMember>();
    memberDirectory.forEach((member) => {
      map.set(String(member.id), member);
    });
    return map;
  }, [memberDirectory]);

  const runnerClientPersistedFiles = useMemo<FileSelectPreviewItem[]>(() => {
    const runnerFileName = String(runnerClientForm.runnerFileName || '').trim();
    const runnerFilePath = String(runnerClientForm.runnerFilePath || '').trim();
    if (!runnerFileName || !runnerFilePath) return [];
    return [{
      id: runnerFilePath,
      name: runnerFileName,
      hint: runnerClientForm.fileSizeBytes != null ? formatFileSizeMb(runnerClientForm.fileSizeBytes) : undefined,
      onPreview: () => {
        const previewUrl = resolvePrivateOssPreviewUrl(
          { filePath: runnerClientForm.runnerFilePath, fileUrl: runnerClientForm.runnerFileUrl },
          String(user?.id || '')
        );
        if (!previewUrl) return;
        setRunnerClientPreviewFile({
          url: previewUrl,
          name: runnerFileName,
          type: ''
        });
      }
    }];
  }, [runnerClientForm.fileSizeBytes, runnerClientForm.runnerFileName, runnerClientForm.runnerFilePath, runnerClientForm.runnerFileUrl, user?.id]);

  const browserExtensionPersistedFiles = useMemo<FileSelectPreviewItem[]>(() => {
    const fileName = String(browserExtensionForm.fileName || '').trim();
    const filePath = String(browserExtensionForm.filePath || '').trim();
    if (!fileName || !filePath) return [];
    return [{
      id: filePath,
      name: fileName,
      hint: browserExtensionForm.fileSizeBytes != null ? formatFileSizeMb(browserExtensionForm.fileSizeBytes) : undefined
    }];
  }, [browserExtensionForm.fileName, browserExtensionForm.filePath, browserExtensionForm.fileSizeBytes]);

  const technicalCenterTabSelectorTabs = useMemo<TabOption[]>(
    () =>
      [
        { id: 'runner', label: t('technical.center.selector.runner') || 'dsphere-cli', icon: <PlayCircle size={16} /> },
        { id: 'vibe', label: t('technical.center.selector.vibe') || 'Coding Agent', icon: <Code2 size={16} /> },
        { id: 'sourceProjects', label: t('technical.center.selector.sourceProjects') || 'Source Project', icon: <FolderGit2 size={16} /> },
        { id: 'automationTasks', label: t('technical.center.selector.automationTasks') || 'Automation Tasks', icon: <ListTodo size={16} /> },
        { id: 'knowledgeSources', label: t('technical.center.selector.knowledgeSources') || 'Knowledge Sources', icon: <BookOpen size={16} /> },
      ].filter((tab) => allowedTechTabs.includes(tab.id as TechnicalCenterTabId)),
    [allowedTechTabs, t],
  );

  if (activeTechnicalTab == null) {
    return <Navigate to="/home" replace />;
  }

  return (
    <StandardMainPage
      pageIcon={<Code2 className="text-indigo-600" size={22} />}
      title={t('technical.center.title') || 'Technical Center'}
      subtitle={t('technical.center.subtitle') || 'Configure dsphere-cli settings and Vibe Coding IDE rule profiles.'}
      middleClassName="space-y-6"
      topRightTabSelector={
        allowedTechTabs.length > 1 ? (
          <TabSelector
            tabs={technicalCenterTabSelectorTabs}
            activeTab={activeTechnicalTab}
            onTabChange={(id) => navigate(buildTechnicalCenterTabPath(id as TechnicalCenterTabId))}
          />
        ) : undefined
      }
    >
      {activeTechnicalTab === 'runner' ? (
      <StandardCardList
        title={t('technical.center.selector.runner') || 'dsphere-cli'}
        subtitle={t('technical.dspherecli.runnerCardSubtitle') || 'Your DSphere CLI settings (per signed-in user). Separate runner-workspace paths per Windows, Mac, or Linux profile.'}
        titleIcon={<Code2 className="text-indigo-600" size={20} />}
        tabs={runnerTabs}
        activeTab={runnerListTab}
        onTabChange={(tabId) => setRunnerListTab(tabId as 'rdtask' | 'browserExtension' | 'aiModel')}
        headerActions={(
          <>
            {runnerListTab === 'browserExtension' ? (
              <>
                <CardListActionButton
                  label={t('technical.dspherecli.installGuideButton') || 'Install Guide'}
                  icon={<Download size={16} />}
                  onClick={() => setIsBrowserExtensionInstallGuideOpen(true)}
                />
                <CardListActionButton
                  label={t('common.add') || 'Add'}
                  icon={<Plus size={16} />}
                  onClick={openCreateBrowserExtensionDrawer}
                  disabled={!user?.id}
                />
              </>
            ) : runnerListTab === 'rdtask' ? (
              <CardListActionButton
                label={t('technical.dspherecli.installGuideButton') || 'Install Guide'}
                icon={<Download size={16} />}
                onClick={() => setIsInstallInstructionsDrawerOpen(true)}
              />
            ) : null}
          </>
        )}
      >
        {runnerListTab === 'rdtask' ? (
          !user?.id ? (
            <div className="px-6 py-12 text-center text-gray-500">
              {t('technical.dspherecli.signInRequired') || 'Sign in to view and edit DSphere CLI configuration.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                    <th className="px-3 py-4 w-10" />
                    <th className="px-6 py-4 font-medium">
                      {t('technical.dspherecli.userConfigTable.createdBy') || 'Created By'}
                    </th>
                    <th className="px-6 py-4 font-medium">
                      {t('technical.dspherecli.userConfigTable.os') || 'OS'}
                    </th>
                    <th className="px-6 py-4 font-medium">
                      {t('technical.dspherecli.userConfigTable.status') || 'Status'}
                    </th>
                    <th className="px-6 py-4 font-medium">
                      {t('technical.dspherecli.userConfigTable.deviceName') || 'Device Name'}
                    </th>
                    <th className="px-6 py-4 font-medium">
                      {t('technical.dspherecli.userConfigTable.createdAt') || 'Created Time'}
                    </th>
                    <th className="px-6 py-4 font-medium">
                      {t('technical.dspherecli.userConfigTable.updatedAt') || 'Updated Time'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {runnerLoading ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                        <span className="inline-flex items-center gap-2">
                          <Loader2 size={16} className="animate-spin" />
                          {t('common.loading') || 'Loading...'}
                        </span>
                      </td>
                    </tr>
                  ) : runnerUserConfigsList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                            {t('technical.dspherecli.userConfigTable.empty') || 'No CLI configurations yet. Install dsphere-cli on a device to auto-create one.'}
                      </td>
                    </tr>
                  ) : (
                    runnerUserConfigsList.map((row) => {
                      const hostKey = normalizeRunnerProfileHostOs(row.hostOs);
                      const osLabel = getRunnerProfileOsDisplayLabel(hostKey, t);
                      const runtimeOwner = runtimeOwnerByHostOs.get(hostKey);
                      const creatorId = runtimeOwner?.userId || null;
                      const creatorMember = creatorId != null ? memberMap.get(String(creatorId)) : undefined;
                      const createdBy = String(runtimeOwner?.userName || creatorMember?.name || '').trim() || (creatorId ? `#${creatorId}` : '-');
                      const agentHostOs = normalizeOsTypeToHostOs(runnerAgentOsType);
                      const isOnline = runnerAgentOnline && agentHostOs === hostKey;
                      const isExpanded = expandedRunnerRows.has(row.id);
                      const rowCodeAgents = runnerCodeAgents.filter(
                        (a) => normalizeAgentPlatformToHostOs(a.platform) === hostKey
                      );
                      return (
                        <React.Fragment key={row.id}>
                          <tr
                            className="group hover:bg-indigo-50/30 transition-colors cursor-pointer"
                            onClick={() => openRunnerConfigDrawerForProfile(hostKey)}
                          >
                            <td
                              className="px-3 py-4 text-center"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedRunnerRows((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(row.id)) next.delete(row.id);
                                  else next.add(row.id);
                                  return next;
                                });
                              }}
                            >
                              <button
                                type="button"
                                className="p-1 rounded hover:bg-indigo-100 text-gray-400 hover:text-indigo-600 transition-colors"
                                title={isExpanded ? 'Collapse code agents' : 'Expand code agents'}
                              >
                                {isExpanded
                                  ? <ChevronDown size={15} />
                                  : <ChevronRight size={15} />}
                              </button>
                            </td>
                            <td className="px-6 py-4">
                              <TechnicalMemberAvatar
                                name={createdBy}
                                avatarUrl={creatorMember?.avatarUrl}
                                textClassName="text-sm text-gray-700"
                              />
                            </td>
                            <td className="px-6 py-4">
                              <span className="inline-flex items-center gap-2 text-sm text-gray-800">
                                <RunnerOsIcon os={hostKey} size={18} />
                                {osLabel}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${
                                isOnline
                                  ? 'bg-green-50 text-green-700'
                                  : 'bg-gray-100 text-gray-500'
                              }`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-green-500' : 'bg-gray-400'}`} />
                                {isOnline
                                  ? (t('technical.dspherecli.userConfigTable.statusOnline') || 'Online')
                                  : (t('technical.dspherecli.userConfigTable.statusOffline') || 'Offline')
                                }
                              </span>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">{isOnline ? (() => { const name = runnerAgentMachineName || ''; const mac = runnerAgentMacAddress || ''; return (name && mac) ? `${name}-${mac}` : (name || '-'); })() : '-'}</td>
                            <td className="px-6 py-4 text-sm text-gray-500">{formatDateTime(row.createdAt || undefined)}</td>
                            <td className="px-6 py-4 text-sm text-gray-500">
                              <div className="flex items-center justify-between gap-2">
                                <span>{formatDateTime(row.updatedAt || undefined)}</span>
                                <div className="opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                                  <ListHoverActionButton
                                    label={t('common.detail') || 'Detail'}
                                    icon={<List size={12} />}
                                    onClick={() => openRunnerConfigDrawerForProfile(hostKey)}
                                    title={t('technical.dspherecli.openConfigDetail') || 'Open runtime configuration detail'}
                                    variant="neutral"
                                  />
                                </div>
                              </div>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-indigo-50/40 border-b border-indigo-100">
                              <td colSpan={7} className="px-6 py-4">
                                <div className="flex items-center gap-2 mb-3">
                                  <Bot size={14} className="text-indigo-500" />
                                  <span className="text-xs font-semibold text-indigo-700 uppercase tracking-wide">
                                    Code Agents
                                  </span>
                                  {runnerCodeAgentsLoading && (
                                    <Loader2 size={12} className="animate-spin text-gray-400" />
                                  )}
                                  {!runnerCodeAgentsLoading && (
                                    <span className="text-xs text-gray-400">({rowCodeAgents.length})</span>
                                  )}
                                </div>
                                {runnerCodeAgentsLoading ? null : rowCodeAgents.length === 0 ? (
                                  <p className="text-xs text-gray-400 italic">No code agents detected for this platform.</p>
                                ) : (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {rowCodeAgents.map((agent) => {
                                      const brand = getVibeAgentBrandMeta(agent.agentType as VibeCodingIdeType);
                                      const logoKey = String(agent.agentType);
                                      const agentStatus = String(agent.status || '').toLowerCase();
                                      const isAgentOnline = agentStatus === 'online';
                                      const deviceLabel = formatCodeAgentDeviceName(agent);
                                      return (
                                        <div
                                          key={agent.id}
                                          className="flex items-center gap-2.5 bg-white rounded-lg border border-gray-200 px-3 py-2.5 shadow-sm"
                                        >
                                          {brand.logoUrl && !agentLogoErrors[logoKey] ? (
                                            <img
                                              src={brand.logoUrl}
                                              alt={agent.agentName}
                                              className="w-6 h-6 rounded object-cover border border-gray-100 flex-shrink-0"
                                              onError={() => setAgentLogoErrors((prev) => ({ ...prev, [logoKey]: true }))}
                                            />
                                          ) : (
                                            <Bot size={18} className="text-gray-400 flex-shrink-0" />
                                          )}
                                          <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="text-sm font-medium text-gray-800 truncate">{agent.agentName}</span>
                                              <span className={`inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded-full flex-shrink-0 ${
                                                isAgentOnline
                                                  ? 'bg-green-50 text-green-700'
                                                  : 'bg-gray-100 text-gray-500'
                                              }`}>
                                                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${isAgentOnline ? 'bg-green-500' : 'bg-gray-400'}`} />
                                                {isAgentOnline ? 'Online' : 'Offline'}
                                              </span>
                                            </div>
                                            <p className="text-xs text-gray-500 truncate mt-0.5">{deviceLabel}</p>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        {runnerListTab === 'aiModel' ? <TechnicalCliAiModelAssignments /> : null}
        {runnerListTab === 'browserExtension' ? (
          <BrowserExtensionList
            t={t}
            loading={browserExtensionLoading}
            rows={browserExtensions}
            downloadingId={downloadingBrowserExtensionId}
            memberMap={memberMap}
            onEdit={openEditBrowserExtensionDrawer}
            onDownload={downloadBrowserExtension}
            getBrowserLabel={getBrowserExtensionLabel}
            formatDateTime={formatDateTime}
            formatFileSizeMb={formatFileSizeMb}
          />
        ) : null}
      </StandardCardList>
      ) : null}
      {activeTechnicalTab === 'sourceProjects' ? <TechnicalSourceProjectsTab /> : null}
      {activeTechnicalTab === 'vibe' ? <TechnicalVibeCodingTab /> : null}
      {activeTechnicalTab === 'automationTasks' ? <TechnicalAutomationTasksTab /> : null}
      {activeTechnicalTab === 'knowledgeSources' ? <TechnicalKnowledgeSourcesTab /> : null}

      <RunnerClientDrawer
        t={t}
        isOpen={isRunnerClientDrawerOpen}
        editingId={editingRunnerClientId}
        saving={runnerClientSaving}
        form={runnerClientForm}
        setForm={setRunnerClientForm}
        selectedFiles={runnerClientSelectedFiles}
        persistedFiles={runnerClientPersistedFiles}
        systemOptions={RUNNER_CLIENT_SYSTEM_OPTIONS}
        getSystemLabel={getRunnerClientSystemLabel}
        onClose={() => setIsRunnerClientDrawerOpen(false)}
        onSave={saveRunnerClientConfig}
        onSelectFiles={uploadRunnerClientFile}
      />

      <BrowserExtensionDrawer
        t={t}
        isOpen={isBrowserExtensionDrawerOpen}
        editingId={editingBrowserExtensionId}
        saving={browserExtensionSaving}
        form={browserExtensionForm}
        setForm={setBrowserExtensionForm}
        selectedFiles={browserExtensionSelectedFiles}
        persistedFiles={browserExtensionPersistedFiles}
        browserOptions={BROWSER_EXTENSION_OPTIONS}
        getBrowserLabel={getBrowserExtensionLabel}
        onClose={() => setIsBrowserExtensionDrawerOpen(false)}
        onSave={saveBrowserExtensionConfig}
        onSelectFiles={uploadBrowserExtensionZip}
      />
      <RunnerConfigDrawer
        t={t}
        getI18nText={getI18nText}
        isOpen={isRunnerConfigDrawerOpen}
        onClose={closeRunnerConfigDrawer}
        mode={runnerConfigDrawerMode}
        tab={runnerConfigDrawerTab}
        setTab={setRunnerConfigDrawerTab}
        saving={runnerSaving}
        form={runnerForm}
        setForm={setRunnerForm}
        roleOptions={RUNNER_ROLE_OPTIONS}
        missingHostOses={missingRunnerProfileHostOses}
        hostOs={runnerConfigHostOs}
        onHostOsChange={handleAddRunnerConfigHostOsChange}
        getHostOsDisplayLabel={(os) => getRunnerProfileOsDisplayLabel(os, t)}
        onSave={saveRunnerConfig}
        codeAgents={runnerCodeAgents}
        codeAgentsLoading={runnerCodeAgentsLoading}
        formatDateTime={formatDateTime}
      />

      <PrivateOssFilePreview
        file={runnerClientPreviewFile}
        onClose={() => setRunnerClientPreviewFile(null)}
      />

      {/* DSphere CLI Install Instructions */}
      <StandardDrawer
        isOpen={isInstallInstructionsDrawerOpen}
        onClose={() => setIsInstallInstructionsDrawerOpen(false)}
        title={t('technical.dspherecli.install.drawerTitle') || 'DSphere CLI Install Guide'}
        widthClass="NormalDrawerWidth"
        headerIcon={<Terminal size={18} />}
        headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
        zIndexClass="z-50"
        readOnly
        readOnlyStyleMode="sales-overview"
      >
        <div className="space-y-6">
          {/* Prerequisites */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <ListChecks size={16} className="text-blue-500" />
              {t('technical.dspherecli.install.section.prerequisites') || 'Prerequisites'}
            </h3>
            <ul className="space-y-2 text-sm text-gray-900">
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                {t('technical.dspherecli.install.prereq.node') || 'Node.js 20+ recommended (Node 22 preferred)'}
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                {t('technical.dspherecli.install.prereq.server') || 'Backend server running and reachable from this machine'}
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                {t('technical.dspherecli.install.prereq.token') || 'Runner token (if your backend enforces auth)'}
              </li>
            </ul>
          </div>

          {/* Development Install */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <GitBranch size={16} className="text-green-500" />
              {t('technical.dspherecli.install.section.devInstall') || 'Development Install (From Source)'}
            </h3>
            <pre className="bg-gray-900 text-green-400 rounded-lg px-4 py-3 text-sm font-mono overflow-x-auto whitespace-pre">
              {'cd dsphere-cli\nnpm run build\nnpm link'}
            </pre>
            <p className="mt-3 text-xs text-gray-500">
              {t('technical.dspherecli.install.devInstallHint') || 'npm run build performs a full dependency bootstrap: installs Node.js packages and Python packages used by computer control.'}
            </p>
          </div>

          {/* Verify Installation */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <CheckCircle size={16} className="text-emerald-500" />
              {t('technical.dspherecli.install.section.verify') || 'Verify Installation'}
            </h3>
            <pre className="bg-gray-900 text-green-400 rounded-lg px-4 py-3 text-sm font-mono overflow-x-auto whitespace-pre">
              {'dsphere doctor\ndsphere help'}
            </pre>
            <p className="mt-3 text-xs text-gray-500">
              {t('technical.dspherecli.install.verifyHint') || 'If you prefer not to link globally, commands are also available via: node src/cli.js help'}
            </p>
          </div>

          {/* Post-Install Setup */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <Cog size={16} className="text-indigo-500" />
              {t('technical.dspherecli.install.section.postInstall') || 'Post-Install Setup'}
            </h3>
            <div className="grid grid-cols-1 gap-4">
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t('technical.dspherecli.install.step.signIn') || '1. Sign In'}
                </div>
                <pre className="mt-1 bg-gray-900 text-green-400 rounded-lg px-4 py-3 text-sm font-mono overflow-x-auto">
                  {'dsphere login'}
                </pre>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t('technical.dspherecli.install.step.startDaemon') || '2. Start Daemon'}
                </div>
                <pre className="mt-1 bg-gray-900 text-green-400 rounded-lg px-4 py-3 text-sm font-mono overflow-x-auto">
                  {'dsphere start'}
                </pre>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t('technical.dspherecli.install.step.addConfig') || '3. Add Configuration'}
                </div>
                <div className="text-sm text-gray-900 mt-1">
                  {t('technical.dspherecli.install.step.addConfigHint') || 'Open this page, click "Add Config" to create a runner profile for your OS, then set your job folder path and user role.'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </StandardDrawer>

      {/* DSphere Browser Extension Install Guide */}
      <StandardDrawer
        isOpen={isBrowserExtensionInstallGuideOpen}
        onClose={() => setIsBrowserExtensionInstallGuideOpen(false)}
        title={t('technical.browserExtension.install.drawerTitle') || 'Browser Extension Install Guide'}
        widthClass="NormalDrawerWidth"
        headerIcon={<Puzzle size={18} />}
        headerGradientClass="bg-gradient-to-r from-purple-600 to-purple-700"
        zIndexClass="z-50"
        readOnly
        readOnlyStyleMode="sales-overview"
      >
        <div className="space-y-6">
          {/* Supported Browsers */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <Globe size={16} className="text-blue-500" />
              {t('technical.browserExtension.install.section.supportedBrowsers') || 'Supported Browsers'}
            </h3>
            <ul className="space-y-2 text-sm text-gray-900">
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                {t('technical.browserExtension.install.browser.chrome') || 'Google Chrome (recommended)'}
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-orange-500 shrink-0" />
                {t('technical.browserExtension.install.browser.firefox') || 'Mozilla Firefox'}
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-cyan-500 shrink-0" />
                {t('technical.browserExtension.install.browser.edge') || 'Microsoft Edge'}
              </li>
            </ul>
          </div>

          {/* Development Install */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <GitBranch size={16} className="text-orange-500" />
              {t('technical.browserExtension.install.section.devInstall') || 'Development Install (From Source)'}
            </h3>
            <pre className="bg-gray-900 text-green-400 rounded-lg px-4 py-3 text-sm font-mono overflow-x-auto whitespace-pre">
              {'cd dsphere-browser-extension\nnpm install\nnpm run build\nnpm run package'}
            </pre>
            <p className="mt-3 text-xs text-gray-500">
              {t('technical.browserExtension.install.devInstallHint') || 'Build output will be in the dist/ folder. Load this folder as an unpacked extension in Chrome/Edge.'}
            </p>
          </div>

          {/* Chrome Installation */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <Chrome size={16} className="text-blue-500" />
              {t('technical.browserExtension.install.section.chromeInstall') || 'Chrome / Edge Installation'}
            </h3>
            <div className="space-y-3">
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t('technical.browserExtension.install.chrome.step1') || '1. Open Extensions Page'}
                </div>
                <pre className="mt-1 bg-gray-900 text-green-400 rounded-lg px-4 py-3 text-sm font-mono overflow-x-auto">
                  {'chrome://extensions'}
                </pre>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t('technical.browserExtension.install.chrome.step2') || '2. Enable Developer Mode'}
                </div>
                <div className="text-sm text-gray-900 mt-1">
                  {t('technical.browserExtension.install.chrome.step2Hint') || 'Toggle the "Developer mode" switch in the top right corner.'}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t('technical.browserExtension.install.chrome.step3') || '3. Load Unpacked Extension'}
                </div>
                <div className="text-sm text-gray-900 mt-1">
                  {t('technical.browserExtension.install.chrome.step3Hint') || 'Click "Load unpacked" and select the extracted extension folder.'}
                </div>
              </div>
            </div>
          </div>

          {/* Verify & Configure */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <CheckCircle size={16} className="text-emerald-500" />
              {t('technical.browserExtension.install.section.verify') || 'Verify & Configure'}
            </h3>
            <div className="space-y-3 text-sm text-gray-900">
              <p>{t('technical.browserExtension.install.verify.step1') || '1. The DSphere extension icon should appear in your browser toolbar.'}</p>
              <p>{t('technical.browserExtension.install.verify.step2') || '2. Click the extension icon and sign in with your DSphere account.'}</p>
              <p>{t('technical.browserExtension.install.verify.step3') || '3. Configure the server URL to point to your DSphere backend.'}</p>
            </div>
          </div>

          {/* Usage */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
              <MousePointer2 size={16} className="text-indigo-500" />
              {t('technical.browserExtension.install.section.usage') || 'Usage'}
            </h3>
            <div className="space-y-3 text-sm text-gray-900">
              <p>{t('technical.browserExtension.install.usage.record') || 'Use the extension to record browser interactions for automation tasks.'}</p>
              <p>{t('technical.browserExtension.install.usage.relay') || 'The extension enables browser relay for dsphere-cli automation commands.'}</p>
              <p className="text-xs text-gray-500">
                {t('technical.browserExtension.install.usage.hint') || 'Ensure dsphere-cli is running with "dsphere start" before using browser automation features.'}
              </p>
            </div>
          </div>
        </div>
      </StandardDrawer>
    </StandardMainPage>
  );
};

export default TechnicalCenterPage;
