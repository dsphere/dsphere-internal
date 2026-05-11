import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Copy,
  Download,
  Loader2,
  Plus,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import {
  PlainTextInput,
  TabSelector,
  UiButton,
  ConfirmDialog,
  StandardDrawer,
  type TabOption,
} from '@/components/uicontrols';
import CardListFooterPager from '@/components/uicontrols/CardListFooterPager';
import CapacityAssessmentAdminDrawerPreview from './CapacityAssessmentAdminDrawerPreview';
import CapacityAssessmentEntityFormEditor from './CapacityAssessmentEntityFormEditor';
import CapacityAssessmentSetupWizard, {
  type CapacityAssessmentReadiness,
} from './CapacityAssessmentSetupWizard';
import type { CapacityAssessmentEvaluateResult } from './capacityAssessmentTypes';

type AdminTabId =
  | 'versions'
  | 'templates'
  | 'resource-specs'
  | 'app-services'
  | 'component-types'
  | 'condition-branches'
  | 'calculation-rules';

type AdminSegment = 'versions' | 'foundation' | 'policy';

const FOUNDATION_TABS: AdminTabId[] = [
  'resource-specs',
  'app-services',
  'component-types',
  'condition-branches',
];
const POLICY_TABS: AdminTabId[] = ['templates', 'calculation-rules'];

function segmentForTab(tab: AdminTabId): AdminSegment {
  if (tab === 'versions') return 'versions';
  if (FOUNDATION_TABS.includes(tab)) return 'foundation';
  return 'policy';
}

const COLLECTION_ENTITIES: AdminTabId[] = [
  'resource-specs',
  'app-services',
  'component-types',
  'condition-branches',
  'calculation-rules',
];

function rowLabel(row: Record<string, unknown>): string {
  const code = row.code != null ? String(row.code) : '';
  const name = row.name != null ? String(row.name) : row.display_name != null ? String(row.display_name) : '';
  return [code, name].filter(Boolean).join(' — ') || String(row.id ?? '');
}

export type CapacityAssessmentAdminPageProps = {
  /** When true, rendered inside {@link CapacityAssessmentPage} (no page chrome or back link). */
  embedded?: boolean;
};

