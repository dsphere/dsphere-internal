import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../../services/api';
import { reportUsage } from '../../../utils/reportUsage';
import { useAuth } from '../../../contexts/useAuth';
import { canAccessAnyOkrLevelRead, canAccessOkrSection, canViewPageTab } from '../../../utils/accessControl';
import { OKR_TAB_KEY, type OkrTabId } from '../../../constants/permissions';
import { useNotification } from '../../../contexts/useNotification';
import { useLanguage } from '../../../contexts/useLanguage';
import { OkrDirectoryMember, OkrKeyResult, OkrKeyResultStatus, OkrKrProgressFollowUp, OkrLevel, OkrObjective, OkrObjectiveStatus, Team } from '../../../types';
import type { LinkedKeyResultOption } from '../../uicontrols/LinkedKeyResultSingleSelect';
import { useDialog } from '../../../hooks/useDialog';
import OkrDashboardSection from '../okr/OkrDashboardSection';
import {
  OBJECTIVE_TITLE_PREFIX,
  KEY_RESULT_TITLE_PREFIX,
  levelOptions,
  inputStyle,
  formatDisplayDate,
  stripTitlePrefix,
  withTitlePrefix,
  resolveLocaleText,
  getObjectiveHealth,
  getDaysSince
} from '../okr/okrUtils';
import {
  buildObjectiveStatusChartOption,
  buildProgressDistributionChartOption
} from './okrChartOptions';
import OkrManagementPageHeader, { type OkrTabItem } from './OkrManagementPageHeader';
import OkrListTabContent from './OkrListTabContent';
import OkrObjectiveDrawerPortal from './OkrObjectiveDrawerPortal';
import OkrKeyResultDrawer from './OkrKeyResultDrawer';
import OkrKrFollowUpPortal from './OkrKrFollowUpPortal';
import OkrManagementDialogs from './OkrManagementDialogs';

