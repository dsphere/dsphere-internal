import React, { useState, useEffect, useRef, useCallback, useImperativeHandle, forwardRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { X, Copy, Check, Code, Table as TableIcon, ChevronRight, ChevronDown, Filter, RefreshCw, Save, Download, Upload, Pencil } from 'lucide-react';
import { getAuthHeaders } from '../../../utils/auth';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { api } from '../../../services/api';
import {
  parseMenuJsonToRootRecord,
  parseStrategyJsonToArray,
  menuJsonToTreeNodes,
  strategyJsonToTreeNodes,
  getMenuJsonNodeByCatalogId,
  getStrategyJsonNodeByCatalogId,
} from '../../../utils/resourceVersionMenuStrategyParse';
import { collectAllNodeIds, firstNodeId } from './ProductStructureCatalogTree';
import {
  type MenuTableRow,
  type StrategyTableRow,
  getMutableMenuNodeByCatalogId,
  removeMenuNodeByCatalogId,
  getMutableStrategyNodeByCatalogId,
  removeStrategyNodeByCatalogId,
} from './ProductStructureNodeHelpers';
import {
  normalizeMenuWithDescription,
  normalizeStrategyWithDescription,
  normalizeFeatureJsonForStructuredView,
} from './ProductStructureDataUtils';
import { MenuNodeDrawer, StrategyNodeDrawer } from './ProductStructureNodeDrawers';
import {
  ProductStructureMenuEditPanel,
  ProductStructureStrategyEditPanel,
  ProductStructureFeatureEditPanel,
} from './ProductStructureEditPanels';
import ProductStructureFullMatrixView from './ProductStructureFullMatrixView';
import ProductStructureStructuredView from './ProductStructureStructuredView';
import { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import {
  ProductStructureFeatureFallbackView,
  ProductStructureSaveVersionModal,
} from './ProductStructureDetailAuxiliary';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import { StandardCombox } from '../../uicontrols';

interface ProductStructureDetailProps {
  versionId: string;
  onClose?: () => void;
  isStandalone?: boolean;
  /** When true, render inline in a panel (e.g. under product line tab) with a back button; no overlay/portal */
  embedInPanel?: boolean;
  /** Called after save succeeds; if overwrite returned a different record id, parent may navigate to it */
  onSaved?: (record: any) => void;
  /** When true, save directly with current version number, skipping the version input modal */
  skipVersionModal?: boolean;
  /** Explicitly control back-button visibility; when undefined, falls back to (isStandalone || embedInPanel) && onClose */
  showBackButton?: boolean;
  /**
   * When set (true/false), edit mode follows the parent (e.g. iteration global edit).
   * Toolbar 「编辑」 is hidden; true = auto enter edit when data is ready, false = exit edit.
   */
  externalEditMode?: boolean;
  /** Iteration embed: notify when menu/strategy draft differs from server (for global Save button enable) */
  onExternalResourceDraftChange?: (dirty: boolean) => void;
  /**
   * QA → Module Management embed: only Menu + Strategy tabs; title row is text-only (no actions).
   * Parent should provide navigation (e.g. back to version list).
   */
  qaModulesEmbed?: boolean;
  /** Product line embed: use QA Module Management style catalog + right panel in Menu tab. */
  menuTabQaCatalogLayout?: boolean;
  /** Optional parent toolbar slot for embed mode actions. */
  registerToolbar?: (toolbar: React.ReactNode | null) => void;
}

/** Ref for embedding under iteration global save/cancel (no inner save/cancel in external edit mode) */
export type ProductStructureDetailSaveHandle = {
  saveFromParent: () => Promise<{ ok: boolean; aborted?: boolean; error?: string }>;
  hasUnsavedResourceEdits: () => boolean;
};

interface ProductStructureDetailRecord {
  id: string;
  version: string;
  description: string;
  created_by: string;
  created_at: string;
  menu_json: any;
  strategy_json: any;
  feature_json: any;
  all_feature_json: any;
  feature_group_json: any;
  synced_to_baseline?: boolean | null;
  product_line_id?: string | null;
  iteration_id?: string | null;
}

// Add Filter State type
type FilterState =
  | { type: 'none' }
  | { type: 'menu'; value: string } // value is menuUid
  | { type: 'feature'; value: string }; // value is configCode

const DEFAULT_MENU_DESCRIPTION = '请添加菜单描述';
const DEFAULT_STRATEGY_DESCRIPTION = '请添加策略描述';

const toCodeSlug = (value: string): string =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const splitCsv = (value: string): string[] =>
  String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const normalizeFeatureRows = (raw: unknown): Array<Record<string, any>> =>
  normalizeFeatureJsonForStructuredView(raw)
    .map((item) => {
      if (item == null || typeof item !== 'object' || Array.isArray(item)) return null;
      const row = { ...(item as Record<string, any>) };
      const name = String(row.name || '').trim();
      const configCode = String(row.configCode || row.code || '').trim();
      return {
        ...row,
        name,
        configCode,
        des: row.des ?? row.description ?? '',
        menuUids: Array.isArray(row.menuUids)
          ? row.menuUids.map((x: unknown) => String(x))
          : Array.isArray(row.menu_uids)
            ? row.menu_uids.map((x: unknown) => String(x))
            : [],
        mutexEl: Array.isArray(row.mutexEl) ? row.mutexEl.map((x: unknown) => String(x)) : [],
      };
    })
    .filter(Boolean) as Array<Record<string, any>>;

const buildFeatureJsonForPersist = (
  rows: Array<Record<string, any>>,
  rawFeatureJson: unknown
): unknown => {
  if (
    rawFeatureJson
    && typeof rawFeatureJson === 'object'
    && !Array.isArray(rawFeatureJson)
    && Object.keys(rawFeatureJson as Record<string, unknown>).length > 0
  ) {
    const mapped: Record<string, Record<string, any>> = {};
    rows.forEach((row, idx) => {
      const key = String(row.configCode || row.code || `feature_${idx + 1}`);
      mapped[key] = {
        ...row,
        configCode: key,
      };
    });
    return mapped;
  }
  return rows;
};

const ProductStructureDetail = forwardRef<ProductStructureDetailSaveHandle, ProductStructureDetailProps>(function ProductStructureDetail(
  { versionId, onClose, isStandalone = false, embedInPanel = false, onSaved, skipVersionModal = false, showBackButton: showBackButtonProp, externalEditMode, onExternalResourceDraftChange, qaModulesEmbed = false, menuTabQaCatalogLayout = false, registerToolbar },
  ref
) {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<ProductStructureDetailRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const [embedTab, setEmbedTab] = useState('menu');
  const [embedViewMode, setEmbedViewMode] = useState<'json' | 'structured'>('structured');

  const activeTab = embedInPanel ? embedTab : (searchParams.get('tab') || 'menu');
  const viewMode = embedInPanel ? embedViewMode : ((searchParams.get('view') as 'json' | 'structured') || 'structured');

  const setActiveTab = (tab: string) => {
    if (embedInPanel) setEmbedTab(tab);
    else setSearchParams(prev => { prev.set('tab', tab); return prev; }, { replace: true });
  };

  const setViewMode = (mode: 'json' | 'structured') => {
    if (embedInPanel) setEmbedViewMode(mode);
    else setSearchParams(prev => { prev.set('view', mode); return prev; }, { replace: true });
  };

  const [selectedStrategyIndex, setSelectedStrategyIndex] = useState(0);
  const [selectedMenuKey, setSelectedMenuKey] = useState<string>('');
  const [selectedMenuCatalogNodeId, setSelectedMenuCatalogNodeId] = useState<string | null>(null);
  const [expandedMenuCatalogNodeIds, setExpandedMenuCatalogNodeIds] = useState<Set<string>>(new Set());
  const [isMenuCatalogCollapsed, setIsMenuCatalogCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [filterState, setFilterState] = useState<FilterState>({ type: 'none' });
  const [menuTableSearchKeyword, setMenuTableSearchKeyword] = useState('');
  const [selectedStrategyCatalogNodeId, setSelectedStrategyCatalogNodeId] = useState<string | null>(null);
  const [expandedStrategyCatalogNodeIds, setExpandedStrategyCatalogNodeIds] = useState<Set<string>>(new Set());
  const [isStrategyCatalogCollapsed, setIsStrategyCatalogCollapsed] = useState(false);
  const [strategyTableSearchKeyword, setStrategyTableSearchKeyword] = useState('');
  const [isMenuNodeDrawerOpen, setIsMenuNodeDrawerOpen] = useState(false);
  const [menuNodeDrawerMode, setMenuNodeDrawerMode] = useState<'create' | 'edit'>('create');
  const [menuNodeDrawerTargetCatalogId, setMenuNodeDrawerTargetCatalogId] = useState<string | null>(null);
  const [menuNodeForm, setMenuNodeForm] = useState<{ name: string; uid: string; description: string }>({
    name: '',
    uid: '',
    description: '',
  });
  const [savingMenuNode, setSavingMenuNode] = useState(false);
  const [deletingMenuNode, setDeletingMenuNode] = useState(false);
  const [isDeleteMenuNodeConfirmOpen, setIsDeleteMenuNodeConfirmOpen] = useState(false);
  const [isStrategyNodeDrawerOpen, setIsStrategyNodeDrawerOpen] = useState(false);
  const [strategyNodeDrawerMode, setStrategyNodeDrawerMode] = useState<'create' | 'edit'>('create');
  const [strategyNodeDrawerTargetCatalogId, setStrategyNodeDrawerTargetCatalogId] = useState<string | null>(null);
  const [strategyNodeForm, setStrategyNodeForm] = useState<{ name: string; code: string; description: string }>({
    name: '',
    code: '',
    description: '',
  });
  const [savingStrategyNode, setSavingStrategyNode] = useState(false);
  const [deletingStrategyNode, setDeletingStrategyNode] = useState(false);
  const [isDeleteStrategyNodeConfirmOpen, setIsDeleteStrategyNodeConfirmOpen] = useState(false);

  const [isEditMode, setIsEditMode] = useState(false);
  const [editMenuJson, setEditMenuJson] = useState<Record<string, { name: string; uid: string; children?: any[] }>>({});
  const [editStrategyJson, setEditStrategyJson] = useState<any[]>([]);
  const [editFeatureJson, setEditFeatureJson] = useState<Array<Record<string, any>>>([]);
  const [saveVersionModalOpen, setSaveVersionModalOpen] = useState(false);
  const [saveVersionInput, setSaveVersionInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showOverwriteConfirm, setShowOverwriteConfirm] = useState(false);
  const [renameVersionModalOpen, setRenameVersionModalOpen] = useState(false);
  const [renameVersionInput, setRenameVersionInput] = useState('');
  const [renameVersionSaving, setRenameVersionSaving] = useState(false);
  const [renameVersionError, setRenameVersionError] = useState<string | null>(null);
  const [isAddFeatureDrawerOpen, setIsAddFeatureDrawerOpen] = useState(false);
  const [addFeatureForm, setAddFeatureForm] = useState({
    name: '',
    configCode: '',
    menuUids: [] as string[],
    mutexElText: '',
    des: '',
  });
  const [activeBaselineVersion, setActiveBaselineVersion] = useState<string | null>(null);
  /** 迭代快照与当前激活基线的菜单/策略/功能 JSON 是否不一致（版本号仍可能相同） */
  const [contentDriftFromActiveBaseline, setContentDriftFromActiveBaseline] = useState(false);
  const menuCatalogTreeNodes = useMemo(
    () => menuJsonToTreeNodes(data?.menu_json),
    [data?.menu_json]
  );
  const strategyCatalogTreeNodes = useMemo(
    () => strategyJsonToTreeNodes(data?.strategy_json),
    [data?.strategy_json]
  );
  const featureMenuUidOptions = useMemo(() => {
    const sourceMenuRecord =
      Object.keys(editMenuJson || {}).length > 0 ? editMenuJson : parseMenuJsonToRootRecord(data?.menu_json);
    if (!sourceMenuRecord || typeof sourceMenuRecord !== 'object') return [];

    const seen = new Set<string>();
    const options: Array<{ uid: string; name: string }> = [];

    const visitNode = (node: any) => {
      if (!node || typeof node !== 'object') return;
      const uid = String(node.uid || '').trim();
      const name = String(node.name || '').trim();
      if (uid && !seen.has(uid)) {
        seen.add(uid);
        options.push({ uid, name: name || uid });
      }
      if (Array.isArray(node.children)) {
        node.children.forEach(visitNode);
      }
    };

    Object.values(sourceMenuRecord).forEach(visitNode);
    return options;
  }, [data?.menu_json, editMenuJson]);
  const featureMenuUidComboxOptions = useMemo(
    () =>
      featureMenuUidOptions.map((option) => ({
        value: option.uid,
        label: `${option.name} (${option.uid})`,
      })),
    [featureMenuUidOptions]
  );

  // Reset filter when tab changes
  useEffect(() => {
    setFilterState({ type: 'none' });
  }, [activeTab]);

  useEffect(() => {
    const record = parseMenuJsonToRootRecord(data?.menu_json);
    if (record && Object.keys(record).length > 0) {
      const keys = Object.keys(record);
      setSelectedMenuKey((prev) => (prev && keys.includes(prev) ? prev : keys[0]));
    }
  }, [data]);

  useEffect(() => {
    if (!menuTabQaCatalogLayout) return;
    if (activeTab !== 'menu') return;
    const firstId = firstNodeId(menuCatalogTreeNodes);
    setSelectedMenuCatalogNodeId((prev) => {
      if (prev && getMenuJsonNodeByCatalogId(data?.menu_json, prev) !== undefined) return prev;
      return firstId;
    });
    setExpandedMenuCatalogNodeIds(new Set(collectAllNodeIds(menuCatalogTreeNodes)));
  }, [menuTabQaCatalogLayout, activeTab, menuCatalogTreeNodes, data?.menu_json]);

  useEffect(() => {
    if (!menuTabQaCatalogLayout) return;
    if (activeTab !== 'strategy') return;
    const firstId = firstNodeId(strategyCatalogTreeNodes);
    setSelectedStrategyCatalogNodeId((prev) => {
      if (prev && getStrategyJsonNodeByCatalogId(data?.strategy_json, prev) !== undefined) return prev;
      return firstId;
    });
    setExpandedStrategyCatalogNodeIds(new Set(collectAllNodeIds(strategyCatalogTreeNodes)));
  }, [menuTabQaCatalogLayout, activeTab, strategyCatalogTreeNodes, data?.strategy_json]);

  useEffect(() => {
    const strategies = parseStrategyJsonToArray(data?.strategy_json);
    setSelectedStrategyIndex((prev) => {
      if (strategies.length === 0) return 0;
      return prev < strategies.length ? prev : 0;
    });
  }, [data]);

  useEffect(() => {
    if (activeTab !== 'menu') return;
    setMenuTableSearchKeyword('');
  }, [activeTab, selectedMenuCatalogNodeId, versionId]);

  useEffect(() => {
    if (activeTab !== 'strategy') return;
    setStrategyTableSearchKeyword('');
  }, [activeTab, selectedStrategyCatalogNodeId, versionId]);

  const openCreateMenuNodeDrawer = useCallback((parentCatalogNodeId: string | null) => {
    setMenuNodeDrawerMode('create');
    setMenuNodeDrawerTargetCatalogId(parentCatalogNodeId);
    setMenuNodeForm({
      name: '',
      uid: '',
      description: '',
    });
    setIsDeleteMenuNodeConfirmOpen(false);
    setIsMenuNodeDrawerOpen(true);
  }, []);

  const openEditMenuNodeDrawer = useCallback((row: MenuTableRow) => {
    setMenuNodeDrawerMode('edit');
    setMenuNodeDrawerTargetCatalogId(row.catalogNodeId);
    setMenuNodeForm({
      name: row.name === '—' ? '' : row.name,
      uid: row.uid === '—' ? '' : row.uid,
      description: row.description === '—' ? '' : row.description,
    });
    setIsDeleteMenuNodeConfirmOpen(false);
    setIsMenuNodeDrawerOpen(true);
  }, []);

  const closeMenuNodeDrawer = useCallback(() => {
    if (savingMenuNode || deletingMenuNode) return;
    setIsDeleteMenuNodeConfirmOpen(false);
    setIsMenuNodeDrawerOpen(false);
  }, [deletingMenuNode, savingMenuNode]);

  const handleSaveMenuNode = useCallback(async () => {
    if (!data || !versionId) return;
    const name = menuNodeForm.name.trim();
    const uid = menuNodeForm.uid.trim();
    const description = menuNodeForm.description.trim();
    if (!name || !uid) {
      showNotification(t('license.detail.menuNodeDrawer.validationRequired') || 'Name and UID are required.', 'error');
      return;
    }
    const currentRecord = parseMenuJsonToRootRecord(data.menu_json) || {};
    const nextMenuRecord = JSON.parse(JSON.stringify(currentRecord || {})) as Record<string, any>;
    if (menuNodeDrawerMode === 'create') {
      const newNode = {
        name,
        uid,
        description,
        children: [],
      };
      if (menuNodeDrawerTargetCatalogId) {
        const parentNode = getMutableMenuNodeByCatalogId(nextMenuRecord, menuNodeDrawerTargetCatalogId);
        if (!parentNode) {
          showNotification(t('common.saveFailed') || 'Save failed', 'error');
          return;
        }
        const parentChildren = Array.isArray(parentNode.children) ? parentNode.children : [];
        parentNode.children = [...parentChildren, newNode];
      } else {
        let rootKey = uid;
        while (Object.prototype.hasOwnProperty.call(nextMenuRecord, rootKey)) {
          rootKey = `${uid}_${Date.now()}`;
        }
        nextMenuRecord[rootKey] = { ...newNode };
      }
    } else {
      const targetNode = menuNodeDrawerTargetCatalogId
        ? getMutableMenuNodeByCatalogId(nextMenuRecord, menuNodeDrawerTargetCatalogId)
        : null;
      if (!targetNode) {
        showNotification(t('common.saveFailed') || 'Save failed', 'error');
        return;
      }
      targetNode.name = name;
      targetNode.uid = uid;
      targetNode.description = description;
    }
    setSavingMenuNode(true);
    try {
      const updated = await api.updateLicenseResourceVersion(versionId, {
        version: data.version,
        description: data.description,
        menu_json: nextMenuRecord,
        strategy_json: data.strategy_json,
        feature_json: data.feature_json,
        all_feature_json: data.all_feature_json,
        feature_group_json: data.feature_group_json,
      } as any);
      setData(updated);
      onSaved?.(updated);
      setIsMenuNodeDrawerOpen(false);
      showNotification(t('common.saveSuccess') || 'Saved', 'success');
    } catch (error: any) {
      showNotification(error?.message || t('common.saveFailed') || 'Save failed', 'error');
    } finally {
      setSavingMenuNode(false);
    }
  }, [data, menuNodeDrawerMode, menuNodeDrawerTargetCatalogId, menuNodeForm.description, menuNodeForm.name, menuNodeForm.uid, onSaved, showNotification, t, versionId]);

  const handleDeleteMenuNode = useCallback(async () => {
    if (!data || !versionId) return;
    if (menuNodeDrawerMode !== 'edit' || !menuNodeDrawerTargetCatalogId) return;
    const currentRecord = parseMenuJsonToRootRecord(data.menu_json) || {};
    const nextMenuRecord = JSON.parse(JSON.stringify(currentRecord || {})) as Record<string, any>;
    const removed = removeMenuNodeByCatalogId(nextMenuRecord, menuNodeDrawerTargetCatalogId);
    if (!removed) {
      showNotification(t('common.deleteFailed') || 'Delete failed', 'error');
      return;
    }
    setDeletingMenuNode(true);
    try {
      const updated = await api.updateLicenseResourceVersion(versionId, {
        version: data.version,
        description: data.description,
        menu_json: nextMenuRecord,
        strategy_json: data.strategy_json,
        feature_json: data.feature_json,
        all_feature_json: data.all_feature_json,
        feature_group_json: data.feature_group_json,
      } as any);
      setData(updated);
      onSaved?.(updated);
      setIsDeleteMenuNodeConfirmOpen(false);
      setIsMenuNodeDrawerOpen(false);
      showNotification(t('license.detail.menuNodeDrawer.deleteSuccess') || 'Menu node deleted.', 'success');
    } catch (error: any) {
      showNotification(error?.message || t('common.deleteFailed') || 'Delete failed', 'error');
    } finally {
      setDeletingMenuNode(false);
    }
  }, [data, menuNodeDrawerMode, menuNodeDrawerTargetCatalogId, onSaved, showNotification, t, versionId]);

  const openCreateStrategyNodeDrawer = useCallback((parentCatalogNodeId: string | null) => {
    setStrategyNodeDrawerMode('create');
    setStrategyNodeDrawerTargetCatalogId(parentCatalogNodeId);
    setStrategyNodeForm({
      name: '',
      code: '',
      description: '',
    });
    setIsDeleteStrategyNodeConfirmOpen(false);
    setIsStrategyNodeDrawerOpen(true);
  }, []);

  const openEditStrategyNodeDrawer = useCallback((row: StrategyTableRow) => {
    setStrategyNodeDrawerMode('edit');
    setStrategyNodeDrawerTargetCatalogId(row.catalogNodeId);
    setStrategyNodeForm({
      name: row.name === '—' ? '' : row.name,
      code: row.code === '—' ? '' : row.code,
      description: row.description === '—' ? '' : row.description,
    });
    setIsDeleteStrategyNodeConfirmOpen(false);
    setIsStrategyNodeDrawerOpen(true);
  }, []);

  const closeStrategyNodeDrawer = useCallback(() => {
    if (savingStrategyNode || deletingStrategyNode) return;
    setIsDeleteStrategyNodeConfirmOpen(false);
    setIsStrategyNodeDrawerOpen(false);
  }, [deletingStrategyNode, savingStrategyNode]);

  const handleSaveStrategyNode = useCallback(async () => {
    if (!data || !versionId) return;
    const name = strategyNodeForm.name.trim();
    const code = strategyNodeForm.code.trim();
    const description = strategyNodeForm.description.trim();
    if (!name || !code) {
      showNotification(t('license.detail.strategyNodeDrawer.validationRequired') || 'Name and code are required.', 'error');
      return;
    }
    const nextStrategies = JSON.parse(JSON.stringify(parseStrategyJsonToArray(data.strategy_json) || [])) as any[];
    if (strategyNodeDrawerMode === 'create') {
      const newNode = {
        name,
        code,
        description,
        children: [],
      };
      if (strategyNodeDrawerTargetCatalogId) {
        const parentNode = getMutableStrategyNodeByCatalogId(nextStrategies, strategyNodeDrawerTargetCatalogId);
        if (!parentNode) {
          showNotification(t('common.saveFailed') || 'Save failed', 'error');
          return;
        }
        const parentChildren = Array.isArray(parentNode.children) ? parentNode.children : [];
        parentNode.children = [...parentChildren, newNode];
      } else {
        nextStrategies.push(newNode);
      }
    } else {
      const targetNode = strategyNodeDrawerTargetCatalogId
        ? getMutableStrategyNodeByCatalogId(nextStrategies, strategyNodeDrawerTargetCatalogId)
        : null;
      if (!targetNode) {
        showNotification(t('common.saveFailed') || 'Save failed', 'error');
        return;
      }
      targetNode.name = name;
      targetNode.code = code;
      targetNode.description = description;
    }
    setSavingStrategyNode(true);
    try {
      const updated = await api.updateLicenseResourceVersion(versionId, {
        version: data.version,
        description: data.description,
        menu_json: data.menu_json,
        strategy_json: nextStrategies,
        feature_json: data.feature_json,
        all_feature_json: data.all_feature_json,
        feature_group_json: data.feature_group_json,
      } as any);
      setData(updated);
      onSaved?.(updated);
      setIsStrategyNodeDrawerOpen(false);
      showNotification(t('common.saveSuccess') || 'Saved', 'success');
    } catch (error: any) {
      showNotification(error?.message || t('common.saveFailed') || 'Save failed', 'error');
    } finally {
      setSavingStrategyNode(false);
    }
  }, [data, onSaved, savingStrategyNode, showNotification, strategyNodeDrawerMode, strategyNodeDrawerTargetCatalogId, strategyNodeForm.code, strategyNodeForm.description, strategyNodeForm.name, t, versionId]);

  const handleDeleteStrategyNode = useCallback(async () => {
    if (!data || !versionId) return;
    if (strategyNodeDrawerMode !== 'edit' || !strategyNodeDrawerTargetCatalogId) return;
    const nextStrategies = JSON.parse(JSON.stringify(parseStrategyJsonToArray(data.strategy_json) || [])) as any[];
    const removed = removeStrategyNodeByCatalogId(nextStrategies, strategyNodeDrawerTargetCatalogId);
    if (!removed) {
      showNotification(t('common.deleteFailed') || 'Delete failed', 'error');
      return;
    }
    setDeletingStrategyNode(true);
    try {
      const updated = await api.updateLicenseResourceVersion(versionId, {
        version: data.version,
        description: data.description,
        menu_json: data.menu_json,
        strategy_json: nextStrategies,
        feature_json: data.feature_json,
        all_feature_json: data.all_feature_json,
        feature_group_json: data.feature_group_json,
      } as any);
      setData(updated);
      onSaved?.(updated);
      setIsDeleteStrategyNodeConfirmOpen(false);
      setIsStrategyNodeDrawerOpen(false);
      showNotification(t('license.detail.strategyNodeDrawer.deleteSuccess') || 'Strategy node deleted.', 'success');
    } catch (error: any) {
      showNotification(error?.message || t('common.deleteFailed') || 'Delete failed', 'error');
    } finally {
      setDeletingStrategyNode(false);
    }
  }, [data, onSaved, showNotification, strategyNodeDrawerMode, strategyNodeDrawerTargetCatalogId, t, versionId]);

  useEffect(() => {
    const fetchDetail = async () => {
      try {
        const response = await fetch(`/api/license/resource/${versionId}`, {
          headers: getAuthHeaders()
        });
        if (response.ok) {
          const result = await response.json();
          setData(result);
        }
      } catch (error) {
        console.error('Failed to fetch version details:', error);
      } finally {
        setLoading(false);
      }
    };

    if (versionId) {
      fetchDetail();
    }
  }, [versionId]);

  useEffect(() => {
    const raw = (data ?? null) as unknown as Record<string, unknown> | null;
    const plId = raw?.product_line_id ?? raw?.productLineId;
    const iterId = raw?.iteration_id ?? raw?.iterationId;
    if (!plId || !iterId) {
      setActiveBaselineVersion(null);
      setContentDriftFromActiveBaseline(false);
      return;
    }
    const snapshot = data;
    let cancelled = false;
    (async () => {
      try {
        const rows = await api.getProductLineResourceVersions(String(plId), {});
        if (cancelled) return;
        const active = rows.find((r) => r.is_active);
        setActiveBaselineVersion(active?.version ?? null);

        if (!active?.id) {
          setContentDriftFromActiveBaseline(false);
          return;
        }
        const baseline = await api.getLicenseResourceVersion(active.id);
        if (cancelled || !snapshot) return;
        const contentFields = ['menu_json', 'strategy_json', 'feature_json', 'all_feature_json', 'feature_group_json'] as const;
        const jsonEqual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
        const snap = snapshot as unknown as Record<string, unknown>;
        const base = baseline as unknown as Record<string, unknown>;
        const drift = contentFields.some((f) => !jsonEqual(snap[f], base[f]));
        setContentDriftFromActiveBaseline(drift);
      } catch {
        if (!cancelled) {
          setActiveBaselineVersion(null);
          setContentDriftFromActiveBaseline(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data]);

  const handleExport = useCallback(() => {
    if (!data) return;
    const payload = {
      version: data.version,
      description: data.description ?? '',
      menu_json: data.menu_json ?? {},
      strategy_json: data.strategy_json ?? [],
      feature_json: data.feature_json ?? {},
      all_feature_json: data.all_feature_json ?? [],
      feature_group_json: data.feature_group_json ?? [],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resource-version-${(data.version || 'export').replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [data]);

  const handleImportClick = useCallback(() => {
    if (!data) return;
    importFileInputRef.current?.click();
  }, [data]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !data || !versionId) return;
    if (!window.confirm(t('license.detail.importOverwriteConfirm') || '导入将覆盖当前版本内容，是否继续？')) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, any>;
      const payload = {
        version: data.version,
        description: parsed.description ?? data.description ?? '',
        menu_json: parsed.menu_json ?? data.menu_json ?? {},
        strategy_json: parsed.strategy_json ?? data.strategy_json ?? [],
        feature_json: parsed.feature_json ?? data.feature_json ?? {},
        all_feature_json: parsed.all_feature_json ?? data.all_feature_json ?? [],
        feature_group_json: parsed.feature_group_json ?? data.feature_group_json ?? [],
      };
      await api.updateLicenseResourceVersion(versionId, payload);
      const updated = await api.getLicenseResourceVersion(versionId);
      setData(updated);
      showNotification(t('license.detail.importSuccess') || '导入成功，已覆盖当前版本', 'success');
    } catch (err: any) {
      const message = err?.message || (typeof err === 'string' ? err : t('license.detail.importFailed') || '导入失败');
      showNotification(message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleCopy = () => {
    if (!data) return;
    
    let content = '';
    switch (activeTab) {
      case 'menu': {
        const rec = parseMenuJsonToRootRecord(data.menu_json);
        content = JSON.stringify(rec && Object.keys(rec).length > 0 ? rec : data.menu_json, null, 2);
        break;
      }
      case 'strategy': {
        const arr = parseStrategyJsonToArray(data.strategy_json);
        content = JSON.stringify(arr.length > 0 ? arr : data.strategy_json, null, 2);
        break;
      }
      case 'feature': {
        const rows = normalizeFeatureJsonForStructuredView(data.feature_json);
        content = JSON.stringify(rows.length > 0 ? rows : data.feature_json, null, 2);
        break;
      }
    }

    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const hydrateEditStateFromRecord = useCallback((rec: ProductStructureDetailRecord) => {
    const menuRecord = parseMenuJsonToRootRecord(rec.menu_json) ?? {};
    setEditMenuJson(normalizeMenuWithDescription(JSON.parse(JSON.stringify(menuRecord))));
    const stratArr = parseStrategyJsonToArray(rec.strategy_json);
    setEditStrategyJson(normalizeStrategyWithDescription(JSON.parse(JSON.stringify(stratArr))));
    setEditFeatureJson(normalizeFeatureRows(rec.feature_json));
  }, []);

  const hydrateEditStateFromData = useCallback(() => {
    if (!data) return;
    hydrateEditStateFromRecord(data);
  }, [data, hydrateEditStateFromRecord]);

  /** Parent-driven edit (e.g. iteration detail global edit): no inner button */
  useEffect(() => {
    if (externalEditMode === undefined) return;
    if (!externalEditMode) {
      setIsEditMode(false);
      setSaveVersionModalOpen(false);
      setSaveVersionInput('');
      setSaveError(null);
    }
  }, [externalEditMode]);

  useEffect(() => {
    if (externalEditMode !== true) return;
    if (!data) return;
    hydrateEditStateFromRecord(data);
    setIsEditMode(true);
  }, [externalEditMode, data, versionId, hydrateEditStateFromRecord]);

  const handleCancelEdit = () => {
    setSaveVersionModalOpen(false);
    setSaveVersionInput('');
    setSaveError(null);
    if (externalEditMode === true) {
      hydrateEditStateFromData();
      return;
    }
    setIsEditMode(false);
  };

  const handleOpenSaveModal = () => {
    setSaveVersionInput(data?.version || '');
    setSaveError(null);
    setShowOverwriteConfirm(false);
    setSaveVersionModalOpen(true);
  };

  const handleDirectSave = () => {
    handleConfirmSave(false, data?.version || '');
  };

  const openRenameVersionModal = () => {
    if (!data) return;
    setRenameVersionInput(String(data.version || ''));
    setRenameVersionError(null);
    setRenameVersionModalOpen(true);
  };

  const handleConfirmRenameVersion = useCallback(async () => {
    if (!data || !versionId) return;
    const nextVersion = renameVersionInput.trim();
    if (!nextVersion) {
      setRenameVersionError(t('license.detail.saveVersionRequired') || 'Please enter version number');
      return;
    }
    setRenameVersionSaving(true);
    setRenameVersionError(null);
    try {
      const updated = await api.updateLicenseResourceVersion(versionId, {
        version: nextVersion,
        description: data.description,
        menu_json: data.menu_json,
        strategy_json: data.strategy_json,
        feature_json: data.feature_json,
        all_feature_json: data.all_feature_json,
        feature_group_json: data.feature_group_json,
        renameOnly: true,
      } as any);
      setData(updated);
      onSaved?.(updated);
      setRenameVersionModalOpen(false);
      showNotification(t('common.saveSuccess') || 'Saved', 'success');
    } catch (error: any) {
      const body = error?.data || error?.response?.data;
      setRenameVersionError(error?.message || body?.error || t('common.saveFailed') || 'Save failed');
    } finally {
      setRenameVersionSaving(false);
    }
  }, [data, onSaved, renameVersionInput, showNotification, t, versionId]);

  type PersistRvResult = {
    ok: boolean;
    conflict?: boolean;
    message?: string;
  };

  const persistResourceVersion = useCallback(
    async (forceOverwrite: boolean, versionInput: string): Promise<PersistRvResult> => {
      const version = versionInput.trim();
      if (!versionId || !data) {
        return { ok: false, message: t('common.saveFailed') || 'Save failed' };
      }
      if (!version) {
        return { ok: false, message: t('license.detail.saveVersionRequired') || 'Please enter version number' };
      }
      try {
        const payload: any = {
          version,
          description: data.description,
          menu_json: editMenuJson,
          strategy_json: editStrategyJson,
          feature_json: buildFeatureJsonForPersist(editFeatureJson, data.feature_json),
          all_feature_json: editFeatureJson,
          feature_group_json: data.feature_group_json,
        };
        if (forceOverwrite === true) {
          payload.forceOverwrite = true;
        }
        const updated = await api.updateLicenseResourceVersion(versionId, payload);
        const otherRecordUpdated = updated.id !== versionId;
        let recordForEditHydrate: ProductStructureDetailRecord = updated;
        if (otherRecordUpdated) {
          if (forceOverwrite === true) {
            const current = await api.getLicenseResourceVersion(versionId);
            setData(current);
            recordForEditHydrate = current;
          } else {
            setData(updated);
            onSaved?.(updated);
          }
        } else {
          setData(updated);
          onSaved?.(updated);
        }
        if (externalEditMode !== true) {
          setIsEditMode(false);
        } else {
          hydrateEditStateFromRecord(recordForEditHydrate);
        }
        return { ok: true };
      } catch (err: any) {
        const body = err?.data || err?.response?.data;
        if (err?.status === 409 || body?.code === 'VERSION_EXISTS') {
          return { ok: false, conflict: true };
        }
        return {
          ok: false,
          message: err?.message || body?.error || t('common.saveFailed') || 'Save failed',
        };
      }
    },
    [data, versionId, editMenuJson, editStrategyJson, editFeatureJson, externalEditMode, hydrateEditStateFromRecord, onSaved, t]
  );

  const handleConfirmSave = async (forceOverwrite = false, versionOverride?: string) => {
    const version = (versionOverride ?? saveVersionInput).trim();
    if (!version) {
      setSaveError(t('license.detail.saveVersionRequired') || 'Please enter version number');
      return;
    }
    if (!versionId) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const result = await persistResourceVersion(forceOverwrite, version);
      if (result.ok) {
        setSaveVersionModalOpen(false);
        setSaveVersionInput('');
        setShowOverwriteConfirm(false);
        return;
      }
      if (result.conflict) {
        setShowOverwriteConfirm(true);
        setSaveError(null);
      } else {
        setSaveError(result.message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const hasUnsavedResourceEdits = useCallback(() => {
    if (externalEditMode !== true || !isEditMode || !data) return false;
    const menuRecord = parseMenuJsonToRootRecord(data.menu_json) ?? {};
    const normMenu = normalizeMenuWithDescription(JSON.parse(JSON.stringify(menuRecord)));
    const stratArr = parseStrategyJsonToArray(data.strategy_json);
    const normStrat = normalizeStrategyWithDescription(JSON.parse(JSON.stringify(stratArr)));
    const normFeature = normalizeFeatureRows(data.feature_json);
    return (
      JSON.stringify(editMenuJson) !== JSON.stringify(normMenu) ||
      JSON.stringify(editStrategyJson) !== JSON.stringify(normStrat) ||
      JSON.stringify(editFeatureJson) !== JSON.stringify(normFeature)
    );
  }, [externalEditMode, isEditMode, data, editMenuJson, editStrategyJson, editFeatureJson]);

  const saveFromParent = useCallback(async () => {
    if (externalEditMode !== true || !isEditMode || !data || !versionId) {
      return { ok: true as const };
    }
    if (!hasUnsavedResourceEdits()) {
      return { ok: true as const };
    }
    const version = (data.version || '').trim();
    if (!version) {
      return { ok: false as const, error: t('license.detail.saveVersionRequired') || 'Please enter version number' };
    }
    setIsSaving(true);
    try {
      let result = await persistResourceVersion(false, version);
      if (result.ok) {
        return { ok: true as const };
      }
      if (result.conflict) {
        const msg =
          (t('license.detail.overwriteWarning') || '该版本号已存在，保存将覆盖已有版本。是否继续？') +
          `\n${version}`;
        if (!window.confirm(msg)) {
          return { ok: false as const, aborted: true as const };
        }
        result = await persistResourceVersion(true, version);
        if (result.ok) {
          return { ok: true as const };
        }
        if (result.conflict) {
          return { ok: false as const, error: t('common.saveFailed') || 'Save failed' };
        }
        return { ok: false as const, error: result.message };
      }
      return { ok: false as const, error: result.message };
    } finally {
      setIsSaving(false);
    }
  }, [externalEditMode, isEditMode, data, versionId, hasUnsavedResourceEdits, persistResourceVersion, t]);

  useImperativeHandle(
    ref,
    () => ({
      saveFromParent,
      hasUnsavedResourceEdits,
    }),
    [saveFromParent, hasUnsavedResourceEdits]
  );

  useEffect(() => {
    if (!onExternalResourceDraftChange) return;
    if (externalEditMode !== true) {
      onExternalResourceDraftChange(false);
      return;
    }
    onExternalResourceDraftChange(hasUnsavedResourceEdits());
  }, [
    onExternalResourceDraftChange,
    externalEditMode,
    hasUnsavedResourceEdits,
    editMenuJson,
    editStrategyJson,
    editFeatureJson,
    data,
    isEditMode,
  ]);

  useEffect(() => {
    return () => {
      onExternalResourceDraftChange?.(false);
    };
  }, [onExternalResourceDraftChange]);

  const useExternalToolbarActions = Boolean(embedInPanel && registerToolbar);
  const resourceVersionToolbar = useMemo(() => {
    if (!useExternalToolbarActions) return null;
    if (isEditMode || externalEditMode === true) return null;
    return (
      <>
        <button
          type="button"
          onClick={handleExport}
          className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} shrink-0`}
          title={t('license.detail.exportVersion') || 'Export version as JSON'}
        >
          <Download size={16} />
          {t('license.detail.export') || 'Export'}
        </button>
        <button
          type="button"
          onClick={handleImportClick}
          disabled={importing}
          className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} shrink-0 disabled:opacity-60`}
          title={t('license.detail.importOverwriteTitle') || 'Import JSON to overwrite current version'}
        >
          {importing ? <RefreshCw size={16} className="animate-spin" /> : <Upload size={16} />}
          {t('license.detail.import') || 'Import'}
        </button>
      </>
    );
  }, [
    externalEditMode,
    handleExport,
    handleImportClick,
    importing,
    isEditMode,
    t,
    useExternalToolbarActions,
  ]);

  useEffect(() => {
    if (!registerToolbar) return;
    if (!useExternalToolbarActions) {
      registerToolbar(null);
      return;
    }
    registerToolbar(resourceVersionToolbar);
    return () => registerToolbar(null);
  }, [registerToolbar, resourceVersionToolbar, useExternalToolbarActions]);

  const tabs = qaModulesEmbed
    ? [
        { id: 'menu', label: t('license.detail.tabs.menu') },
        { id: 'strategy', label: t('license.detail.tabs.strategy') },
      ]
    : [
        { id: 'menu', label: t('license.detail.tabs.menu') },
        { id: 'strategy', label: t('license.detail.tabs.strategy') },
        { id: 'feature', label: t('license.detail.tabs.feature') },
        { id: 'matrix_full', label: t('license.detail.tabs.matrix') },
      ];

  useEffect(() => {
    if (!qaModulesEmbed || !embedInPanel) return;
    if (embedTab === 'feature' || embedTab === 'matrix_full') setEmbedTab('menu');
  }, [qaModulesEmbed, embedInPanel, embedTab]);

  const getActiveContent = () => {
    if (!data) return '';
    switch (activeTab) {
      case 'menu': return data.menu_json;
      case 'strategy': return data.strategy_json;
      case 'feature': return data.feature_json;
      default: return null;
    }
  };

  const menuOrder = Object.keys(editMenuJson);
  const activeMenuData = selectedMenuKey ? editMenuJson[selectedMenuKey] : null;
  const activeMenuChildren = activeMenuData?.children || [];

  const addL1Menu = () => {
    const key = `menu_${Date.now()}`;
    setEditMenuJson(prev => ({ ...prev, [key]: { name: t('license.detail.newMenu') || 'New Menu', uid: key, children: [] } }));
    setSelectedMenuKey(key);
  };
  const updateL1 = (key: string, field: 'name' | 'uid', value: string) => {
    setEditMenuJson(prev => {
      const next = { ...prev };
      if (!next[key]) return prev;
      if (field === 'uid' && value !== key) {
        const item = { ...next[key], uid: value };
        delete next[key];
        next[value] = item;
        return next;
      }
      next[key] = { ...next[key], [field]: value };
      return next;
    });
    if (field === 'uid') setSelectedMenuKey(value);
  };
  const deleteL1 = (key: string) => {
    setEditMenuJson(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (selectedMenuKey === key) setSelectedMenuKey(menuOrder[0] === key ? menuOrder[1] || '' : menuOrder[0] || '');
  };
  const moveL1 = (index: number, dir: 'up' | 'down') => {
    const newOrder = [...menuOrder];
    const swap = dir === 'up' ? index - 1 : index + 1;
    if (swap < 0 || swap >= newOrder.length) return;
    [newOrder[index], newOrder[swap]] = [newOrder[swap], newOrder[index]];
    setEditMenuJson(prev => {
      const next: typeof prev = {};
      newOrder.forEach(k => { if (prev[k]) next[k] = prev[k]; });
      return next;
    });
  };
  const addL2 = () => {
    if (!selectedMenuKey) return;
    const newItem = { name: t('license.detail.newItem') || 'New Item', uid: `item_${Date.now()}`, description: t('license.detail.menuDescriptionDefault') || DEFAULT_MENU_DESCRIPTION, children: [] };
    setEditMenuJson(prev => ({
      ...prev,
      [selectedMenuKey]: {
        ...prev[selectedMenuKey],
        children: [...(prev[selectedMenuKey]?.children || []), newItem],
      },
    }));
  };
  const updateL2 = (idx: number, field: 'name' | 'uid' | 'description', value: string) => {
    if (!selectedMenuKey) return;
    setEditMenuJson(prev => {
      const children = [...(prev[selectedMenuKey]?.children || [])];
      children[idx] = { ...children[idx], [field]: value };
      return { ...prev, [selectedMenuKey]: { ...prev[selectedMenuKey], children } };
    });
  };
  const deleteL2 = (idx: number) => {
    if (!selectedMenuKey) return;
    setEditMenuJson(prev => {
      const children = (prev[selectedMenuKey]?.children || []).filter((_, i) => i !== idx);
      return { ...prev, [selectedMenuKey]: { ...prev[selectedMenuKey], children } };
    });
  };
  const addL3 = (parentIdx: number) => {
    if (!selectedMenuKey) return;
    const newItem = { name: t('license.detail.newItem') || 'New Item', uid: `item_${Date.now()}`, description: t('license.detail.menuDescriptionDefault') || DEFAULT_MENU_DESCRIPTION };
    setEditMenuJson(prev => {
      const children = [...(prev[selectedMenuKey]?.children || [])];
      const parent = children[parentIdx];
      const parentChildren = [...(parent?.children || []), newItem];
      children[parentIdx] = { ...parent, children: parentChildren };
      return { ...prev, [selectedMenuKey]: { ...prev[selectedMenuKey], children } };
    });
  };
  const updateL3 = (parentIdx: number, idx: number, field: 'name' | 'uid' | 'description', value: string) => {
    if (!selectedMenuKey) return;
    setEditMenuJson(prev => {
      const children = [...(prev[selectedMenuKey]?.children || [])];
      const parent = { ...children[parentIdx] };
      const sub = [...(parent.children || [])];
      sub[idx] = { ...sub[idx], [field]: value };
      parent.children = sub;
      children[parentIdx] = parent;
      return { ...prev, [selectedMenuKey]: { ...prev[selectedMenuKey], children } };
    });
  };
  const deleteL3 = (parentIdx: number, idx: number) => {
    if (!selectedMenuKey) return;
    setEditMenuJson(prev => {
      const children = [...(prev[selectedMenuKey]?.children || [])];
      const parent = { ...children[parentIdx] };
      parent.children = (parent.children || []).filter((_, i) => i !== idx);
      children[parentIdx] = parent;
      return { ...prev, [selectedMenuKey]: { ...prev[selectedMenuKey], children } };
    });
  };
  const moveL2 = (idx: number, dir: 'up' | 'down') => {
    if (!selectedMenuKey) return;
    setEditMenuJson(prev => {
      const children = [...(prev[selectedMenuKey]?.children || [])];
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= children.length) return prev;
      [children[idx], children[swap]] = [children[swap], children[idx]];
      return { ...prev, [selectedMenuKey]: { ...prev[selectedMenuKey], children } };
    });
  };
  const moveL3 = (parentIdx: number, idx: number, dir: 'up' | 'down') => {
    if (!selectedMenuKey) return;
    setEditMenuJson(prev => {
      const children = [...(prev[selectedMenuKey]?.children || [])];
      const parent = { ...children[parentIdx] };
      const sub = [...(parent.children || [])];
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= sub.length) return prev;
      [sub[idx], sub[swap]] = [sub[swap], sub[idx]];
      parent.children = sub;
      children[parentIdx] = parent;
      return { ...prev, [selectedMenuKey]: { ...prev[selectedMenuKey], children } };
    });
  };

  const addStrategyGroup = () => {
    setEditStrategyJson(prev => [...prev, { name: t('license.detail.newStrategyGroup') || 'New Group', code: `group_${Date.now()}`, children: [] }]);
    setSelectedStrategyIndex(editStrategyJson.length);
  };
  const updateStrategyGroup = (idx: number, field: 'name' | 'code', value: string) => {
    setEditStrategyJson(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
  };
  const deleteStrategyGroup = (idx: number) => {
    setEditStrategyJson(prev => prev.filter((_, i) => i !== idx));
    setSelectedStrategyIndex(i => (i >= idx && i > 0 ? i - 1 : i));
  };
  const moveStrategyGroup = (idx: number, dir: 'up' | 'down') => {
    const next = [...editStrategyJson];
    const swap = dir === 'up' ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    setEditStrategyJson(next);
    setSelectedStrategyIndex(swap);
  };
  const addStrategyItem = () => {
    const active = editStrategyJson[selectedStrategyIndex];
    if (!active) return;
    const newItem = { name: t('license.detail.newItem') || 'New Item', code: `item_${Date.now()}`, description: t('license.detail.strategyDescriptionDefault') || DEFAULT_STRATEGY_DESCRIPTION };
    setEditStrategyJson(prev => {
      const next = [...prev];
      next[selectedStrategyIndex] = { ...next[selectedStrategyIndex], children: [...(next[selectedStrategyIndex].children || []), newItem] };
      return next;
    });
  };
  const updateStrategyItem = (itemIdx: number, field: 'name' | 'code' | 'description', value: string) => {
    setEditStrategyJson(prev => {
      const next = [...prev];
      const group = next[selectedStrategyIndex];
      const children = [...(group?.children || [])];
      children[itemIdx] = { ...children[itemIdx], [field]: value };
      next[selectedStrategyIndex] = { ...group, children };
      return next;
    });
  };
  const deleteStrategyItem = (itemIdx: number) => {
    setEditStrategyJson(prev => {
      const next = [...prev];
      const group = next[selectedStrategyIndex];
      group.children = (group?.children || []).filter((_, i) => i !== itemIdx);
      return next;
    });
  };
  const moveStrategyItem = (itemIdx: number, dir: 'up' | 'down') => {
    const active = editStrategyJson[selectedStrategyIndex];
    if (!active) return;
    const children = [...(active.children || [])];
    const swap = dir === 'up' ? itemIdx - 1 : itemIdx + 1;
    if (swap < 0 || swap >= children.length) return;
    setEditStrategyJson(prev => {
      const next = [...prev];
      const group = { ...next[selectedStrategyIndex] };
      const list = [...(group.children || [])];
      [list[itemIdx], list[swap]] = [list[swap], list[itemIdx]];
      group.children = list;
      next[selectedStrategyIndex] = group;
      return next;
    });
  };

  const addFeatureItem = () => {
    const now = Date.now();
    setEditFeatureJson((prev) => [
      ...prev,
      {
        name: t('license.detail.newItem') || 'New Item',
        configCode: `feature_${now}`,
        des: '',
        menuUids: [],
        mutexEl: [],
      },
    ]);
  };
  const deleteFeatureItem = (itemIdx: number) => {
    setEditFeatureJson((prev) => prev.filter((_, i) => i !== itemIdx));
  };
  const openAddFeatureDrawer = () => {
    setAddFeatureForm({
      name: '',
      configCode: '',
      menuUids: [],
      mutexElText: '',
      des: '',
    });
    setIsAddFeatureDrawerOpen(true);
  };
  const handleSaveAddFeatureDrawer = () => {
    const name = addFeatureForm.name.trim();
    const generatedCode = toCodeSlug(name);
    const configCode = (addFeatureForm.configCode.trim() || generatedCode).trim();
    if (!name || !configCode) {
      showNotification(t('license.detail.menuNodeDrawer.validationRequired') || 'Name and UID are required.', 'error');
      return;
    }
    const nextFeature = {
      name,
      configCode,
      des: addFeatureForm.des.trim(),
      menuUids: addFeatureForm.menuUids,
      mutexEl: splitCsv(addFeatureForm.mutexElText),
    };
    setEditFeatureJson((prev) => [...prev, nextFeature]);
    setIsAddFeatureDrawerOpen(false);
  };

  const renderStructuredView = () => {
    const raw = getActiveContent();

    if (activeTab === 'menu' || activeTab === 'strategy') {
      return (
        <ProductStructureStructuredView
          t={t}
          activeTab={activeTab}
          raw={raw}
          dataVersion={data?.version}
          menuTabQaCatalogLayout={menuTabQaCatalogLayout}
          selectedMenuCatalogNodeId={selectedMenuCatalogNodeId}
          menuCatalogTreeNodes={menuCatalogTreeNodes}
          menuTableSearchKeyword={menuTableSearchKeyword}
          setMenuTableSearchKeyword={setMenuTableSearchKeyword}
          isMenuCatalogCollapsed={isMenuCatalogCollapsed}
          setIsMenuCatalogCollapsed={setIsMenuCatalogCollapsed}
          expandedMenuCatalogNodeIds={expandedMenuCatalogNodeIds}
          setExpandedMenuCatalogNodeIds={setExpandedMenuCatalogNodeIds}
          setSelectedMenuCatalogNodeId={setSelectedMenuCatalogNodeId}
          onOpenCreateMenuNodeDrawer={openCreateMenuNodeDrawer}
          onOpenEditMenuNodeDrawer={openEditMenuNodeDrawer}
          selectedMenuKey={selectedMenuKey}
          setSelectedMenuKey={setSelectedMenuKey}
          selectedStrategyCatalogNodeId={selectedStrategyCatalogNodeId}
          strategyCatalogTreeNodes={strategyCatalogTreeNodes}
          strategyTableSearchKeyword={strategyTableSearchKeyword}
          setStrategyTableSearchKeyword={setStrategyTableSearchKeyword}
          isStrategyCatalogCollapsed={isStrategyCatalogCollapsed}
          setIsStrategyCatalogCollapsed={setIsStrategyCatalogCollapsed}
          expandedStrategyCatalogNodeIds={expandedStrategyCatalogNodeIds}
          setExpandedStrategyCatalogNodeIds={setExpandedStrategyCatalogNodeIds}
          setSelectedStrategyCatalogNodeId={setSelectedStrategyCatalogNodeId}
          onOpenCreateStrategyNodeDrawer={openCreateStrategyNodeDrawer}
          onOpenEditStrategyNodeDrawer={openEditStrategyNodeDrawer}
          selectedStrategyIndex={selectedStrategyIndex}
          setSelectedStrategyIndex={setSelectedStrategyIndex}
        />
      );
    }

    return <ProductStructureFeatureFallbackView activeTab={activeTab} raw={raw} t={t} />;
  };

  if (loading) {
    if (isStandalone) {
      return (
        <div className="flex items-center justify-center h-full bg-gray-50">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      );
    }
    if (embedInPanel) {
      return (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col min-h-[400px]">
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          </div>
        </div>
      );
    }
    const loadingOverlay = (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4" style={{ zIndex: 99999 }}>
        <div className="bg-white rounded-xl shadow-xl p-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
    return createPortal(loadingOverlay, document.body);
  }

  if (!data) {
    if (isStandalone) return null;
    if (embedInPanel) {
      return (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col min-h-[400px]">
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <p className="text-gray-600">{t('common.loadFailed') || 'Failed to load resource version'}</p>
          </div>
        </div>
      );
    }
    const errorOverlay = (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4" style={{ zIndex: 99999 }}>
        <div className="bg-white rounded-xl shadow-xl p-8 max-w-md w-full text-center">
          <p className="text-gray-700 mb-4">{t('common.loadFailed') || 'Failed to load resource version'}</p>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            {t('common.close') || 'Close'}
          </button>
        </div>
      </div>
    );
    return createPortal(errorOverlay, document.body);
  }

  const showBackButton = qaModulesEmbed
    ? false
    : (showBackButtonProp ?? ((isStandalone || embedInPanel) && !!onClose));

  const content = (
    <div className={`bg-white flex flex-col ${isStandalone ? 'h-full' : embedInPanel ? 'h-full min-h-0 rounded-xl border border-gray-200' : 'rounded-xl shadow-lg w-full max-w-6xl max-h-[90vh]'}`}>
      {!qaModulesEmbed ? (
      <div className="p-6 border-b border-gray-200 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          {showBackButton && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors flex items-center gap-2 text-gray-700"
              title={t('license.detail.back')}
            >
              <ChevronRight className="rotate-180" size={24} />
              {t('common.back') || t('license.detail.back') || '返回'}
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              {data.synced_to_baseline === false && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200">未回流</span>
              )}
              {t('license.detail.title')}: {data.version}
              {((data as unknown as Record<string, unknown>)?.iteration_id ??
                (data as unknown as Record<string, unknown>)?.iterationId) &&
              data.version &&
              !isEditMode &&
              externalEditMode !== true &&
              ((activeBaselineVersion && activeBaselineVersion !== data.version) ||
                contentDriftFromActiveBaseline) ? (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200"
                  title={t('license.detail.baselineDriftHint')}
                >
                  {t('license.detail.baselineDriftBadge')}
                </span>
              ) : null}
            </h2>
            <p className="text-sm text-gray-600 mt-1">
              <span className="text-gray-500 font-medium">{t('license.detail.versionDescriptionLabel') || '描述'}:</span>{' '}
              {data.description?.trim() ? data.description : (t('license.detail.noDescription') || '暂无描述')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {isEditMode && externalEditMode !== true ? (
            <>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="flex items-center gap-2 px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors text-sm font-medium"
              >
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={skipVersionModal ? handleDirectSave : handleOpenSaveModal}
                className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium"
              >
                <Save size={16} />
                {t('common.save') || 'Save'}
              </button>
            </>
          ) : null}
          {(!isEditMode || externalEditMode === true) && (
            <>
              <input
                ref={importFileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportFile}
              />
              <button
                type="button"
                onClick={openRenameVersionModal}
                className="flex items-center gap-2 px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors text-sm font-medium"
                title={t('common.edit') || 'Edit'}
              >
                <Pencil size={16} />
                {t('common.edit') || 'Edit'} {t('license.detail.title') || 'Version Detail'}
              </button>
              {!useExternalToolbarActions ? (
                <>
                  <button
                    type="button"
                    onClick={handleExport}
                    className="flex items-center gap-2 px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors text-sm font-medium"
                    title={t('license.detail.exportVersion') || 'Export version as JSON'}
                  >
                    <Download size={16} />
                    {t('license.detail.export') || 'Export'}
                  </button>
                  <button
                    type="button"
                    onClick={handleImportClick}
                    disabled={importing}
                    className="flex items-center gap-2 px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
                    title={t('license.detail.importOverwriteTitle') || 'Import JSON to overwrite current version'}
                  >
                    {importing ? <RefreshCw size={16} className="animate-spin" /> : <Upload size={16} />}
                    {t('license.detail.import') || 'Import'}
                  </button>
                </>
              ) : null}
              <div className="flex bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => setViewMode('structured')}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    viewMode === 'structured'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <TableIcon size={16} />
                  {t('license.detail.structuredView')}
                </button>
                <button
                  onClick={() => setViewMode('json')}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    viewMode === 'json'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Code size={16} />
                  {t('license.detail.jsonSource')}
                </button>
              </div>
              {viewMode === 'json' && (
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-2 px-3 py-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                  title={t('license.detail.copyCurrentView')}
                >
                  {copied ? <Check size={18} className="text-green-500" /> : <Copy size={18} />}
                </button>
              )}
              {!isStandalone && !embedInPanel && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X size={24} />
                </button>
              )}
            </>
          )}
        </div>
      </div>
      ) : null}

      <div className="border-b border-gray-200 px-6 shrink-0">
        <div className="flex space-x-6 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-4 px-2 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={
          activeTab === 'matrix_full'
            ? 'flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50'
            : 'flex-1 min-h-0 overflow-auto p-6 bg-gray-50'
        }
      >
        {isEditMode && !menuTabQaCatalogLayout && activeTab === 'menu' ? (
          <ProductStructureMenuEditPanel
            t={t}
            menuOrder={menuOrder}
            editMenuJson={editMenuJson}
            selectedMenuKey={selectedMenuKey}
            activeMenuData={activeMenuData}
            activeMenuChildren={activeMenuChildren}
            defaultMenuDescription={DEFAULT_MENU_DESCRIPTION}
            onSelectMenuKey={setSelectedMenuKey}
            onMoveL1={moveL1}
            onDeleteL1={deleteL1}
            onUpdateL1={updateL1}
            onAddL1Menu={addL1Menu}
            onAddL2={addL2}
            onMoveL2={moveL2}
            onUpdateL2={updateL2}
            onDeleteL2={deleteL2}
            onAddL3={addL3}
            onMoveL3={moveL3}
            onUpdateL3={updateL3}
            onDeleteL3={deleteL3}
          />
        ) : null}
        {isEditMode && !menuTabQaCatalogLayout && activeTab === 'strategy' ? (
          <ProductStructureStrategyEditPanel
            t={t}
            selectedStrategyIndex={selectedStrategyIndex}
            editStrategyJson={editStrategyJson}
            defaultStrategyDescription={DEFAULT_STRATEGY_DESCRIPTION}
            onSelectStrategyIndex={setSelectedStrategyIndex}
            onMoveStrategyGroup={moveStrategyGroup}
            onDeleteStrategyGroup={deleteStrategyGroup}
            onUpdateStrategyGroup={updateStrategyGroup}
            onAddStrategyGroup={addStrategyGroup}
            onAddStrategyItem={addStrategyItem}
            onMoveStrategyItem={moveStrategyItem}
            onUpdateStrategyItem={updateStrategyItem}
            onDeleteStrategyItem={deleteStrategyItem}
          />
        ) : null}
        {activeTab === 'feature' && viewMode === 'structured' ? (
          <ProductStructureFeatureEditPanel
            t={t}
            featureRows={editFeatureJson}
            onAddFeature={openAddFeatureDrawer}
            onDeleteFeature={deleteFeatureItem}
          />
        ) : null}
        {(!isEditMode || menuTabQaCatalogLayout || (activeTab !== 'menu' && activeTab !== 'strategy'))
          && !(activeTab === 'feature' && viewMode === 'structured') ? (
          viewMode === 'structured' ? (
            activeTab === 'matrix_full' ? (
              <div className="flex flex-1 min-h-0 flex-col p-4">
                <ProductStructureFullMatrixView
                  menuJsonRaw={data?.menu_json}
                  allFeatureJsonRaw={data?.all_feature_json}
                  featureJsonRaw={data?.feature_json}
                  filterState={filterState}
                  setFilterState={setFilterState}
                  t={t}
                />
              </div>
            ) : (
              renderStructuredView()
            )
          ) : (
            <div className="bg-gray-900 rounded-lg p-4 overflow-auto h-full shadow-inner">
              <pre className="text-gray-100 font-mono text-sm whitespace-pre-wrap break-all">
                {JSON.stringify(
                  activeTab === 'menu'
                    ? (parseMenuJsonToRootRecord(getActiveContent()) ?? getActiveContent())
                    : activeTab === 'strategy'
                      ? parseStrategyJsonToArray(getActiveContent())
                      : activeTab === 'feature'
                        ? normalizeFeatureJsonForStructuredView(getActiveContent())
                        : getActiveContent(),
                  null,
                  2
                )}
              </pre>
            </div>
          )
        ) : null}
      </div>

      <MenuNodeDrawer
        isOpen={isMenuNodeDrawerOpen}
        mode={menuNodeDrawerMode}
        form={menuNodeForm}
        saving={savingMenuNode}
        deleting={deletingMenuNode}
        isDeleteConfirmOpen={isDeleteMenuNodeConfirmOpen}
        t={t}
        onClose={closeMenuNodeDrawer}
        onSave={() => void handleSaveMenuNode()}
        onDeleteRequest={() => setIsDeleteMenuNodeConfirmOpen(true)}
        onDeleteConfirm={() => void handleDeleteMenuNode()}
        onDeleteCancel={() => {
          if (deletingMenuNode) return;
          setIsDeleteMenuNodeConfirmOpen(false);
        }}
        onFormChange={(next) => setMenuNodeForm(next)}
      />

      <StrategyNodeDrawer
        isOpen={isStrategyNodeDrawerOpen}
        mode={strategyNodeDrawerMode}
        form={strategyNodeForm}
        saving={savingStrategyNode}
        deleting={deletingStrategyNode}
        isDeleteConfirmOpen={isDeleteStrategyNodeConfirmOpen}
        t={t}
        onClose={closeStrategyNodeDrawer}
        onSave={() => void handleSaveStrategyNode()}
        onDeleteRequest={() => setIsDeleteStrategyNodeConfirmOpen(true)}
        onDeleteConfirm={() => void handleDeleteStrategyNode()}
        onDeleteCancel={() => {
          if (deletingStrategyNode) return;
          setIsDeleteStrategyNodeConfirmOpen(false);
        }}
        onFormChange={(next) => setStrategyNodeForm(next)}
      />

      <ProductStructureSaveVersionModal
        isOpen={saveVersionModalOpen}
        isSaving={isSaving}
        showOverwriteConfirm={showOverwriteConfirm}
        saveVersionInput={saveVersionInput}
        saveError={saveError}
        t={t}
        onClose={() => {
          if (isSaving) return;
          setSaveVersionModalOpen(false);
          setShowOverwriteConfirm(false);
        }}
        onVersionInputChange={setSaveVersionInput}
        onConfirmSave={(overwrite) => void handleConfirmSave(overwrite)}
        onCancelOverwrite={() => {
          if (isSaving) return;
          setShowOverwriteConfirm(false);
        }}
      />
      {renameVersionModalOpen ? (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100] p-4">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-md w-full">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">
              {(t('common.edit') || 'Edit')} {t('license.detail.title') || 'Version Detail'}
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              {t('license.detail.saveVersionHint') || 'Enter version number to confirm save.'}
            </p>
            <input
              type="text"
              value={renameVersionInput}
              onChange={(event) => setRenameVersionInput(event.target.value)}
              placeholder={t('license.detail.versionPlaceholder') || 'e.g. 5.8.0'}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {renameVersionError ? <p className="text-sm text-red-600 mt-2">{renameVersionError}</p> : null}
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => {
                  if (renameVersionSaving) return;
                  setRenameVersionModalOpen(false);
                  setRenameVersionError(null);
                }}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
                disabled={renameVersionSaving}
              >
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRenameVersion()}
                disabled={renameVersionSaving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {renameVersionSaving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <StandardDrawer
        isOpen={isAddFeatureDrawerOpen}
        onClose={() => setIsAddFeatureDrawerOpen(false)}
        title={t('license.detail.featureManualEditor.add') || 'Add Feature'}
        widthClass="md:w-[600px] w-full"
        contentClassName="flex min-h-0 flex-1 flex-col overflow-y-auto p-6 bg-white space-y-4"
        footerRightActions={[
          {
            label: t('common.cancel') || 'Cancel',
            onClick: () => setIsAddFeatureDrawerOpen(false),
            variant: 'secondary',
          },
          {
            label: t('common.save') || 'Save',
            onClick: handleSaveAddFeatureDrawer,
            variant: 'primary',
          },
        ]}
      >
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.table.name') || 'Name'}</label>
          <input
            value={addFeatureForm.name}
            onChange={(event) => {
              const nextName = event.target.value;
              const prevGenerated = toCodeSlug(addFeatureForm.name);
              const currentCode = addFeatureForm.configCode.trim();
              const nextGenerated = toCodeSlug(nextName);
              const shouldAutoCode = !currentCode || currentCode === prevGenerated;
              setAddFeatureForm((prev) => ({
                ...prev,
                name: nextName,
                configCode: shouldAutoCode ? nextGenerated : prev.configCode,
              }));
            }}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            placeholder={t('license.detail.table.name') || 'Name'}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.featureManualEditor.code') || 'Config Code'}</label>
          <input
            value={addFeatureForm.configCode}
            onChange={(event) => setAddFeatureForm((prev) => ({ ...prev, configCode: event.target.value }))}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
            placeholder={t('license.detail.featureManualEditor.code') || 'Config Code'}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.featureManualEditor.menuUids') || 'Menu UIDs'}</label>
          <StandardCombox
            mode="multi"
            options={featureMenuUidComboxOptions}
            value={addFeatureForm.menuUids}
            onChange={(value) =>
              setAddFeatureForm((prev) => ({
                ...prev,
                menuUids: Array.isArray(value) ? value : [],
              }))
            }
            placeholder={t('license.detail.featureManualEditor.menuUidsPlaceholder') || 'Select menu UIDs'}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.featureManualEditor.mutex') || 'Mutex Codes'}</label>
          <input
            value={addFeatureForm.mutexElText}
            onChange={(event) => setAddFeatureForm((prev) => ({ ...prev, mutexElText: event.target.value }))}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
            placeholder={t('license.detail.featureManualEditor.mutexPlaceholder') || 'feature_code_1,feature_code_2'}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.featureManualEditor.description') || 'Description'}</label>
          <textarea
            value={addFeatureForm.des}
            onChange={(event) => setAddFeatureForm((prev) => ({ ...prev, des: event.target.value }))}
            rows={4}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            placeholder={t('license.detail.featureManualEditor.description') || 'Description'}
          />
        </div>
      </StandardDrawer>
    </div>
  );

  if (isStandalone) {
    return <div className="h-full bg-gray-50 p-6 overflow-hidden">{content}</div>;
  }

  if (embedInPanel) {
    return <div className="h-full flex flex-col min-h-0 bg-gray-50 overflow-hidden">{content}</div>;
  }

  // When modal overlay (e.g. from license list inline), portal to body so the overlay is not
  // clipped by ancestor overflow/transform; use inline zIndex to ensure above all UI.
  const overlay = (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4" style={{ zIndex: 99999 }}>
      {content}
    </div>
  );
  return createPortal(overlay, document.body);
});

ProductStructureDetail.displayName = 'ProductStructureDetail';

export default ProductStructureDetail;
