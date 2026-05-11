import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Settings } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import CardListActionButton from '../uicontrols/CardListActionButton';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ListColumnFilter from '../uicontrols/ListColumnFilter';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import DeployConfigDrawer from './DeployConfigDrawer';

export interface DeployConfig {
  id: number;
  config_type: 'Nacos' | 'Nginx';
  environment: 'Test' | 'UAT' | 'Prod';
  config_name: string;
  syntax_format: 'yaml' | 'properties' | 'json' | 'nginx';
  content?: string;
  version: string | null;
  status: 'Active' | 'Archived';
  remarks: string | null;
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

const TYPE_COLORS: Record<string, string> = {
  Nacos: 'bg-teal-100 text-teal-700',
  Nginx: 'bg-orange-100 text-orange-700',
};

const ENV_COLORS: Record<string, string> = {
  Test: 'bg-sky-100 text-sky-700',
  UAT: 'bg-amber-100 text-amber-700',
  Prod: 'bg-red-100 text-red-700',
};

const STATUS_COLORS: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Archived: 'bg-gray-200 text-gray-500',
};

const SYNTAX_LABELS: Record<string, string> = {
  yaml: 'YAML',
  properties: 'Properties',
  json: 'JSON',
  nginx: 'Nginx',
};

const DeployConfigList: React.FC = () => {
  const { t } = useLanguage();

  const [items, setItems] = useState<DeployConfig[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [loading, setLoading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterEnv, setFilterEnv] = useState('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showConfigTypeFilter, setShowConfigTypeFilter] = useState(false);
  const [showEnvFilter, setShowEnvFilter] = useState(false);

  const configTypeFilterOptions = useMemo(
    () => [
      { key: 'Nacos', label: t('deliveryAssets.deploy.configType.nacos') },
      { key: 'Nginx', label: t('deliveryAssets.deploy.configType.nginx') },
    ],
    [t],
  );

  const envFilterOptions = useMemo(
    () => [
      { key: 'Test', label: t('deliveryAssets.deploy.env.test') },
      { key: 'UAT', label: t('deliveryAssets.deploy.env.uat') },
      { key: 'Prod', label: t('deliveryAssets.deploy.env.prod') },
    ],
    [t],
  );

  const envLabel = useCallback((value: string) => {
    const map: Record<string, string> = {
      Test: t('deliveryAssets.deploy.env.test'),
      UAT: t('deliveryAssets.deploy.env.uat'),
      Prod: t('deliveryAssets.deploy.env.prod'),
    };
    return map[value] || value;
  }, [t]);

  const statusLabel = useCallback((value: string) => {
    const map: Record<string, string> = {
      Active: t('deliveryAssets.deploy.status.active'),
      Archived: t('deliveryAssets.deploy.status.archived'),
    };
    return map[value] || value;
  }, [t]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getDeploymentConfigs({
        config_type: filterType || undefined,
        environment: filterEnv || undefined,
        search: searchTerm || undefined,
        page,
        limit: pageSize,
      });
      setItems(res.data || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error('Failed to load deployment configs:', err);
    } finally {
      setLoading(false);
    }
  }, [filterType, filterEnv, searchTerm, page, pageSize]);

  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => { setPage(1); }, [searchTerm, filterType, filterEnv]);

  const handleCreate = () => { setEditingId(null); setDrawerOpen(true); };
  const handleEdit = (id: number) => { setEditingId(id); setDrawerOpen(true); };
  const handleSaved = () => { setDrawerOpen(false); setEditingId(null); void loadData(); };
  const handleCloseDrawer = () => { setDrawerOpen(false); setEditingId(null); };

  const handleDeleteConfirm = async () => {
    if (deleteId === null) return;
    setDeleting(true);
    try {
      await api.deleteDeploymentConfig(deleteId);
      setDeleteId(null);
      void loadData();
    } catch (err) {
      console.error('Failed to delete:', err);
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (d: string) => {
    if (!d) return '-';
    return new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <StandardCardList
      title={t('deliveryAssets.tab.deployConfig')}
      titleIcon={<Settings size={18} className="text-indigo-600" aria-hidden />}
      searchPlaceholder={t('deliveryAssets.deploy.searchPlaceholder')}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      onSearchClear={() => setSearchTerm('')}
      headerActions={(
        <CardListActionButton
          label={t('deliveryAssets.deploy.addNew')}
          icon={<Plus size={16} aria-hidden />}
          onClick={handleCreate}
        />
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
              <th className="px-6 py-4 font-medium relative overflow-visible">
                <div className="flex items-center gap-1">
                  <span>{t('deliveryAssets.deploy.col.configType')}</span>
                  <ListColumnFilter
                    title={t('deliveryAssets.deploy.col.configType')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowConfigTypeFilter((open) => !open);
                      setShowEnvFilter(false);
                    }}
                    isOpen={showConfigTypeFilter}
                    activeCount={filterType ? 1 : 0}
                    allLabel={t('deliveryAssets.deploy.filterAllTypes')}
                    isAllSelected={!filterType}
                    onClear={() => setFilterType('')}
                    options={configTypeFilterOptions}
                    selectedKeys={filterType ? [filterType] : []}
                    onToggleOption={(key) => setFilterType((prev) => (prev === key ? '' : key))}
                    enableSearch
                    searchPlaceholder={t('common.search')}
                    dropdownClassName="min-w-[200px]"
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium relative overflow-visible">
                <div className="flex items-center gap-1">
                  <span>{t('deliveryAssets.deploy.col.environment')}</span>
                  <ListColumnFilter
                    title={t('deliveryAssets.deploy.col.environment')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowEnvFilter((open) => !open);
                      setShowConfigTypeFilter(false);
                    }}
                    isOpen={showEnvFilter}
                    activeCount={filterEnv ? 1 : 0}
                    allLabel={t('deliveryAssets.deploy.filterAllEnvs')}
                    isAllSelected={!filterEnv}
                    onClear={() => setFilterEnv('')}
                    options={envFilterOptions}
                    selectedKeys={filterEnv ? [filterEnv] : []}
                    onToggleOption={(key) => setFilterEnv((prev) => (prev === key ? '' : key))}
                    enableSearch
                    searchPlaceholder={t('common.search')}
                    dropdownClassName="min-w-[200px]"
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.deploy.col.configName')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.deploy.col.syntaxFormat')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.deploy.col.version')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.deploy.col.status')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.deploy.col.createdBy')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.deploy.col.updatedAt')}</th>
              <th className="px-6 py-4 font-medium text-right">{t('deliveryAssets.deploy.col.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-6 py-12 text-center text-gray-500 text-sm">Loading...</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-6 py-12 text-center text-gray-500">
                  <Settings size={40} className="mx-auto text-gray-300 mb-3" aria-hidden />
                  <p className="text-gray-400 text-sm">{t('deliveryAssets.empty.deployConfig')}</p>
                </td>
              </tr>
            ) : items.map(item => (
              <tr key={item.id} className="group/assetRow hover:bg-indigo-50/30 transition-colors">
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLORS[item.config_type] || 'bg-gray-100 text-gray-600'}`}>
                    {item.config_type}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${ENV_COLORS[item.environment] || ''}`}>
                    {envLabel(item.environment)}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className="font-medium text-gray-800">{item.config_name}</span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <code className="px-2 py-0.5 bg-gray-100 rounded text-xs font-mono">{SYNTAX_LABELS[item.syntax_format] || item.syntax_format}</code>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.version || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[item.status] || ''}`}>
                    {statusLabel(item.status)}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.created_by_name || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatDate(item.updated_at)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => handleEdit(item.id)} className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors" title="Edit">
                      <Pencil size={15} />
                    </button>
                    <button type="button" onClick={() => setDeleteId(item.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors" title="Delete">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <CardListFooterPager
          className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-t border-gray-200 text-sm text-gray-500 bg-white rounded-b-xl"
          totalItems={total}
          currentPage={page}
          pageSize={pageSize}
          pageSizeOptions={[10, 15, 20, 50]}
          leftSummary={
            <span>
              {t('deliveryAssets.deploy.total')} {total} {t('deliveryAssets.deploy.records')}
            </span>
          }
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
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
      )}

      <DeployConfigDrawer
        isOpen={drawerOpen}
        onClose={handleCloseDrawer}
        onSaved={handleSaved}
        editingId={editingId}
      />

      <ConfirmDialog
        isOpen={deleteId !== null}
        title={t('deliveryAssets.deploy.deleteConfirmTitle')}
        message={t('deliveryAssets.deploy.deleteConfirmMessage')}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteId(null)}
        confirmText={deleting ? '...' : undefined}
        variant="danger"
      />
    </StandardCardList>
  );
};

export default DeployConfigList;