const OKRManagement: React.FC = () => {
  const KR_STALE_DAYS = 7;
  const { user } = useAuth();
  const allowedOkrTabs = useMemo(() => {
    const all: OkrTabId[] = ['COMPANY', 'TEAM', 'MEMBER', 'MY_OKR', 'DASHBOARD'];
    return all.filter((id) => canViewPageTab(user, OKR_TAB_KEY, id));
  }, [user]);
  const { showNotification, showApiError } = useNotification();
  const { t } = useLanguage();
  const { dialogConfig, showDialog, closeDialog } = useDialog();
  const tt = (key: string, fallback: string) => resolveLocaleText(t, key, fallback);
  const [loading, setLoading] = useState(false);
  const [activeView, setActiveView] = useState<'LIST' | 'DASHBOARD'>('LIST');
  /** `MY_OKR` shows objectives owned by the current user across levels they may read. */
  const [listScope, setListScope] = useState<'BY_LEVEL' | 'MY_OKR'>('BY_LEVEL');
  const [level, setLevel] = useState<OkrLevel>('COMPANY');
  const [objectives, setObjectives] = useState<OkrObjective[]>([]);
  const [keyResultsByObjective, setKeyResultsByObjective] = useState<Record<string, OkrKeyResult[]>>({});
  const [allObjectives, setAllObjectives] = useState<OkrObjective[]>([]);
  const [dashboardKeyResults, setDashboardKeyResults] = useState<OkrKeyResult[]>([]);
  const [teamCatalogSelectedId, setTeamCatalogSelectedId] = useState('ALL');
  const [filterKeyword, setFilterKeyword] = useState('');
  const [filterOwnerId, setFilterOwnerId] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filterKrStatus, setFilterKrStatus] = useState<string[]>([]);
  const [filterProgressRange, setFilterProgressRange] = useState<'all' | 'not_started' | 'in_progress' | 'completed'>('all');
  const [linkableKeyResults, setLinkableKeyResults] = useState<LinkedKeyResultOption[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [selectedObjective, setSelectedObjective] = useState<OkrObjective | null>(null);
  const [members, setMembers] = useState<OkrDirectoryMember[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [showObjectiveDrawer, setShowObjectiveDrawer] = useState(false);
  const [showKrDrawer, setShowKrDrawer] = useState(false);
  const [showKrFollowUpDrawer, setShowKrFollowUpDrawer] = useState(false);
  const [editingObjective, setEditingObjective] = useState<OkrObjective | null>(null);
  const [editingKr, setEditingKr] = useState<OkrKeyResult | null>(null);
  const [objectiveDrawerReadOnly, setObjectiveDrawerReadOnly] = useState(false);
  const [krDrawerReadOnly, setKrDrawerReadOnly] = useState(false);
  const [followUpTargetKr, setFollowUpTargetKr] = useState<OkrKeyResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [krDrawerTab, setKrDrawerTab] = useState<'DETAILS' | 'FOLLOW_UPS'>('DETAILS');
  const [krProgressEntries, setKrProgressEntries] = useState<OkrKrProgressFollowUp[]>([]);
  const [krProgressDate, setKrProgressDate] = useState(new Date().toISOString().slice(0, 10));
  const [krProgressComment, setKrProgressComment] = useState('');
  const [krProgressLoading, setKrProgressLoading] = useState(false);
  const [krProgressSaving, setKrProgressSaving] = useState(false);
  const [showDeleteVerification, setShowDeleteVerification] = useState(false);
  const [pendingDeleteTarget, setPendingDeleteTarget] = useState<{
    type: 'OBJECTIVE' | 'KEY_RESULT';
    id: string;
    title: string;
  } | null>(null);

  const [objectiveForm, setObjectiveForm] = useState({
    title: '',
    description: '',
    level: 'COMPANY' as OkrLevel,
    parentObjectiveId: '',
    linkedKeyResultId: '',
    linkedKeyResultIds: [] as string[],
    ownerUserId: Number(user?.id || 0),
    teamId: '',
    periodStart: '',
    periodEnd: '',
    status: 'Draft' as OkrObjectiveStatus,
    progress: 0
  });

  const [krForm, setKrForm] = useState({
    objectiveId: '',
    title: '',
    description: '',
    unit: '%',
    startValue: '0',
    currentValue: '0',
    targetValue: '100',
    weight: '1',
    status: 'Not Started' as OkrKeyResultStatus,
    confidence: ''
  });
  const buildInitialKrForm = (objectiveId = '') => ({
    objectiveId,
    title: '',
    description: '',
    unit: '%',
    startValue: '0',
    currentValue: '0',
    targetValue: '100',
    weight: '1',
    status: 'Not Started' as OkrKeyResultStatus,
    confidence: ''
  });

  const resetObjectiveForm = (defaultTeamId = '', objectiveLevelOverride?: OkrLevel) => setObjectiveForm({
    title: '',
    description: '',
    level: objectiveLevelOverride ?? level,
    parentObjectiveId: '',
    linkedKeyResultId: '',
    linkedKeyResultIds: [],
    ownerUserId: Number(user?.id || 0),
    teamId: defaultTeamId,
    periodStart: '',
    periodEnd: '',
    status: 'Draft' as OkrObjectiveStatus,
    progress: 0
  });

  const resetKrForm = (objectiveId = selectedObjective?.id || '') => setKrForm(buildInitialKrForm(objectiveId));

  const loadObjectives = async () => {
    try {
      setLoading(true);
      const progressRange =
        filterProgressRange === 'not_started'
          ? { progressMin: 0, progressMax: 0 }
          : filterProgressRange === 'in_progress'
            ? { progressMin: 1, progressMax: 99 }
            : filterProgressRange === 'completed'
              ? { progressMin: 100, progressMax: 100 }
              : {};
      const commonListParams = {
        page: 1,
        limit: 100,
        ...(filterKeyword.trim() && { keyword: filterKeyword.trim() }),
        ...(filterStatus.length > 0 && { status: filterStatus }),
        ...(filterKrStatus.length > 0 && { krStatus: filterKrStatus }),
        ...progressRange
      };

      if (listScope === 'MY_OKR') {
        const uid = Number(user?.id || 0);
        if (!uid) {
          setObjectives([]);
          setKeyResultsByObjective({});
          setSelectedObjective(null);
          return;
        }
        const readableLevels = levelOptions.filter((L) => canAccessOkrSection(user, L));
        if (readableLevels.length === 0) {
          setObjectives([]);
          setKeyResultsByObjective({});
          setSelectedObjective(null);
          return;
        }
        const results = await Promise.all(
          readableLevels.map((lvl) =>
            api.getHROkrObjectives({
              level: lvl,
              ownerUserId: uid,
              ...commonListParams
            })
          )
        );
        const mergedMap = new Map<string, OkrObjective>();
        for (const res of results) {
          const chunk = Array.isArray(res?.data) ? res.data : [];
          for (const obj of chunk) {
            mergedMap.set(String(obj.id), obj);
          }
        }
        const levelRank: Record<string, number> = { COMPANY: 0, TEAM: 1, MEMBER: 2 };
        const data = Array.from(mergedMap.values()).sort((a, b) => {
          const ra = levelRank[String(a.level || '').toUpperCase()] ?? 9;
          const rb = levelRank[String(b.level || '').toUpperCase()] ?? 9;
          if (ra !== rb) return ra - rb;
          return (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
        });
        setObjectives(data);
        await loadKeyResultsByObjectives(data);
        if (!data.find((obj) => obj.id === selectedObjective?.id)) {
          setSelectedObjective(data[0] || null);
        }
        return;
      }

      const teamIdParam = level === 'TEAM' && teamCatalogSelectedId !== 'ALL' ? teamCatalogSelectedId : undefined;

      // Member tab should surface all individual-owned OKRs, including team leaders' personal/team objectives.
      if (level === 'MEMBER') {
        const [memberResult, teamResult] = await Promise.all([
          api.getHROkrObjectives({
            level: 'MEMBER',
            ...commonListParams,
            ...(filterOwnerId && { ownerUserId: Number(filterOwnerId) })
          }),
          api.getHROkrObjectives({
            level: 'TEAM',
            ...commonListParams,
            ...(filterOwnerId && { ownerUserId: Number(filterOwnerId) })
          })
        ]);
        const merged = [
          ...(Array.isArray(memberResult?.data) ? memberResult.data : []),
          ...(Array.isArray(teamResult?.data) ? teamResult.data : [])
        ].filter((objective) => Number(objective?.ownerUserId || 0) > 0);
        const deduped = Array.from(
          new Map(merged.map((objective) => [String(objective.id), objective])).values()
        );
        setObjectives(deduped);
        await loadKeyResultsByObjectives(deduped);
        if (!deduped.find((obj) => obj.id === selectedObjective?.id)) {
          setSelectedObjective(deduped[0] || null);
        }
        return;
      }

      const result = await api.getHROkrObjectives({
        level,
        ...commonListParams,
        ...(teamIdParam && { teamId: teamIdParam }),
        ...(filterOwnerId && { ownerUserId: Number(filterOwnerId) })
      });
      const data = Array.isArray(result?.data) ? result.data : [];
      setObjectives(data);
      await loadKeyResultsByObjectives(data);
      if (!data.find((obj) => obj.id === selectedObjective?.id)) {
        setSelectedObjective(data[0] || null);
      }
    } catch (error: any) {
      showApiError(error, tt('okr.message.loadObjectivesFailed', 'Failed to load objectives'));
    } finally {
      setLoading(false);
    }
  };

  const loadAllObjectives = async () => {
    const loadAllPages = async (params?: Parameters<typeof api.getHROkrObjectives>[0]) => {
      const limit = 200;
      let page = 1;
      let total = Number.POSITIVE_INFINITY;
      const rows: OkrObjective[] = [];

      while (rows.length < total) {
        const result = await api.getHROkrObjectives(
          Object.assign({}, params ?? {}, { page, limit })
        );
        const data = Array.isArray(result?.data) ? result.data : [];
        rows.push(...data);
        total = Number(result?.pagination?.total || data.length || 0);
        if (!data.length || data.length < limit) break;
        page += 1;
      }

      return rows;
    };

    try {
      const objectiveRowsByLevel = await Promise.all(
        levelOptions.map((objectiveLevel) => loadAllPages({ level: objectiveLevel }))
      );
      const merged = objectiveRowsByLevel.flat();
      const deduped = Array.from(
        new Map(merged.map((objective) => [String(objective.id), objective])).values()
      );
      setAllObjectives(deduped);
    } catch {
      // non-blocking for parent dropdown
    }
  };

  const loadDashboardKeyResults = async () => {
    if (!allObjectives.length) {
      setDashboardKeyResults([]);
      return;
    }
    try {
      setDashboardLoading(true);
      const result = await Promise.all(
        allObjectives.map((objective) => api.getHROkrKeyResults(objective.id).catch(() => []))
      );
      const flatRows = result.flat().filter(Boolean) as OkrKeyResult[];
      setDashboardKeyResults(flatRows);
    } finally {
      setDashboardLoading(false);
    }
  };

  const loadKeyResultsByObjectives = async (objectiveRows: OkrObjective[]) => {
    if (!objectiveRows.length) {
      setKeyResultsByObjective({});
      return;
    }
    try {
      const keyResultRows = await Promise.all(
        objectiveRows.map((objective) => api.getHROkrKeyResults(objective.id).catch(() => []))
      );
      const grouped = objectiveRows.reduce<Record<string, OkrKeyResult[]>>((acc, objective, index) => {
        acc[String(objective.id)] = Array.isArray(keyResultRows[index]) ? keyResultRows[index] : [];
        return acc;
      }, {});
      setKeyResultsByObjective(grouped);
    } catch (error: any) {
      showApiError(error, tt('okr.message.loadKeyResultsFailed', 'Failed to load key results'));
    }
  };

  const handleReorderObjectives = async (reorderLevel: string, objectiveIds: string[]) => {
    if (reorderLevel !== level || objectiveIds.length === 0) return;
    try {
      await api.reorderHROkrObjectives(reorderLevel, objectiveIds);
      await loadObjectives();
    } catch (error: any) {
      showApiError(error, tt('okr.message.reorderFailed', 'Failed to reorder'));
    }
  };

  const handleReorderKeyResults = async (objectiveId: string, keyResultIds: string[]) => {
    if (!objectiveId || keyResultIds.length === 0) return;
    try {
      await api.reorderHROkrKeyResults(objectiveId, keyResultIds);
      await loadObjectives();
    } catch (error: any) {
      showApiError(error, tt('okr.message.reorderFailed', 'Failed to reorder'));
    }
  };

  useEffect(() => {
    loadObjectives();
  }, [
    listScope,
    user?.id,
    level,
    teamCatalogSelectedId,
    filterKeyword,
    filterOwnerId,
    filterStatus,
    filterKrStatus,
    filterProgressRange
  ]);

  useEffect(() => {
    loadAllObjectives();
  }, []);

  useEffect(() => {
    if (activeView !== 'DASHBOARD') return;
    loadDashboardKeyResults();
  }, [activeView, allObjectives]);

  useEffect(() => {
    (async () => {
      try {
        const [m, t] = await Promise.all([api.getOkrDirectoryMembers().catch(() => []), api.getTeams().catch(() => [])]);
        setMembers(Array.isArray(m) ? m : []);
        setTeams(Array.isArray(t) ? t : []);
      } catch {
        // non-blocking
      }
    })();
  }, [user]);

  const okrTabItems = useMemo((): OkrTabItem[] => {
    const dashboardAllowed =
      canAccessOkrSection(user, 'DASHBOARD') && allowedOkrTabs.includes('DASHBOARD');
    const levels = levelOptions.filter(
      (item) => canAccessOkrSection(user, item) && allowedOkrTabs.includes(item)
    );
    const showMyOkr = canAccessAnyOkrLevelRead(user) && allowedOkrTabs.includes('MY_OKR');
    const levelTabs: OkrTabItem[] = [];
    let insertedMyOkr = false;
    for (const L of levels) {
      if (L === 'MEMBER' && showMyOkr) {
        levelTabs.push('MY_OKR');
        insertedMyOkr = true;
      }
      levelTabs.push(L);
    }
    if (showMyOkr && !insertedMyOkr) {
      levelTabs.push('MY_OKR');
    }
    return [...levelTabs, ...(dashboardAllowed ? (['DASHBOARD'] as const) : [])];
  }, [user, allowedOkrTabs]);

  useEffect(() => {
    if (okrTabItems.length === 0) return;
    const current: OkrTabItem =
      activeView === 'DASHBOARD' ? 'DASHBOARD' : listScope === 'MY_OKR' ? 'MY_OKR' : level;
    if (okrTabItems.includes(current)) return;
    const first = okrTabItems[0];
    if (first === 'DASHBOARD') {
      setActiveView('DASHBOARD');
    } else if (first === 'MY_OKR') {
      setListScope('MY_OKR');
      setActiveView('LIST');
    } else {
      setLevel(first);
      setListScope('BY_LEVEL');
      setActiveView('LIST');
    }
  }, [okrTabItems, activeView, level, listScope]);

  const openCreateObjective = () => {
    if (shouldDisableCreateButtonsForLevel) {
      showNotification(tt('okr.message.teamLeaderOnlyCreateAtTeamCompany', 'Only team leader can create objectives and key results at Team/Company level'), 'error');
      return;
    }
    setEditingObjective(null);
    setObjectiveDrawerReadOnly(false);
    resetObjectiveForm(currentUserTeamId, listScope === 'MY_OKR' ? 'MEMBER' : undefined);
    setShowObjectiveDrawer(true);
  };

  const openEditObjective = (objective: OkrObjective) => {
    const initialLinkedIds = Array.isArray(objective.linkedKeyResultIds)
      ? objective.linkedKeyResultIds.map((item) => String(item || '').trim()).filter(Boolean)
      : (objective.linkedKeyResultId ? [String(objective.linkedKeyResultId)] : []);
    setEditingObjective(objective);
    // Existing objectives open in read-only mode by default.
    setObjectiveDrawerReadOnly(true);
    setObjectiveForm({
      title: stripTitlePrefix(objective.title, OBJECTIVE_TITLE_PREFIX),
      description: objective.description || '',
      level: objective.level,
      parentObjectiveId: objective.parentObjectiveId || '',
      linkedKeyResultId: initialLinkedIds[0] || objective.linkedKeyResultId || '',
      linkedKeyResultIds: initialLinkedIds,
      ownerUserId: Number(objective.ownerUserId || user?.id || 0),
      teamId: objective.teamId || currentUserTeamId,
      periodStart: objective.periodStart || '',
      periodEnd: objective.periodEnd || '',
      status: (objective.status || 'Draft') as OkrObjectiveStatus,
      progress: Number(objective.progress ?? 0)
    });
    setShowObjectiveDrawer(true);
  };

  const canEditObjective = (objective: OkrObjective) => {
    const currentUserId = Number(user?.id || 0);
    const creatorId = Number(objective.createdBy || 0);
    return currentUserId > 0 && currentUserId === creatorId;
  };
  const canEditKeyResult = (kr: OkrKeyResult) => {
    const currentUserId = Number(user?.id || 0);
    if (!currentUserId) return false;
    const krCreatorId = Number(kr.createdBy || 0);
    return currentUserId === krCreatorId;
  };

  const saveObjective = async () => {
    if (!editingObjective && objectiveForm.level === 'TEAM' && !isTeamLeaderOfTeam(objectiveForm.teamId || currentUserTeamId)) {
      showNotification(tt('okr.message.teamLeaderOnlyCreateTeamObjective', 'Only team leader can create team objectives'), 'error');
      return;
    }
    const selectedLinkedKeyResultIds = Array.from(new Set(
      (objectiveForm.linkedKeyResultIds || []).map((item) => String(item || '').trim()).filter(Boolean)
    ));
    if (objectiveForm.level !== 'COMPANY' && selectedLinkedKeyResultIds.length === 0) {
      showNotification(tt('okr.message.linkedKeyResultRequired', 'Linked key result is required'), 'error');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        title: withTitlePrefix(objectiveForm.title, OBJECTIVE_TITLE_PREFIX),
        description: objectiveForm.description,
        level: objectiveForm.level,
        parentObjectiveId: objectiveForm.parentObjectiveId || null,
        linkedKeyResultId: selectedLinkedKeyResultIds[0] || null,
        linkedKeyResultIds: selectedLinkedKeyResultIds,
        ownerUserId: Number(objectiveForm.ownerUserId),
        teamId: objectiveForm.teamId || null,
        periodStart: objectiveForm.periodStart,
        periodEnd: objectiveForm.periodEnd,
        status: objectiveForm.status as OkrObjectiveStatus,
        progress: Math.max(0, Math.min(100, Number(objectiveForm.progress) || 0))
      };
      if (editingObjective) {
        await api.updateHROkrObjective(editingObjective.id, payload);
        reportUsage('HR_OKR', 'edit');
      } else {
        await api.createHROkrObjective(payload);
        reportUsage('HR_OKR', 'create');
      }
      showNotification(tt('okr.message.objectiveSaved', 'Objective saved'), 'success');
      setShowObjectiveDrawer(false);
      await Promise.all([loadObjectives(), loadAllObjectives()]);
    } catch (error: any) {
      showApiError(error, tt('okr.message.saveObjectiveFailed', 'Failed to save objective'));
    } finally {
      setSaving(false);
    }
  };

  const archiveObjective = async (objective: OkrObjective) => {
    try {
      await api.archiveHROkrObjective(objective.id);
      showNotification(tt('okr.message.objectiveArchived', 'Objective archived'), 'success');
      await Promise.all([loadObjectives(), loadAllObjectives()]);
      closeDialog();
    } catch (error: any) {
      showApiError(error, tt('okr.message.archiveObjectiveFailed', 'Failed to archive objective'));
    }
  };

  const openCreateKr = () => {
    if (shouldDisableCreateButtonsForLevel) {
      showNotification(tt('okr.message.teamLeaderOnlyCreateAtTeamCompany', 'Only team leader can create objectives and key results at Team/Company level'), 'error');
      return;
    }
    if (!selectedObjective) return;
    if (String(selectedObjective.level || '').toUpperCase() === 'TEAM' && !isTeamLeaderOfTeam(selectedObjective.teamId)) {
      showNotification(tt('okr.message.teamLeaderOnlyCreateTeamKr', 'Only team leader can create key results for team objectives'), 'error');
      return;
    }
    setEditingKr(null);
    setKrDrawerReadOnly(false);
    resetKrForm();
    setKrDrawerTab('DETAILS');
    setKrProgressEntries([]);
    setKrProgressDate(new Date().toISOString().slice(0, 10));
    setKrProgressComment('');
    setKrProgressLoading(false);
    setKrProgressSaving(false);
    setFollowUpTargetKr(null);
    setShowKrDrawer(true);
  };
  const openCreateKrForObjective = (objective: OkrObjective) => {
    if (!objective) return;
    if (shouldDisableCreateButtonsForLevel) {
      showNotification(tt('okr.message.teamLeaderOnlyCreateAtTeamCompany', 'Only team leader can create objectives and key results at Team/Company level'), 'error');
      return;
    }
    if (String(objective.level || '').toUpperCase() === 'TEAM' && !isTeamLeaderOfTeam(objective.teamId)) {
      showNotification(tt('okr.message.teamLeaderOnlyCreateTeamKr', 'Only team leader can create key results for team objectives'), 'error');
      return;
    }
    setSelectedObjective(objective);
    setEditingKr(null);
    setKrDrawerReadOnly(false);
    resetKrForm(String(objective.id || ''));
    setKrDrawerTab('DETAILS');
    setKrProgressEntries([]);
    setKrProgressDate(new Date().toISOString().slice(0, 10));
    setKrProgressComment('');
    setKrProgressLoading(false);
    setKrProgressSaving(false);
    setFollowUpTargetKr(null);
    setShowKrDrawer(true);
  };

  const loadKrProgressEntries = async (krId: string) => {
    try {
      setKrProgressLoading(true);
      const rows = await api.getHROkrKrProgressFollowUps(krId);
      setKrProgressEntries(Array.isArray(rows) ? rows : []);
    } catch (error: any) {
      showApiError(error, tt('okr.message.loadProgressFailed', 'Failed to load progress follow-ups'));
      setKrProgressEntries([]);
    } finally {
      setKrProgressLoading(false);
    }
  };

  const openEditKr = async (kr: OkrKeyResult) => {
    setEditingKr(kr);
    // Existing key results open in read-only mode by default.
    setKrDrawerReadOnly(true);
    setKrForm({
      objectiveId: String(kr.objectiveId || selectedObjective?.id || ''),
      title: stripTitlePrefix(kr.title, KEY_RESULT_TITLE_PREFIX),
      description: kr.description || '',
      unit: kr.unit || '%',
      startValue: String(kr.startValue ?? 0),
      currentValue: String(kr.currentValue ?? 0),
      targetValue: String(kr.targetValue ?? 0),
      weight: String(kr.weight ?? 1),
      status: (kr.status || 'Not Started') as OkrKeyResultStatus,
      confidence: kr.confidence == null ? '' : String(kr.confidence)
    });
    setKrDrawerTab('DETAILS');
    setKrProgressEntries([]);
    setKrProgressDate(new Date().toISOString().slice(0, 10));
    setKrProgressComment('');
    setFollowUpTargetKr(null);
    setShowKrDrawer(true);
    await loadKrProgressEntries(kr.id);
  };

  const openKrFollowUpDrawer = async (kr: OkrKeyResult) => {
    setFollowUpTargetKr(kr);
    setKrProgressDate(new Date().toISOString().slice(0, 10));
    setKrProgressComment('');
    setShowKrFollowUpDrawer(true);
  };

  const addKrProgressFollowUp = async () => {
    const isFollowUpCreationDrawer = showKrFollowUpDrawer;
    const targetKr = isFollowUpCreationDrawer ? followUpTargetKr : editingKr;
    if (!targetKr?.id) {
      showNotification(tt('okr.message.progressSaveKrFirst', 'Save this key result first, then add progress follow-ups'), 'warning');
      return;
    }
    if (!krProgressDate.trim()) {
      showNotification(tt('okr.message.progressDateRequired', 'Progress date is required'), 'error');
      return;
    }
    if (!krProgressComment.trim()) {
      showNotification(tt('okr.message.progressCommentRequired', 'Progress comment is required'), 'error');
      return;
    }
    try {
      setKrProgressSaving(true);
      const created = await api.createHROkrKrProgressFollowUp(targetKr.id, {
        followUpDate: krProgressDate,
        comment: krProgressComment
      });
      setKrProgressEntries((prev) => [created, ...prev]);
      setKrProgressComment('');
      showNotification(tt('okr.message.progressAdded', 'Progress follow-up added'), 'success');
      if (isFollowUpCreationDrawer) {
        setShowKrFollowUpDrawer(false);
        setFollowUpTargetKr(null);
      }
    } catch (error: any) {
      showApiError(error, tt('okr.message.progressAddFailed', 'Failed to add progress follow-up'));
    } finally {
      setKrProgressSaving(false);
    }
  };

  const removeKrProgressFollowUp = async (entryId: string) => {
    const targetKr = showKrFollowUpDrawer ? followUpTargetKr : editingKr;
    if (!targetKr?.id) return;
    try {
      await api.deleteHROkrKrProgressFollowUp(targetKr.id, entryId);
      setKrProgressEntries((prev) => prev.filter((entry) => entry.id !== entryId));
    } catch (error: any) {
      showApiError(error, tt('okr.message.progressDeleteFailed', 'Failed to delete progress follow-up'));
    }
  };

  const saveKr = async () => {
    const linkedObjectiveId = String(krForm.objectiveId || selectedObjective?.id || '').trim();
    if (!linkedObjectiveId) return;
    const isOwnObjective = ownObjectivesForKr.some((objective) => String(objective.id) === linkedObjectiveId);
    if (!isOwnObjective) {
      showNotification(tt('okr.message.krObjectiveMustBeOwn', 'You can only link key results to your own objectives'), 'error');
      return;
    }
    if (!editingKr) {
      const objective = allObjectives.find((item) => String(item.id) === linkedObjectiveId);
      if (objective && String(objective.level || '').toUpperCase() === 'TEAM' && !isTeamLeaderOfTeam(objective.teamId)) {
        showNotification(tt('okr.message.teamLeaderOnlyCreateTeamKr', 'Only team leader can create key results for team objectives'), 'error');
        return;
      }
    }
    try {
      setSaving(true);
      const payload = {
        objectiveId: linkedObjectiveId,
        title: withTitlePrefix(krForm.title, KEY_RESULT_TITLE_PREFIX),
        description: krForm.description,
        unit: krForm.unit,
        startValue: Number(krForm.startValue || 0),
        currentValue: Number(krForm.currentValue || 0),
        targetValue: Number(krForm.targetValue || 0),
        weight: Number(krForm.weight || 1),
        status: krForm.status as OkrKeyResultStatus,
        confidence: krForm.confidence === '' ? null : Number(krForm.confidence)
      };
      let savedKrId = editingKr?.id || '';
      if (editingKr) {
        await api.updateHROkrKeyResult(editingKr.id, payload);
        reportUsage('HR_OKR', 'edit');
      } else {
        const created = await api.createHROkrKeyResult(linkedObjectiveId, payload);
        savedKrId = String(created?.id || '');
        reportUsage('HR_OKR', 'create');
      }
      setShowKrDrawer(false);
      setFollowUpTargetKr(null);
      showNotification(tt('okr.message.keyResultSaved', 'Key result saved'), 'success');
      await loadObjectives();
      if (activeView === 'DASHBOARD') {
        await loadDashboardKeyResults();
      }
    } catch (error: any) {
      showApiError(error, tt('okr.message.saveKeyResultFailed', 'Failed to save key result'));
    } finally {
      setSaving(false);
    }
  };

  const deleteKr = async (kr: OkrKeyResult) => {
    try {
      await api.deleteHROkrKeyResult(kr.id);
      showNotification(tt('okr.message.keyResultDeleted', 'Key result deleted'), 'success');
      await loadObjectives();
      if (activeView === 'DASHBOARD') {
        await loadDashboardKeyResults();
      }
      closeDialog();
    } catch (error: any) {
      showApiError(error, tt('okr.message.deleteKeyResultFailed', 'Failed to delete key result'));
    }
  };

  const teamById = useMemo(() => {
    const map = new Map<string, Team>();
    teams.forEach((team) => map.set(String(team.id), team));
    return map;
  }, [teams]);
  const currentUserTeamId = useMemo(() => {
    const explicitTeamId = String((user as any)?.teamId || (user as any)?.team_id || '').trim();
    if (explicitTeamId) return explicitTeamId;
    const matchedMember = members.find((member) => String(member.id) === String(user?.id || ''));
    return String(matchedMember?.teamId || '').trim();
  }, [members, user]);
  const currentMemberProfile = useMemo(
    () => members.find((member) => String(member.id) === String(user?.id || '')),
    [members, user?.id]
  );
  const ownObjectivesForKr = useMemo(() => {
    const currentUserId = Number(user?.id || 0);
    if (!currentUserId) return [] as OkrObjective[];
    return allObjectives.filter((objective) => {
      const creatorId = Number(objective.createdBy || 0);
      if (creatorId > 0) return creatorId === currentUserId;
      return Number(objective.ownerUserId || 0) === currentUserId;
    });
  }, [allObjectives, user?.id]);
  const currentUserSupervisorId = useMemo(() => {
    const supervisorId = String(
      (user as any)?.managerId
      || (user as any)?.manager_id
      || (currentMemberProfile as any)?.managerId
      || (currentMemberProfile as any)?.manager_id
      || ''
    ).trim();
    return supervisorId;
  }, [currentMemberProfile, user]);
  const getTeamManagerId = (team?: Team) => String(team?.managerId || (team as any)?.manager_id || '').trim();
  const isCurrentUserAnyTeamLeader = useMemo(
    () => teams.some((team) => getTeamManagerId(team) === String(user?.id || '')),
    [teams, user?.id]
  );
  const shouldDisableCreateButtonsForLevel =
    listScope === 'MY_OKR' ? false : !isCurrentUserAnyTeamLeader && (level === 'TEAM' || level === 'COMPANY');
  const isTeamLeaderOfTeam = (teamId?: string | null) => {
    const resolvedTeamId = String(teamId || '').trim();
    if (!resolvedTeamId) return false;
    const team = teamById.get(resolvedTeamId);
    if (!team) return false;
    return getTeamManagerId(team) === String(user?.id || '');
  };
  const ownerById = useMemo(() => {
    const map = new Map<string, OkrDirectoryMember>();
    members.forEach((member) => map.set(String(member.id), member));
    return map;
  }, [members]);
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const toYmd = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const quarterRangeToDates = (startQuarter: number, endQuarter: number) => ({
    start: toYmd(new Date(currentYear, (startQuarter - 1) * 3, 1)),
    end: toYmd(new Date(currentYear, endQuarter * 3, 0))
  });
  const detectSelectedQuarterRange = () => {
    if (!objectiveForm.periodStart || !objectiveForm.periodEnd) return null as null | { startQ: number; endQ: number };
    const start = new Date(objectiveForm.periodStart);
    const end = new Date(objectiveForm.periodEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    if (start.getFullYear() !== currentYear || end.getFullYear() !== currentYear) return null;
    if (start.getDate() !== 1) return null;
    const startQ = Math.floor(start.getMonth() / 3) + 1;
    const endQ = Math.floor(end.getMonth() / 3) + 1;
    const expected = quarterRangeToDates(startQ, endQ);
    if (expected.start !== objectiveForm.periodStart || expected.end !== objectiveForm.periodEnd) return null;
    return { startQ, endQ };
  };
  const selectedQuarterRange = detectSelectedQuarterRange();
  const isCurrentYearSelected = objectiveForm.periodStart === `${currentYear}-01-01` && objectiveForm.periodEnd === `${currentYear}-12-31`;
  const applyQuarterRange = (startQuarter: number, endQuarter: number) => {
    const normalizedStart = Math.min(startQuarter, endQuarter);
    const normalizedEnd = Math.max(startQuarter, endQuarter);
    const dates = quarterRangeToDates(normalizedStart, normalizedEnd);
    setObjectiveForm((v) => ({ ...v, periodStart: dates.start, periodEnd: dates.end }));
  };
  const handleQuickQuarterSelect = (quarter: 1 | 2 | 3 | 4) => {
    if (!selectedQuarterRange) {
      applyQuarterRange(quarter, quarter);
      return;
    }
    const { startQ, endQ } = selectedQuarterRange;
    if (quarter < startQ) {
      applyQuarterRange(quarter, endQ);
      return;
    }
    if (quarter > endQ) {
      applyQuarterRange(startQ, quarter);
      return;
    }
    applyQuarterRange(quarter, quarter);
  };

  useEffect(() => {
    if (!showObjectiveDrawer || editingObjective) return;
    if (!currentUserTeamId || objectiveForm.teamId) return;
    setObjectiveForm((prev) => ({ ...prev, teamId: currentUserTeamId }));
  }, [showObjectiveDrawer, editingObjective, currentUserTeamId, objectiveForm.teamId]);

  useEffect(() => {
    if (!showObjectiveDrawer) return;

    const loadLinkableKeyResults = async () => {
      const currentLevel = objectiveForm.level;
      if (currentLevel === 'COMPANY') {
        setLinkableKeyResults([]);
        if (objectiveForm.linkedKeyResultId || objectiveForm.linkedKeyResultIds.length > 0) {
          setObjectiveForm((prev) => ({ ...prev, linkedKeyResultId: '', linkedKeyResultIds: [] }));
        }
        return;
      }

      let candidateObjectives: OkrObjective[] = allObjectives.filter((objective) => objective.level === 'COMPANY');
      const memberLinkTeamId = String(objectiveForm.teamId || '').trim();
      if (currentLevel === 'MEMBER') {
        const linkRes = await api
          .getHROkrMemberLinkTargets(memberLinkTeamId || undefined)
          .catch(() => ({ data: [] as OkrObjective[] }));
        candidateObjectives = (Array.isArray(linkRes?.data) ? linkRes.data : []).filter(
          (objective) => objective.level === 'COMPANY' || objective.level === 'TEAM'
        );
      }

      if (!candidateObjectives.length) {
        setLinkableKeyResults([]);
        return;
      }

      const keyResultRows = await Promise.all(
        candidateObjectives.map((objective) =>
          api
            .getHROkrKeyResults(
              objective.id,
              currentLevel === 'MEMBER' && memberLinkTeamId ? { teamId: memberLinkTeamId } : undefined
            )
            .catch(() => [])
        )
      );
      const currentUserId = Number(user?.id || 0);
      const currentObjectiveId = String(editingObjective?.id || '').trim();
      const currentLinkedKrIds = new Set(
        (objectiveForm.linkedKeyResultIds || [])
          .map((item) => String(item || '').trim())
          .filter(Boolean)
      );
      const linkedKrIds = new Set(
        allObjectives
          .filter((objective) => {
            if (!currentUserId) return false;
            const creatorId = Number(objective.createdBy || 0);
            if (creatorId > 0) return creatorId === currentUserId;
            return Number(objective.ownerUserId || 0) === currentUserId;
          })
          .filter((objective) => String(objective.id) !== currentObjectiveId)
          .flatMap((objective) => {
            const multipleIds = Array.isArray((objective as any).linkedKeyResultIds)
              ? (objective as any).linkedKeyResultIds
              : [];
            const fallbackId = String(objective.linkedKeyResultId || '').trim();
            return [...multipleIds, fallbackId]
              .map((value) => String(value || '').trim())
              .filter(Boolean);
          })
      );
      const options = candidateObjectives.flatMap((objective, index) => {
        const objectiveTitle = stripTitlePrefix(String(objective.title || ''), OBJECTIVE_TITLE_PREFIX) || String(objective.title || objective.id);
        const creatorId = Number(objective.createdBy || objective.ownerUserId || 0);
        const creatorProfile = creatorId ? ownerById.get(String(creatorId)) : undefined;
        const creatorName = String(objective.createdByName || creatorProfile?.name || objective.ownerName || tt('common.unknown', 'Unknown'));
        const rows = Array.isArray(keyResultRows[index]) ? keyResultRows[index] : [];
        return rows
          .filter((kr) => {
            const krId = String(kr.id || '').trim();
            if (!krId) return false;
            if (currentLinkedKrIds.has(krId)) return true;
            return !linkedKrIds.has(krId);
          })
          .map((kr) => ({
            id: String(kr.id),
            title: stripTitlePrefix(String(kr.title || ''), KEY_RESULT_TITLE_PREFIX),
            objectiveTitle,
            creatorName,
            creatorAvatarUrl: creatorProfile?.avatarUrl
          }));
      });
      setLinkableKeyResults(options);
      const validSelectedIds = (objectiveForm.linkedKeyResultIds || [])
        .filter((selectedId) => options.some((item) => item.id === selectedId));
      if (validSelectedIds.length !== (objectiveForm.linkedKeyResultIds || []).length) {
        setObjectiveForm((prev) => ({
          ...prev,
          linkedKeyResultIds: validSelectedIds,
          linkedKeyResultId: validSelectedIds[0] || ''
        }));
      }
    };

    loadLinkableKeyResults().catch(() => {
      setLinkableKeyResults([]);
    });
  }, [showObjectiveDrawer, objectiveForm.level, objectiveForm.teamId, objectiveForm.linkedKeyResultId, objectiveForm.linkedKeyResultIds, allObjectives, ownerById]);

  const objectiveStatusChartOption = useMemo(
    () => buildObjectiveStatusChartOption(allObjectives, tt),
    [allObjectives, tt]
  );
  const progressDistributionChartOption = useMemo(
    () => buildProgressDistributionChartOption(allObjectives, tt),
    [allObjectives, tt]
  );

  const handleObjectiveRowClick = (objective: OkrObjective) => {
    setSelectedObjective(objective);
    openEditObjective(objective);
  };
  const handleSelectObjectiveOnly = (objective: OkrObjective) => {
    setSelectedObjective(objective);
  };

  const requestObjectiveDeleteVerification = (objective: OkrObjective) => {
    const linkedKeyResults = keyResultsByObjective[String(objective.id)] || [];
    if (linkedKeyResults.length > 0) {
      showNotification(
        tt('okr.message.objectiveDeleteBlockedByKeyResults', 'Objective cannot be deleted because it still has linked key results'),
        'error'
      );
      return;
    }
    if (!user?.email) {
      showNotification(tt('common.userEmailNotFound', 'User email not found'), 'error');
      return;
    }
    setPendingDeleteTarget({
      type: 'OBJECTIVE',
      id: String(objective.id),
      title: String(objective.title || objective.id)
    });
    setShowDeleteVerification(true);
  };

  const requestKrDeleteVerification = (kr: OkrKeyResult) => {
    if (!user?.email) {
      showNotification(tt('common.userEmailNotFound', 'User email not found'), 'error');
      return;
    }
    setPendingDeleteTarget({
      type: 'KEY_RESULT',
      id: String(kr.id),
      title: String(kr.title || kr.id)
    });
    setShowDeleteVerification(true);
  };

  const handleSendDeleteVerificationCode = async () => {
    if (!pendingDeleteTarget?.title || !user?.email) {
      throw new Error(tt('okr.error.missingDeleteTargetOrUserEmail', 'Missing delete target or user email'));
    }
    const actionName = pendingDeleteTarget.type === 'OBJECTIVE'
      ? `${tt('okr.action.objectiveDeletion', 'OKR Objective Deletion')}: ${pendingDeleteTarget.title}`
      : `${tt('okr.action.keyResultDeletion', 'OKR Key Result Deletion')}: ${pendingDeleteTarget.title}`;
    await api.sendActionCode(user.email, actionName);
    showNotification(tt('common.verification.codeSentToEmail', 'Verification code sent to your email'), 'success');
  };

  const handleVerifyAndDelete = async (code: string) => {
    if (!pendingDeleteTarget || !user?.email) {
      throw new Error(tt('okr.error.missingDeleteTargetOrUserEmail', 'Missing delete target or user email'));
    }
    await api.verifyActionCode(user.email, code);

    if (pendingDeleteTarget.type === 'OBJECTIVE') {
      await api.deleteHROkrObjective(pendingDeleteTarget.id);
      showNotification(tt('okr.message.objectiveDeleted', 'Objective deleted'), 'success');
      setShowObjectiveDrawer(false);
      await Promise.all([loadObjectives(), loadAllObjectives()]);
    } else {
      await api.deleteHROkrKeyResult(pendingDeleteTarget.id);
      showNotification(tt('okr.message.keyResultDeleted', 'Key result deleted'), 'success');
      setShowKrDrawer(false);
      setFollowUpTargetKr(null);
      await loadObjectives();
      if (activeView === 'DASHBOARD') {
        await loadDashboardKeyResults();
      }
    }

    setShowDeleteVerification(false);
    setPendingDeleteTarget(null);
  };

  const averageObjectiveProgress = allObjectives.length
    ? (allObjectives.reduce((sum, objective) => sum + Number(objective.progress || 0), 0) / allObjectives.length).toFixed(2)
    : '0.00';
  const needsAttentionObjectives = allObjectives.filter((objective) => getObjectiveHealth(objective) === 'Needs Attention').length;
  const atRiskObjectives = allObjectives.filter((objective) => getObjectiveHealth(objective) === 'Blocked').length;
  const staleKeyResults = dashboardKeyResults.filter((kr) => {
    const days = getDaysSince(kr.updatedAt || kr.createdAt);
    return typeof days === 'number' && days >= KR_STALE_DAYS;
  }).length;
  const checkInCompliance = useMemo(() => {
    const objectiveById = new Map(allObjectives.map((objective) => [String(objective.id), objective]));
    const teamNameById = new Map(teams.map((team) => [String(team.id), team.name]));
    const total = dashboardKeyResults.length;
    const updated = dashboardKeyResults.filter((kr) => {
      const days = getDaysSince(kr.updatedAt || kr.createdAt);
      return typeof days === 'number' && days < KR_STALE_DAYS;
    }).length;
    const percentage = total > 0 ? (updated / total) * 100 : 0;

    const aggregateBy = (keyResolver: (kr: OkrKeyResult) => string) => {
      const grouped = new Map<string, { updated: number; total: number }>();
      dashboardKeyResults.forEach((kr) => {
        const key = keyResolver(kr);
        const prev = grouped.get(key) || { updated: 0, total: 0 };
        const days = getDaysSince(kr.updatedAt || kr.createdAt);
        const isFresh = typeof days === 'number' && days < KR_STALE_DAYS;
        grouped.set(key, {
          updated: prev.updated + (isFresh ? 1 : 0),
          total: prev.total + 1
        });
      });
      return Array.from(grouped.entries())
        .map(([label, value]) => ({
          label,
          updated: value.updated,
          total: value.total,
          percentage: value.total > 0 ? (value.updated / value.total) * 100 : 0
        }))
        .sort((a, b) => b.total - a.total);
    };

    const byLevel = aggregateBy((kr) => {
      const objective = objectiveById.get(String(kr.objectiveId));
      const level = objective?.level;
      if (level === 'COMPANY') return tt('okr.level.company', 'Company');
      if (level === 'TEAM') return tt('okr.level.team', 'Team');
      if (level === 'MEMBER') return tt('okr.level.member', 'Member');
      return tt('common.unknown', 'Unknown');
    });

    const byTeam = aggregateBy((kr) => {
      const objective = objectiveById.get(String(kr.objectiveId));
      const teamId = objective?.teamId ? String(objective.teamId) : '';
      return teamId ? (teamNameById.get(teamId) || `#${teamId}`) : tt('okr.team.unassigned', 'Unassigned');
    });

    return { total, updated, percentage, byLevel, byTeam };
  }, [allObjectives, dashboardKeyResults, teams, t]);
  const levelLabelMap: Record<OkrLevel, string> = {
    COMPANY: tt('okr.level.company', 'Company'),
    TEAM: tt('okr.level.team', 'Team'),
    MEMBER: tt('okr.level.member', 'Member')
  };
  const teamObjectiveCountById = useMemo(() => objectives.reduce<Record<string, number>>((acc, objective) => {
    const teamId = String(objective.teamId || '').trim();
    if (!teamId) return acc;
    acc[teamId] = (acc[teamId] || 0) + 1;
    return acc;
  }, {}), [objectives]);
  const listObjectives = useMemo(() => {
    if (level !== 'TEAM' || teamCatalogSelectedId === 'ALL') return objectives;
    return objectives.filter((objective) => String(objective.teamId || '').trim() === teamCatalogSelectedId);
  }, [level, objectives, teamCatalogSelectedId]);
  const selectedObjectiveForList = useMemo(() => {
    if (!selectedObjective) return null;
    return listObjectives.find((objective) => String(objective.id) === String(selectedObjective.id)) || null;
  }, [listObjectives, selectedObjective]);

  useEffect(() => {
    if (listScope !== 'BY_LEVEL' || level !== 'TEAM') {
      setTeamCatalogSelectedId('ALL');
      return;
    }
    if (teamCatalogSelectedId === 'ALL') return;
    const exists = teams.some((team) => String(team.id) === teamCatalogSelectedId);
    if (!exists) {
      setTeamCatalogSelectedId('ALL');
    }
  }, [listScope, level, teamCatalogSelectedId, teams]);

  return (
    <div className="space-y-6 animate-fade-in">
      <OkrManagementPageHeader
        tt={tt}
        okrTabItems={okrTabItems}
        activeView={activeView}
        listScope={listScope}
        level={level}
        levelLabelMap={levelLabelMap}
        onSelectDashboard={() => setActiveView('DASHBOARD')}
        onSelectLevel={(next) => {
          setListScope('BY_LEVEL');
          setLevel(next);
          setActiveView('LIST');
        }}
        onSelectMyOkr={() => {
          setListScope('MY_OKR');
          setFilterOwnerId('');
          setActiveView('LIST');
        }}
      />

      {okrTabItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50/80 px-6 py-10 text-center text-sm text-amber-900">
          {tt('okr.message.noSectionPermission', 'You do not have permission to any OKR view. Ask an administrator to grant OKR section access.')}
        </div>
      ) : activeView === 'LIST' ? (
        <OkrListTabContent
          tt={tt}
          listScope={listScope}
              level={level}
          teamCatalogSelectedId={teamCatalogSelectedId}
          setTeamCatalogSelectedId={setTeamCatalogSelectedId}
          objectives={objectives}
          teams={teams}
          teamObjectiveCountById={teamObjectiveCountById}
              loading={loading}
          listObjectives={listObjectives}
              keyResultsByObjective={keyResultsByObjective}
          selectedObjectiveForList={selectedObjectiveForList}
              ownerById={ownerById}
              staleThresholdDays={KR_STALE_DAYS}
          filterKeyword={filterKeyword}
          setFilterKeyword={setFilterKeyword}
          filterOwnerId={filterOwnerId}
          setFilterOwnerId={setFilterOwnerId}
          filterStatus={filterStatus}
          setFilterStatus={setFilterStatus}
          filterKrStatus={filterKrStatus}
          setFilterKrStatus={setFilterKrStatus}
          filterProgressRange={filterProgressRange}
          setFilterProgressRange={setFilterProgressRange}
          members={members}
              canEditObjective={canEditObjective}
              canEditKeyResult={canEditKeyResult}
              onOpenCreateObjective={openCreateObjective}
              onOpenCreateKr={openCreateKr}
              onOpenCreateKrForObjective={openCreateKrForObjective}
          shouldDisableCreateButtonsForLevel={shouldDisableCreateButtonsForLevel}
              onObjectiveRowClick={handleObjectiveRowClick}
              onSelectObjectiveOnly={handleSelectObjectiveOnly}
              onOpenEditObjective={openEditObjective}
              onOpenEditKr={openEditKr}
              onOpenKrFollowUp={openKrFollowUpDrawer}
              onReorderObjectives={handleReorderObjectives}
              onReorderKeyResults={handleReorderKeyResults}
            />
      ) : (
        <OkrDashboardSection
          allObjectivesLength={allObjectives.length}
          dashboardKeyResultsLength={dashboardKeyResults.length}
          averageObjectiveProgress={averageObjectiveProgress}
          atRiskObjectives={atRiskObjectives}
          needsAttentionObjectives={needsAttentionObjectives}
          staleKeyResults={staleKeyResults}
          checkInCompliancePct={checkInCompliance.percentage}
          checkInUpdatedCount={checkInCompliance.updated}
          checkInTotalCount={checkInCompliance.total}
          checkInByLevel={checkInCompliance.byLevel}
          checkInByTeam={checkInCompliance.byTeam}
          dashboardLoading={dashboardLoading}
          objectiveStatusChartOption={objectiveStatusChartOption}
          progressDistributionChartOption={progressDistributionChartOption}
        />
      )}

      <OkrObjectiveDrawerPortal
        open={showObjectiveDrawer}
        tt={tt}
        user={user}
        editingObjective={editingObjective}
        objectiveDrawerReadOnly={objectiveDrawerReadOnly}
        setObjectiveDrawerReadOnly={setObjectiveDrawerReadOnly}
        objectiveForm={objectiveForm}
        setObjectiveForm={setObjectiveForm}
        levelLabelMap={levelLabelMap}
        members={members}
        teams={teams}
        linkableKeyResults={linkableKeyResults}
        currentYear={currentYear}
        selectedQuarterRange={selectedQuarterRange}
        isCurrentYearSelected={isCurrentYearSelected}
        handleQuickQuarterSelect={handleQuickQuarterSelect}
        onClose={() => setShowObjectiveDrawer(false)}
        canEditObjective={canEditObjective}
        requestObjectiveDeleteVerification={requestObjectiveDeleteVerification}
        saveObjective={saveObjective}
        saving={saving}
      />

      <OkrKeyResultDrawer
        open={showKrDrawer}
        onClose={() => {
          setShowKrDrawer(false);
          setFollowUpTargetKr(null);
        }}
        tt={tt}
        editingKr={editingKr}
        krDrawerReadOnly={krDrawerReadOnly}
        setKrDrawerReadOnly={setKrDrawerReadOnly}
        krDrawerTab={krDrawerTab}
        setKrDrawerTab={setKrDrawerTab}
        krForm={krForm}
        setKrForm={setKrForm}
        allObjectives={allObjectives}
        ownObjectivesForKr={ownObjectivesForKr}
        members={members}
        saving={saving}
        saveKr={saveKr}
        canEditKeyResult={canEditKeyResult}
        requestKrDeleteVerification={requestKrDeleteVerification}
        openKrFollowUpDrawer={openKrFollowUpDrawer}
        krProgressLoading={krProgressLoading}
        krProgressEntries={krProgressEntries}
        removeKrProgressFollowUp={removeKrProgressFollowUp}
      />

      <OkrKrFollowUpPortal
        open={showKrFollowUpDrawer}
        onClose={() => {
              setShowKrFollowUpDrawer(false);
              setFollowUpTargetKr(null);
            }}
        tt={tt}
        followUpTargetKr={followUpTargetKr}
        krProgressDate={krProgressDate}
        setKrProgressDate={setKrProgressDate}
        krProgressComment={krProgressComment}
        setKrProgressComment={setKrProgressComment}
        krProgressSaving={krProgressSaving}
        onSave={addKrProgressFollowUp}
      />

      <OkrManagementDialogs
        tt={tt}
        userEmail={user?.email || ''}
        showDeleteVerification={showDeleteVerification}
        pendingDeleteTarget={pendingDeleteTarget}
        onSendDeleteVerificationCode={handleSendDeleteVerificationCode}
        onVerifyAndDelete={handleVerifyAndDelete}
        onCancelDeleteVerification={() => {
          setShowDeleteVerification(false);
          setPendingDeleteTarget(null);
        }}
        dialogConfig={dialogConfig}
        onCloseDialog={closeDialog}
      />

    </div>
  );
};

export default OKRManagement;
