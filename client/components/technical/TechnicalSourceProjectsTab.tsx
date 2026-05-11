import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FolderGit2, Loader2, Plus, Save, Info, Settings2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { MemberSimpleDirectoryMember, ProductLine, QARunnerAgent, QARunnerLocalProject } from '../../types';
import CardListActionButton from '../uicontrols/CardListActionButton';
import CLIRuntimeSelect, { CLIRuntimeOption } from '../uicontrols/CLIRuntimeSelect';
import { filterRunnerAgentsForCliRuntimeSelect } from '../../utils/runnerAgentsForCliRuntimeSelect';
import PlainTextInput from '../uicontrols/PlainTextInput';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import StandardCardList from '../uicontrols/StandardCardList';
import StandardCombox from '../uicontrols/StandardCombox';
import StandardDrawer from '../uicontrols/StandardDrawer';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

type SourceProjectSystemType = 'windows' | 'macos' | 'linux';

type SourceProjectFormState = {
  productLineId: string;
  productLine: string;
  systemType: SourceProjectSystemType;
  runnerAgentId: string;
  projectPath: string;
};

const createEmptySourceProjectForm = (): SourceProjectFormState => ({
  productLineId: '',
  productLine: '',
  systemType: 'windows',
  runnerAgentId: '',
  projectPath: '',
});

const deriveProjectNameFromPath = (projectPath: string) => {
  const normalized = String(projectPath || '').trim();
  if (!normalized) return 'source-project';
  const segments = normalized.split(/[\\/]+/).filter(Boolean);
  return String(segments[segments.length - 1] || '').trim() || 'source-project';
};

const normalizeOsTypeToHostOs = (osType: string | null | undefined): SourceProjectSystemType => {
  const v = String(osType || '').trim().toLowerCase();
  if (v === 'darwin' || v === 'mac' || v === 'macos') return 'macos';
  if (v === 'linux') return 'linux';
  return 'windows';
};