const CapacityAssessmentAdminPage: React.FC<CapacityAssessmentAdminPageProps> = ({ embedded = false }) => {
  const { t } = useLanguage();
  const { showNotification, showApiError } = useNotification();
  const [activeTab, setActiveTab] = useState<AdminTabId>('versions');
  const [loading, setLoading] = useState(false);
  const [versions, setVersions] = useState<Array<Record<string, unknown>>>([]);
  const [versionsPage, setVersionsPage] = useState(1);
  const [versionsPageSize, setVersionsPageSize] = useState(20);
  const [versionsTotal, setVersionsTotal] = useState(0);
  const [publishSummary, setPublishSummary] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  /** Client-side keyword filter for list tabs (entity id/label; version fields on current page). */
  const [listFilter, setListFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [editingEntity, setEditingEntity] = useState<
    'templates' | 'resource-specs' | 'app-services' | 'component-types' | 'condition-branches' | 'calculation-rules' | null
  >(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ entity: typeof editingEntity; id: string; label: string } | null>(
    null,
  );
  const [rollbackTarget, setRollbackTarget] = useState<{ id: string; versionNo: number } | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [importSnapshot, setImportSnapshot] = useState<Record<string, unknown> | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);
  const previewUserCountInputId = useId();
  const listFilterInputId = useId();
  const [previewTemplates, setPreviewTemplates] = useState<
    Array<{ code: string; name: string; description: string | null; is_default: boolean }>
  >([]);
  const [previewTemplatesLoading, setPreviewTemplatesLoading] = useState(false);
  const [previewTemplateCode, setPreviewTemplateCode] = useState('');
  const [previewIsPoc, setPreviewIsPoc] = useState(false);
  const [previewUserCount, setPreviewUserCount] = useState('8000');
  const [previewUserCountInvalid, setPreviewUserCountInvalid] = useState(false);
  const [previewResult, setPreviewResult] = useState<CapacityAssessmentEvaluateResult | null>(null);
  const [previewSubmitting, setPreviewSubmitting] = useState(false);
  const [readiness, setReadiness] = useState<CapacityAssessmentReadiness | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);

  const loadReadiness = useCallback(async () => {
    setReadinessLoading(true);
    try {
      const r = await api.getCapacityAssessmentAdminReadiness();
      setReadiness(r);
    } catch {
      setReadiness(null);
    } finally {
      setReadinessLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReadiness();
  }, [loadReadiness]);

  const previewDeploymentTabs: TabOption[] = useMemo(
    () => [
      { id: 'poc', label: t('capacityAssessment.isPocYes') },
      { id: 'prod', label: t('capacityAssessment.isPocNo') },
    ],
    [t],
  );

  const activeSegment = useMemo(() => segmentForTab(activeTab), [activeTab]);

  const segmentTabs: TabOption[] = useMemo(
    () => [
      { id: 'versions', label: t('capacityAssessment.admin.segmentVersions') },
      { id: 'foundation', label: t('capacityAssessment.admin.segmentFoundation') },
      { id: 'policy', label: t('capacityAssessment.admin.segmentPolicy') },
    ],
    [t],
  );

  const foundationTabs: TabOption[] = useMemo(
    () => [
      { id: 'resource-specs', label: t('capacityAssessment.admin.tabResourceSpecs') },
      { id: 'app-services', label: t('capacityAssessment.admin.tabAppServices') },
      { id: 'component-types', label: t('capacityAssessment.admin.tabComponentTypes') },
      { id: 'condition-branches', label: t('capacityAssessment.admin.tabConditionBranches') },
    ],
    [t],
  );

  const policyTabs: TabOption[] = useMemo(
    () => [
      { id: 'templates', label: t('capacityAssessment.admin.tabTemplates') },
      { id: 'calculation-rules', label: t('capacityAssessment.admin.tabCalculationRules') },
    ],
    [t],
  );

  const onAdminSegmentChange = useCallback((id: string) => {
    const seg = id as AdminSegment;
    if (seg === 'versions') setActiveTab('versions');
    else if (seg === 'foundation') {
      setActiveTab((cur) => (FOUNDATION_TABS.includes(cur) ? cur : 'resource-specs'));
    } else {
      setActiveTab((cur) => (POLICY_TABS.includes(cur) ? cur : 'templates'));
    }
  }, []);

  const loadVersions = useCallback(
    async (opts?: { page?: number; pageSize?: number }) => {
      const page = opts?.page ?? versionsPage;
      const ps = opts?.pageSize ?? versionsPageSize;
      setLoading(true);
      try {
        let res = await api.getCapacityAssessmentAdminVersions({ page, pageSize: ps });
        if ((res.versions?.length ?? 0) === 0 && (res.total ?? 0) > 0 && page > 1) {
          res = await api.getCapacityAssessmentAdminVersions({ page: 1, pageSize: ps });
          setVersionsPage(1);
        }
        setVersions(res.versions ?? []);
        setVersionsTotal(typeof res.total === 'number' ? res.total : 0);
      } catch (e: unknown) {
        showApiError(e, t('capacityAssessment.admin.loadFailed'));
      } finally {
        setLoading(false);
      }
    },
    [versionsPage, versionsPageSize, showApiError, t],
  );

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCapacityAssessmentAdminTemplatesFull();
      setItems(res.templates ?? []);
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadCollection = useCallback(
    async (entity: (typeof COLLECTION_ENTITIES)[number]) => {
      setLoading(true);
      try {
        const res = await api.getCapacityAssessmentAdminCollection(entity);
        setItems(res.items ?? []);
      } catch (e: unknown) {
        showApiError(e, t('capacityAssessment.admin.loadFailed'));
      } finally {
        setLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    if (activeTab === 'versions') void loadVersions();
    else if (activeTab === 'templates') void loadTemplates();
    else if (COLLECTION_ENTITIES.includes(activeTab)) void loadCollection(activeTab);
  }, [activeTab, loadVersions, loadTemplates, loadCollection]);

  useEffect(() => {
    setListFilter('');
  }, [activeTab]);

  useEffect(() => {
    if (!drawerOpen) return;
    setPreviewResult(null);
    setPreviewUserCountInvalid(false);
    setPreviewSubmitting(false);
    void (async () => {
      setPreviewTemplatesLoading(true);
      try {
        const res = await api.getCapacityAssessmentAdminTemplatesFull();
        const list = res.templates ?? [];
        setPreviewTemplates(
          list.map((r: Record<string, unknown>) => ({
            code: String(r.code ?? ''),
            name: String(r.name ?? ''),
            description: r.description != null ? String(r.description) : null,
            is_default: Boolean(r.is_default),
          })),
        );
        const def = list.find((r: Record<string, unknown>) => r.is_default) || list[0];
        if (def && def.code != null) setPreviewTemplateCode(String(def.code));
      } catch (e: unknown) {
        showApiError(e, t('capacityAssessment.admin.loadFailed'));
      } finally {
        setPreviewTemplatesLoading(false);
      }
    })();
  }, [drawerOpen, showApiError, t]);

  const onPublish = async () => {
    setPublishing(true);
    try {
      await api.postCapacityAssessmentAdminPublish({ summary: publishSummary.trim() || undefined });
      showNotification(t('capacityAssessment.admin.publishOk'), 'success');
      setPublishSummary('');
      setVersionsPage(1);
      await loadVersions({ page: 1, pageSize: versionsPageSize });
      void loadReadiness();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.publishFailed'));
    } finally {
      setPublishing(false);
    }
  };

  const openCreate = (entity: NonNullable<typeof editingEntity>) => {
    setEditingEntity(entity);
    setEditingId(null);
    setDrawerTitle(t('capacityAssessment.admin.drawerCreate'));
    setJsonText('{}');
    setDrawerOpen(true);
  };

  const openEdit = (entity: NonNullable<typeof editingEntity>, row: Record<string, unknown>) => {
    const id = String(row.id ?? '');
    setEditingEntity(entity);
    setEditingId(id);
    setDrawerTitle(t('capacityAssessment.admin.drawerEdit'));
    setJsonText(JSON.stringify(row, null, 2));
    setDrawerOpen(true);
  };

  const saveDrawer = async () => {
    if (!editingEntity) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonText) as Record<string, unknown>;
    } catch {
      showNotification(t('capacityAssessment.admin.invalidJson'), 'error');
      return;
    }
    try {
      if (editingId) {
        await api.putCapacityAssessmentAdminRecord(editingEntity, editingId, parsed);
        showNotification(t('capacityAssessment.admin.saveOk'), 'success');
      } else {
        await api.postCapacityAssessmentAdminRecord(editingEntity, parsed);
        showNotification(t('capacityAssessment.admin.createOk'), 'success');
      }
      setDrawerOpen(false);
      if (activeTab === 'templates') await loadTemplates();
      else if (COLLECTION_ENTITIES.includes(activeTab)) await loadCollection(activeTab as (typeof COLLECTION_ENTITIES)[number]);
      void loadReadiness();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.saveFailed'));
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.entity || !deleteTarget.id) return;
    try {
      await api.deleteCapacityAssessmentAdminRecord(deleteTarget.entity, deleteTarget.id);
      showNotification(t('capacityAssessment.admin.deleteOk'), 'success');
      setDeleteTarget(null);
      if (activeTab === 'templates') await loadTemplates();
      else if (COLLECTION_ENTITIES.includes(activeTab)) await loadCollection(activeTab as (typeof COLLECTION_ENTITIES)[number]);
      void loadReadiness();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.deleteFailed'));
    }
  };

  const confirmRollback = async () => {
    if (!rollbackTarget || rollingBack) return;
    setRollingBack(true);
    try {
      await api.postCapacityAssessmentAdminRollback(rollbackTarget.id);
      showNotification(t('capacityAssessment.admin.rollbackOk'), 'success');
      setRollbackTarget(null);
      await loadVersions();
      void loadReadiness();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.rollbackFailed'));
    } finally {
      setRollingBack(false);
    }
  };

  const onExportJson = async () => {
    setBulkBusy(true);
    try {
      const data = await api.getCapacityAssessmentAdminConfigExport();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `capacity-config-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showNotification(t('capacityAssessment.admin.exportOk'), 'success');
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.exportFailed'));
    } finally {
      setBulkBusy(false);
    }
  };

  const onImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      setImportSnapshot(parsed);
    } catch {
      showNotification(t('capacityAssessment.admin.importInvalidJson'), 'error');
    }
    e.target.value = '';
  };

  const runDrawerPreview = async () => {
    if (!previewTemplateCode.trim()) {
      showNotification(t('capacityAssessment.noTemplates'), 'warning');
      return;
    }
    const uc = Number.parseInt(String(previewUserCount).trim(), 10);
    if (!previewIsPoc && (!Number.isFinite(uc) || uc < 1)) {
      setPreviewUserCountInvalid(true);
      showNotification(t('capacityAssessment.userCountHint'), 'warning');
      return;
    }
    setPreviewUserCountInvalid(false);
    setPreviewSubmitting(true);
    setPreviewResult(null);
    try {
      const res = await api.postCapacityAssessmentAdminEvaluatePreview({
        templateCode: previewTemplateCode.trim(),
        input: previewIsPoc ? { isPoc: true } : { isPoc: false, userCount: uc },
      });
      setPreviewResult(res as CapacityAssessmentEvaluateResult);
    } catch (err: unknown) {
      const code = (err as { data?: { code?: string } })?.data?.code;
      if (code === 'CAP_TEMPLATE_INVALID') {
        showNotification(t('capacityAssessment.errorCode.CAP_TEMPLATE_INVALID'), 'error');
      } else if (code === 'CAP_INPUT_USER_COUNT') {
        showNotification(t('capacityAssessment.errorCode.CAP_INPUT_USER_COUNT'), 'error');
      } else if (code === 'CAP_CHOICES_INCOMPLETE') {
        showNotification(t('capacityAssessment.errorCode.CAP_CHOICES_INCOMPLETE'), 'error');
      } else if (code === 'CAP_CHOICES_UNKNOWN_KEY') {
        showNotification(t('capacityAssessment.errorCode.CAP_CHOICES_UNKNOWN_KEY'), 'error');
      } else if (code === 'CAP_CHOICE_INVALID') {
        showNotification(t('capacityAssessment.errorCode.CAP_CHOICE_INVALID'), 'error');
      } else if (code === 'CAP_CONDITION_BRANCH_INVALID') {
        showNotification(t('capacityAssessment.errorCode.CAP_CONDITION_BRANCH_INVALID'), 'error');
      } else {
        showApiError(err, t('capacityAssessment.evaluateFailed'));
      }
    } finally {
      setPreviewSubmitting(false);
    }
  };

  const duplicateRow = async (entity: NonNullable<typeof editingEntity>, row: Record<string, unknown>) => {
    const id = String(row.id ?? '');
    if (!id || !entity) return;
    try {
      await api.postCapacityAssessmentAdminDuplicate({ entity, id });
      showNotification(t('capacityAssessment.admin.duplicateOk'), 'success');
      if (activeTab === 'templates') await loadTemplates();
      else if (COLLECTION_ENTITIES.includes(activeTab)) await loadCollection(activeTab as (typeof COLLECTION_ENTITIES)[number]);
      void loadReadiness();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.duplicateFailed'));
    }
  };

  const versionsRangeStart = versionsTotal === 0 ? 0 : (versionsPage - 1) * versionsPageSize + 1;
  const versionsRangeEnd = Math.min(versionsPage * versionsPageSize, versionsTotal);

  const filteredEntityItems = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return items;
    return items.filter((row) => {
      const blob = `${rowLabel(row)} ${String(row.id ?? '')}`.toLowerCase();
      return blob.includes(q);
    });
  }, [items, listFilter]);

  const filteredVersions = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return versions;
    return versions.filter((v) => {
      const blob = `${String(v.version_no ?? '')} ${String(v.summary ?? '')} ${String(v.created_at ?? '')}`.toLowerCase();
      return blob.includes(q);
    });
  }, [versions, listFilter]);

  const listFilterQuery = listFilter.trim();
  const filterInputClassName =
    'w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

  const confirmImport = async () => {
    if (!importSnapshot || bulkBusy) return;
    setBulkBusy(true);
    try {
      await api.postCapacityAssessmentAdminConfigImport(importSnapshot);
      showNotification(t('capacityAssessment.admin.importOk'), 'success');
      setImportSnapshot(null);
      setVersionsPage(1);
      await loadVersions({ page: 1, pageSize: versionsPageSize });
      if (activeTab === 'templates') await loadTemplates();
      else if (COLLECTION_ENTITIES.includes(activeTab)) await loadCollection(activeTab as (typeof COLLECTION_ENTITIES)[number]);
      void loadReadiness();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.admin.importFailed'));
    } finally {
      setBulkBusy(false);
    }
  };

  const renderVersions = () => (
    <div className="space-y-5">
      <div className="bg-white border border-gray-200 rounded-xl p-4 md:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-gray-800">{t('capacityAssessment.admin.publishTitle')}</h2>
        <p className="text-xs text-gray-500">{t('capacityAssessment.admin.publishHint')}</p>
        <textarea
          className="w-full min-h-[80px] border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={publishSummary}
          onChange={(e) => setPublishSummary(e.target.value)}
          placeholder={t('capacityAssessment.admin.publishPlaceholder')}
        />
        <UiButton
          type="button"
          disabled={publishing}
          onClick={() => void onPublish()}
          className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {publishing ? <Loader2 className="animate-spin" size={16} /> : null}
          {t('capacityAssessment.admin.publishButton')}
        </UiButton>
      </div>
      <div className="bg-white border border-gray-200 rounded-xl p-4 md:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-gray-800">{t('capacityAssessment.admin.importExportTitle')}</h2>
        <p className="text-xs text-gray-500">{t('capacityAssessment.admin.importExportHint')}</p>
        <div className="flex flex-wrap gap-2">
          <UiButton
            type="button"
            disabled={bulkBusy}
            onClick={() => void onExportJson()}
            className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
          >
            {bulkBusy ? <Loader2 className="animate-spin" size={16} /> : <Download size={16} />}
            {t('capacityAssessment.admin.exportJson')}
          </UiButton>
          {/* eslint-disable-next-line no-restricted-syntax -- hidden JSON file picker; no uicontrol file input */}
          <input
            ref={importFileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void onImportFileChange(e)}
          />
          <UiButton
            type="button"
            disabled={bulkBusy}
            onClick={() => importFileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
          >
            <Upload size={16} />
            {t('capacityAssessment.admin.importJson')}
          </UiButton>
        </div>
      </div>
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 text-sm font-medium text-gray-800">
          {t('capacityAssessment.admin.versionHistory')}
        </div>
        <div className="px-4 py-2 border-b border-gray-200 bg-white">
          <label htmlFor={listFilterInputId} className="sr-only">
            {t('capacityAssessment.admin.filterLabel')}
          </label>
          <PlainTextInput
            id={listFilterInputId}
            type="search"
            value={listFilter}
            onChange={(e) => setListFilter(e.target.value)}
            placeholder={t('capacityAssessment.admin.filterPlaceholder')}
            className={`max-w-md ${filterInputClassName}`}
            autoComplete="off"
            name="capacityAdminVersionFilter"
          />
        </div>
        <div className="overflow-x-auto max-h-[min(60vh,480px)] overflow-y-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)]">{t('capacityAssessment.admin.colVersion')}</th>
                <th className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)]">{t('capacityAssessment.admin.colSummary')}</th>
                <th className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)]">{t('capacityAssessment.admin.colCreated')}</th>
                <th className="sticky top-0 z-10 text-right py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)]">{t('capacityAssessment.admin.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredVersions.map((v) => (
                <tr key={String(v.id)} className="border-b border-gray-100 last:border-0 odd:bg-white even:bg-gray-50/40 hover:bg-indigo-50/40">
                  <td className="py-2 px-3 tabular-nums">{String(v.version_no ?? '')}</td>
                  <td className="py-2 px-3 text-gray-700 max-w-md truncate">
                    {String(v.summary ?? t('capacityAssessment.emptyCellDisplay'))}
                  </td>
                  <td className="py-2 px-3 text-gray-600 text-xs">
                    {String(v.created_at ?? t('capacityAssessment.emptyCellDisplay'))}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <UiButton
                      type="button"
                      disabled={rollingBack}
                      className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-900 text-xs font-medium bg-transparent shadow-none border-0 p-0 disabled:opacity-50"
                      onClick={() =>
                        setRollbackTarget({
                          id: String(v.id ?? ''),
                          versionNo: Number(v.version_no) || 0,
                        })
                      }
                    >
                      <RotateCcw size={14} />
                      {t('capacityAssessment.admin.rollbackButton')}
                    </UiButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {versions.length === 0 ? (
            <p className="p-4 text-sm text-gray-500">{t('capacityAssessment.admin.noVersions')}</p>
          ) : filteredVersions.length === 0 && listFilterQuery ? (
            <p className="p-4 text-sm text-gray-500">{t('capacityAssessment.admin.filterNoMatches')}</p>
          ) : null}
        </div>
        {versionsTotal > 0 ? (
          <CardListFooterPager
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-gray-200 bg-gray-50 text-sm text-gray-700"
            totalItems={versionsTotal}
            currentPage={versionsPage}
            pageSize={versionsPageSize}
            pageSizeOptions={[10, 20, 50, 100]}
            leftSummary={
              <span>
                {t('capacityAssessment.admin.paginationSummary')
                  .replace('{{start}}', String(versionsRangeStart))
                  .replace('{{end}}', String(versionsRangeEnd))
                  .replace('{{total}}', String(versionsTotal))}
              </span>
            }
            onPageChange={(p) => {
              setVersionsPage(p);
              void loadVersions({ page: p, pageSize: versionsPageSize });
            }}
            onPageSizeChange={(size) => {
              setVersionsPageSize(size);
              setVersionsPage(1);
              void loadVersions({ page: 1, pageSize: size });
            }}
            labels={{
              showing: t('common.showing'),
              to: t('common.to'),
              of: t('common.of'),
              results: t('common.results'),
              page: t('common.page'),
              go: t('customerList.pagination.go'),
            }}
          />
        ) : null}
      </div>
    </div>
  );

  const renderEntityTable = (entity: NonNullable<typeof editingEntity>) => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-0 max-w-md">
          <label htmlFor={listFilterInputId} className="sr-only">
            {t('capacityAssessment.admin.filterLabel')}
          </label>
          <PlainTextInput
            id={listFilterInputId}
            type="search"
            value={listFilter}
            onChange={(e) => setListFilter(e.target.value)}
            placeholder={t('capacityAssessment.admin.filterPlaceholder')}
            className={filterInputClassName}
            autoComplete="off"
            name="capacityAdminEntityFilter"
          />
        </div>
        <UiButton
          type="button"
          onClick={() => openCreate(entity)}
          className="inline-flex shrink-0 items-center gap-2 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus size={16} />
          {t('capacityAssessment.admin.add')}
        </UiButton>
      </div>
      {entity === 'condition-branches' ? (
        <div className="rounded-lg border border-blue-100 bg-blue-50/80 px-4 py-3 text-sm text-blue-950">
          <p className="font-medium text-blue-900">{t('capacityAssessment.admin.conditionBranchListHintTitle')}</p>
          <p className="mt-1 text-xs text-blue-900/90 leading-relaxed">{t('capacityAssessment.admin.conditionBranchListHintBody')}</p>
        </div>
      ) : null}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[min(65vh,560px)] overflow-y-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)]">{t('capacityAssessment.admin.colId')}</th>
                <th className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)]">{t('capacityAssessment.admin.colLabel')}</th>
                <th className="sticky top-0 z-10 text-right py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)]">{t('capacityAssessment.admin.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntityItems.map((row) => {
                const id = String(row.id ?? '');
                return (
                  <tr key={id} className="border-b border-gray-100 last:border-0 odd:bg-white even:bg-gray-50/40 hover:bg-indigo-50/40">
                    <td className="py-2 px-3 font-mono text-xs text-gray-600">{id}</td>
                    <td className="py-2 px-3 text-gray-800">{rowLabel(row)}</td>
                    <td className="py-2 px-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                        <UiButton
                          type="button"
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs font-medium bg-transparent shadow-none border-0 p-0"
                          onClick={() => openEdit(entity, row)}
                        >
                          <Pencil size={14} />
                          {t('capacityAssessment.admin.edit')}
                        </UiButton>
                        <UiButton
                          type="button"
                          className="inline-flex items-center gap-1 text-gray-700 hover:text-gray-900 text-xs font-medium bg-transparent shadow-none border-0 p-0"
                          onClick={() => void duplicateRow(entity, row)}
                        >
                          <Copy size={14} />
                          {t('capacityAssessment.admin.duplicateButton')}
                        </UiButton>
                        <UiButton
                          type="button"
                          className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 text-xs font-medium bg-transparent shadow-none border-0 p-0"
                          onClick={() =>
                            setDeleteTarget({ entity, id, label: rowLabel(row) })
                          }
                        >
                          <Trash2 size={14} />
                          {t('capacityAssessment.admin.delete')}
                        </UiButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {items.length === 0 ? (
            <p className="p-4 text-sm text-gray-500">{t('capacityAssessment.admin.emptyList')}</p>
          ) : filteredEntityItems.length === 0 && listFilterQuery ? (
            <p className="p-4 text-sm text-gray-500">{t('capacityAssessment.admin.filterNoMatches')}</p>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className={embedded ? 'space-y-4' : 'min-h-full bg-gray-50'}>
      <div className={embedded ? 'space-y-5 rounded-xl border border-gray-200 bg-white p-4 md:p-5' : 'max-w-6xl mx-auto p-6 space-y-5'}>
        {!embedded ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/capacity-assessment"
                className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900"
              >
                <ArrowLeft size={16} />
                {t('capacityAssessment.admin.backToAssessment')}
              </Link>
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-gray-800">{t('capacityAssessment.admin.pageTitle')}</h1>
              <p className="mt-1 text-sm text-gray-600">{t('capacityAssessment.admin.pageSubtitle')}</p>
            </div>
          </>
        ) : null}

        {!readinessLoading && readiness ? (
          readiness.condition_branches === 0 ||
          readiness.app_services === 0 ||
          readiness.component_types === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p className="font-medium text-amber-900">{t('capacityAssessment.admin.bannerPhase1Title')}</p>
              <p className="mt-1 text-xs text-amber-900/95 leading-relaxed">{t('capacityAssessment.admin.bannerPhase1Body')}</p>
            </div>
          ) : readiness.evaluation_templates === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p className="font-medium text-amber-900">{t('capacityAssessment.admin.bannerPhase2Title')}</p>
              <p className="mt-1 text-xs text-amber-900/95 leading-relaxed">{t('capacityAssessment.admin.bannerPhase2Body')}</p>
            </div>
          ) : null
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
          <div className="space-y-3 flex-1 min-w-0">
            <TabSelector
              tabs={segmentTabs}
              activeTab={activeSegment}
              onTabChange={(id) => onAdminSegmentChange(id)}
              activeVariant="neutral"
              density="compact"
            />
            {activeSegment === 'foundation' ? (
              <TabSelector
                tabs={foundationTabs}
                activeTab={activeTab}
                onTabChange={(id) => setActiveTab(id as AdminTabId)}
                activeVariant="neutral"
                density="compact"
              />
            ) : null}
            {activeSegment === 'policy' ? (
              <TabSelector
                tabs={policyTabs}
                activeTab={activeTab}
                onTabChange={(id) => setActiveTab(id as AdminTabId)}
                activeVariant="neutral"
                density="compact"
              />
            ) : null}
          </div>
          <UiButton
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex shrink-0 items-center gap-2 rounded-md border border-blue-200 bg-white px-3 py-1.5 text-sm font-medium text-blue-800 hover:bg-blue-50"
          >
            <Sparkles size={16} aria-hidden />
            {t('capacityAssessment.admin.openSetupWizard')}
          </UiButton>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-8 text-gray-600 text-sm">
            <Loader2 className="animate-spin" size={18} />
            {t('capacityAssessment.admin.loading')}
          </div>
        ) : activeTab === 'versions' ? (
          renderVersions()
        ) : activeTab === 'templates' ? (
          renderEntityTable('templates')
        ) : COLLECTION_ENTITIES.includes(activeTab) ? (
          renderEntityTable(activeTab)
        ) : null}

        <StandardDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title={drawerTitle}
          subtitle={
            editingEntity === 'templates'
              ? t('capacityAssessment.admin.templateFormHint')
              : editingEntity === 'condition-branches'
                ? t('capacityAssessment.admin.conditionBranchDrawerSubtitle')
                : editingEntity === 'calculation-rules'
                  ? t('capacityAssessment.admin.calculationRuleDrawerSubtitle')
                  : editingEntity
                    ? t('capacityAssessment.admin.collectionFormHint')
                    : t('capacityAssessment.admin.jsonHint')
          }
          widthClass="md:w-[80vw] md:min-w-[800px]"
          footer={
            <div className="flex justify-end gap-2">
              <UiButton
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {t('capacityAssessment.admin.cancel')}
              </UiButton>
              <UiButton
                type="button"
                onClick={() => void saveDrawer()}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
              >
                {t('capacityAssessment.admin.save')}
              </UiButton>
            </div>
          }
        >
          <div className="space-y-4">
            {editingEntity ? (
              <CapacityAssessmentEntityFormEditor
                key={`${editingEntity}-${editingId ?? 'new'}`}
                entity={editingEntity}
                initialJsonText={jsonText}
                onChange={setJsonText}
              />
            ) : null}
            <CapacityAssessmentAdminDrawerPreview
              templates={previewTemplates}
              templatesLoading={previewTemplatesLoading}
              templateCode={previewTemplateCode}
              onTemplateCodeChange={setPreviewTemplateCode}
              isPoc={previewIsPoc}
              onIsPocChange={setPreviewIsPoc}
              userCount={previewUserCount}
              onUserCountChange={setPreviewUserCount}
              userCountInvalid={previewUserCountInvalid}
              onClearUserCountInvalid={() => setPreviewUserCountInvalid(false)}
              userCountInputId={previewUserCountInputId}
              deploymentTabs={previewDeploymentTabs}
              previewSubmitting={previewSubmitting}
              onRunPreview={() => void runDrawerPreview()}
              previewResult={previewResult}
            />
          </div>
        </StandardDrawer>

        <CapacityAssessmentSetupWizard
          open={wizardOpen}
          onClose={() => setWizardOpen(false)}
          readiness={readiness}
          readinessLoading={readinessLoading}
          onNavigateTab={(tab) => {
            setActiveTab(tab);
            setWizardOpen(false);
          }}
        />

        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          title={t('capacityAssessment.admin.deleteTitle')}
          message={
            deleteTarget
              ? `${t('capacityAssessment.admin.deleteMessagePrefix')} "${deleteTarget.label}"`
              : ''
          }
          confirmText={t('capacityAssessment.admin.deleteConfirm')}
          cancelText={t('capacityAssessment.admin.cancel')}
          variant="danger"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void confirmDelete()}
        />

        <ConfirmDialog
          isOpen={Boolean(rollbackTarget)}
          title={t('capacityAssessment.admin.rollbackTitle')}
          message={
            rollbackTarget
              ? t('capacityAssessment.admin.rollbackMessage').replace('{versionNo}', String(rollbackTarget.versionNo))
              : ''
          }
          confirmText={t('capacityAssessment.admin.rollbackButton')}
          cancelText={t('capacityAssessment.admin.cancel')}
          variant="warning"
          onCancel={() => setRollbackTarget(null)}
          onConfirm={() => void confirmRollback()}
        />

        <ConfirmDialog
          isOpen={Boolean(importSnapshot)}
          title={t('capacityAssessment.admin.importConfirmTitle')}
          message={t('capacityAssessment.admin.importConfirmMessage')}
          confirmText={t('capacityAssessment.admin.importConfirmButton')}
          cancelText={t('capacityAssessment.admin.cancel')}
          variant="warning"
          onCancel={() => setImportSnapshot(null)}
          onConfirm={() => void confirmImport()}
        />
      </div>
    </div>
  );
};

export default CapacityAssessmentAdminPage;