const RunnerOsIcon: React.FC<{ os: SourceProjectSystemType; size?: number }> = ({ os, size = 18 }) => {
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

const TechnicalSourceProjectsTab: React.FC = () => {
  const { t } = useLanguage();
  const tt = useCallback((key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  }, [t]);
  const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
  const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const navigate = useNavigate();
  const [rows, setRows] = useState<QARunnerLocalProject[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SourceProjectFormState>(createEmptySourceProjectForm());
  const [memberDirectory, setMemberDirectory] = useState<MemberSimpleDirectoryMember[]>([]);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [runnerAgents, setRunnerAgents] = useState<QARunnerAgent[]>([]);

  const systemTypeOptions = useMemo(
    () => [
      { value: 'windows', label: t('technical.dspherecli.hostOs.windows') || 'Windows' },
      { value: 'macos', label: t('technical.dspherecli.hostOs.mac') || 'Mac' },
      { value: 'linux', label: t('technical.dspherecli.hostOs.linux') || 'Linux' },
    ],
    [t]
  );

  const memberMap = useMemo(() => {
    const map = new Map<string, MemberSimpleDirectoryMember>();
    memberDirectory.forEach((member) => {
      map.set(String(member.id), member);
    });
    return map;
  }, [memberDirectory]);

  const productLineById = useMemo(() => {
    const map = new Map<string, ProductLine>();
    productLines.forEach((line) => {
      map.set(String(line.id), line);
    });
    return map;
  }, [productLines]);

  const productLineByName = useMemo(() => {
    const map = new Map<string, ProductLine>();
    productLines.forEach((line) => {
      const key = String(line.name || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, line);
      }
    });
    return map;
  }, [productLines]);

  const runnerAgentById = useMemo(() => {
    const map = new Map<string, QARunnerAgent>();
    runnerAgents.forEach((agent) => {
      if (agent?.id) map.set(String(agent.id), agent);
    });
    return map;
  }, [runnerAgents]);

  const resolveSystemTypeLabel = useCallback(
    (value?: string | null) => {
      const normalized = String(value || '').trim().toLowerCase();
      if (normalized === 'macos') return t('technical.dspherecli.hostOs.mac') || 'Mac';
      if (normalized === 'linux') return t('technical.dspherecli.hostOs.linux') || 'Linux';
      return t('technical.dspherecli.hostOs.windows') || 'Windows';
    },
    [t]
  );

  const runnerRuntimeOptions = useMemo((): CLIRuntimeOption[] => {
    const options: CLIRuntimeOption[] = filterRunnerAgentsForCliRuntimeSelect(runnerAgents).map((agent) => ({
      id: String(agent.id || '').trim(),
      userName: String(user?.name || '').trim() || undefined,
      userAvatarUrl: String(user?.avatarUrl || '').trim() || undefined,
      osType: String(agent.osType || '').trim() || undefined,
      deviceName: String(agent.deviceName || '').trim() || undefined,
      machineName: String(agent.machineName || '').trim() || undefined,
      macAddress: String(agent.macAddress || '').trim() || undefined,
      status: String(agent.status || '').trim() || undefined,
    }));
    if (form.runnerAgentId && !options.some((option) => option.id === form.runnerAgentId)) {
      const fallbackRuntime = runnerAgentById.get(form.runnerAgentId);
      options.unshift({
        id: form.runnerAgentId,
        userName: String(user?.name || '').trim() || undefined,
        userAvatarUrl: String(user?.avatarUrl || '').trim() || undefined,
        osType: String(fallbackRuntime?.osType || '').trim() || undefined,
        deviceName: String(fallbackRuntime?.deviceName || '').trim() || undefined,
        machineName: String(fallbackRuntime?.machineName || '').trim() || form.runnerAgentId,
        macAddress: String(fallbackRuntime?.macAddress || '').trim() || undefined,
        status: String(fallbackRuntime?.status || '').trim() || undefined,
      });
    }
    return options;
  }, [form.runnerAgentId, runnerAgentById, runnerAgents, user?.avatarUrl, user?.name]);

  const loadRows = useCallback(async () => {
    if (!user?.id) {
      setRows([]);
      return;
    }
    try {
      setLoading(true);
      const list = await api.listQARunnerLocalProjects(String(user.id));
      setRows(Array.isArray(list) ? list : []);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.sourceProjects.loadFailed') || 'Failed to load source projects.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification, t, user?.id]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [members, lines, agents] = await Promise.all([
          api.getMemberSimpleDirectory(),
          api.getProductLinesDirectory(),
          user?.id ? api.listRunnerAgents(String(user.id)) : Promise.resolve([])
        ]);
        if (active) setMemberDirectory(Array.isArray(members) ? members : (members as { data?: MemberSimpleDirectoryMember[] })?.data || []);
        if (active) setProductLines(Array.isArray(lines) ? lines : (lines as { data?: ProductLine[] })?.data || []);
        if (active) setRunnerAgents(Array.isArray(agents) ? agents : []);
      } catch {
        if (active) setMemberDirectory([]);
        if (active) setProductLines([]);
        if (active) setRunnerAgents([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const closeDrawer = useCallback(() => {
    if (saving) return;
    setDrawerOpen(false);
    setEditingId(null);
    setForm(createEmptySourceProjectForm());
  }, [saving]);

  const openCreateDrawer = useCallback(() => {
    setEditingId(null);
    setForm(createEmptySourceProjectForm());
    setDrawerOpen(true);
  }, []);

  const openEditDrawer = useCallback((row: QARunnerLocalProject) => {
    const matchedProductLine = productLineByName.get(String(row.productLine || '').trim().toLowerCase());
    setEditingId(row.id);
    setForm({
      productLineId: matchedProductLine ? String(matchedProductLine.id) : '',
      productLine: String(row.productLine || ''),
      systemType: (String(row.systemType || 'windows').trim().toLowerCase() as SourceProjectSystemType),
      runnerAgentId: String(row.runnerAgentId || ''),
      projectPath: String(row.projectPath || ''),
    });
    setDrawerOpen(true);
  }, [productLineByName]);

  const saveSourceProject = useCallback(async () => {
    if (!user?.id) {
      showNotification(t('technical.sourceProjects.signInRequired') || 'Sign in required.', 'error');
      return;
    }
    const projectPath = String(form.projectPath || '').trim();
    if (!projectPath) {
      showNotification(t('technical.sourceProjects.projectPathRequired') || 'Project Path is required.', 'error');
      return;
    }
    const runnerAgentId = String(form.runnerAgentId || '').trim();
    if (!runnerAgentId) {
      showNotification(t('technical.sourceProjects.runtimeRequired') || 'DSphereCLI Runtime is required.', 'error');
      return;
    }
    const existing = editingId ? rows.find((item) => item.id === editingId) : null;
    const selectedProductLine = form.productLineId ? productLineById.get(form.productLineId) : null;
    const resolvedProductLineName = String(selectedProductLine?.name || form.productLine || '').trim();
    try {
      setSaving(true);
      await api.upsertQARunnerLocalProject({
        id: editingId || undefined,
        productLine: resolvedProductLineName,
        projectName: existing?.projectName || deriveProjectNameFromPath(projectPath),
        projectPath,
        cursorCliPath: String(existing?.cursorCliPath || ''),
        runnerAgentId,
        systemType: form.systemType,
        userName: String(user.name || '').trim() || String(existing?.userName || '').trim() || 'Unknown',
        userId: String(user.id)
      });
      showNotification(
        editingId
          ? (t('technical.sourceProjects.saveUpdated') || 'Source project updated.')
          : (t('technical.sourceProjects.saveCreated') || 'Source project created.'),
        'success'
      );
      closeDrawer();
      await loadRows();
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.sourceProjects.saveFailed') || 'Failed to save source project.', 'error');
    } finally {
      setSaving(false);
    }
  }, [closeDrawer, editingId, form.productLine, form.productLineId, form.projectPath, form.runnerAgentId, form.systemType, rows, showNotification, t, user?.id, user?.name, loadRows]);

  return (
    <>
      <StandardCardList
        title={t('technical.sourceProjects.title') || 'Source Project'}
        subtitle={t('technical.sourceProjects.subtitle') || 'Configure local source projects per DSphereCLI runtime.'}
        titleIcon={<FolderGit2 className="text-indigo-600" size={20} />}
        headerActions={(
          <CardListActionButton
            label={t('common.add') || 'Add'}
            icon={<Plus size={16} />}
            onClick={openCreateDrawer}
            disabled={!user?.id}
          />
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                <th className="px-6 py-4 font-medium">{t('technical.sourceProjects.table.productLine') || 'Product Line'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.sourceProjects.table.os') || 'OS'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.sourceProjects.table.cliRuntime') || 'DSphereCLI Runtime'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.sourceProjects.table.user') || 'User'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.sourceProjects.table.projectPath') || 'Project Path'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin" />
                      {t('common.loading') || 'Loading...'}
                    </span>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    {t('technical.sourceProjects.empty') || 'No source projects configured yet.'}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const member = row.userId ? memberMap.get(String(row.userId)) : undefined;
                  const line = productLineByName.get(String(row.productLine || '').trim().toLowerCase());
                  const os = normalizeOsTypeToHostOs(row.systemType);
                  const runtimeAgent = row.runnerAgentId ? runnerAgentById.get(String(row.runnerAgentId)) : undefined;
                  const runtimeName = String(
                    runtimeAgent?.deviceName
                    || runtimeAgent?.machineName
                    || row.runtimeName
                    || row.runnerAgentId
                    || ''
                  ).trim();
                  const runtimeOs = normalizeOsTypeToHostOs(runtimeAgent?.osType);
                  const runtimeBase = String(runtimeAgent?.deviceName || runtimeAgent?.machineName || '').trim();
                  const runtimeMac = String(runtimeAgent?.macAddress || '').trim();
                  const runtimeDeviceLabel = runtimeBase && runtimeMac ? `${runtimeBase}-${runtimeMac}` : (runtimeBase || runtimeName || '-');
                  const runtimeUserName = String(row.userName || member?.name || '').trim() || '-';
                  const runtimeUserAvatar = member?.avatarUrl || null;
                  return (
                    <tr
                      key={row.id}
                      className="group hover:bg-indigo-50/30 transition-colors cursor-pointer"
                      onClick={() => openEditDrawer(row)}
                    >
                      <td className="px-6 py-4 text-sm text-gray-800">
                        <span className="inline-flex items-center gap-2">
                          {line?.logo_url ? (
                            <img src={line.logo_url} alt="" className="w-5 h-5 rounded object-contain border border-gray-200 bg-white" />
                          ) : null}
                          <span>{row.productLine || '-'}</span>
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-800">
                        <span className="inline-flex items-center gap-2">
                          <RunnerOsIcon os={os} size={18} />
                          <span>{resolveSystemTypeLabel(row.systemType)}</span>
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-800">
                        {runtimeAgent ? (
                          <div className="flex items-center gap-2 min-w-0">
                            <UserNameAvatar
                              name={runtimeUserName}
                              avatarUrl={runtimeUserAvatar}
                              avatarSize={22}
                              textClassName="text-sm font-medium text-gray-900"
                            />
                            <span className="text-gray-400">-</span>
                            <RunnerOsIcon os={runtimeOs} size={16} />
                            <span className="text-sm text-gray-700 truncate max-w-[180px]">{runtimeDeviceLabel}</span>
                          </div>
                        ) : (
                          <span className="text-gray-400">{runtimeName || '-'}</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <UserNameAvatar
                          name={row.userName || member?.name || '-'}
                          avatarUrl={member?.avatarUrl || null}
                          textClassName="text-sm text-gray-700"
                        />
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600 max-w-sm truncate" title={row.projectPath || undefined}>
                        {row.projectPath || '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </StandardCardList>

      <StandardDrawer
        isOpen={drawerOpen}
        onClose={closeDrawer}
        title={editingId ? (t('technical.sourceProjects.drawer.edit') || 'Edit Source Project') : (t('technical.sourceProjects.drawer.create') || 'New Source Project')}
        widthClass="NormalDrawerWidth"
        headerIcon={<FolderGit2 size={18} />}
        footerRightActions={[
          {
            id: 'source-project-cancel',
            label: t('common.cancel') || 'Cancel',
            onClick: closeDrawer,
            variant: 'secondary'
          },
          {
            id: 'source-project-save',
            label: saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
            onClick: () => void saveSourceProject(),
            icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
            disabled: saving || !String(form.projectPath || '').trim() || !String(form.runnerAgentId || '').trim(),
            variant: 'primary'
          }
        ]}
      >
        <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
          <h3 className={cardTitleClass}>
            <span className={cardTitleIconClass}>
              <Info size={14} />
            </span>
            <span>{tt('technical.sourceProjects.drawer.section.basicInfo', 'Basic Info')}</span>
          </h3>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-gray-700">{t('technical.sourceProjects.field.productLine') || 'Product Line'}</label>
              <button
                type="button"
                className="text-xs text-blue-600 hover:text-blue-700 hover:underline"
                onClick={() => navigate('/product?tab=SETTINGS')}
              >
                Open Product Line Settings
              </button>
            </div>
            <ProductLineMultiSelect
              productLines={productLines}
              selectedIds={form.productLineId ? [form.productLineId] : []}
              onChange={(selectedIds) => {
                const selectedId = selectedIds.length > 0 ? String(selectedIds[0]) : '';
                const selectedLine = selectedId ? productLineById.get(selectedId) : null;
                setForm((prev) => ({
                  ...prev,
                  productLineId: selectedId,
                  productLine: selectedLine?.name || ''
                }));
              }}
              selectionMode="single"
              showLabel={false}
              placeholder={t('technical.sourceProjects.field.productLinePlaceholder') || 'Select Product Line'}
            />
            <p className="mt-1 text-xs text-gray-500">
              Product line git repos are configured in Product Line Detail and inherited automatically.
            </p>
          </div>
          <h3 className={cardTitleClass}>
            <span className={cardTitleIconClass}>
              <Settings2 size={14} />
            </span>
            <span>{tt('technical.sourceProjects.drawer.section.runtimeSettings', 'Runtime Settings')}</span>
          </h3>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('technical.sourceProjects.field.os') || 'OS'} *</label>
            <StandardCombox
              value={form.systemType}
              onChange={(value) => setForm((prev) => ({ ...prev, systemType: value as SourceProjectSystemType }))}
              options={systemTypeOptions}
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('technical.sourceProjects.field.cliRuntime') || 'DSphereCLI Runtime'} *</label>
            <CLIRuntimeSelect
              runtimes={runnerRuntimeOptions}
              selectedIds={form.runnerAgentId ? [form.runnerAgentId] : []}
              onChange={(selectedIds) => setForm((prev) => ({ ...prev, runnerAgentId: String(selectedIds?.[0] || '') }))}
              selectionMode="single"
              showLabel={false}
              placeholder={t('technical.sourceProjects.field.cliRuntimePlaceholder') || 'Select DSphereCLI Runtime'}
            />
            {runnerRuntimeOptions.length < 1 ? (
              <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-md px-2.5 py-1.5">
                {t('technical.sourceProjects.field.cliRuntimeEmptyHint') || 'No valid online DSphereCLI runtime found; restart dsphere-cli runner after sign-in.'}
              </p>
            ) : null}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('technical.sourceProjects.field.projectPath') || 'Project Path'} *</label>
            <PlainTextInput
              value={form.projectPath}
              onChange={(event) => setForm((prev) => ({ ...prev, projectPath: event.target.value }))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
        </div>
      </StandardDrawer>
    </>
  );
};

export default TechnicalSourceProjectsTab;
