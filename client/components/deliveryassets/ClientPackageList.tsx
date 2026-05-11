import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Package, Download } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import CardListActionButton from '../uicontrols/CardListActionButton';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ListColumnFilter from '../uicontrols/ListColumnFilter';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import ClientPackageDrawer from './ClientPackageDrawer';

export interface ClientPackage {
  id: number;
  asset_type: 'Client' | 'Extension';
  asset_name: string;
  category: string | null;
  version: string;
  gitlab_branch: string | null;
  file_url: string;
  file_name: string | null;
  file_size: number | null;
  changelog: string | null;
  status: 'Active' | 'Deprecated';
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

const TYPE_COLORS: Record<string, string> = {
  Client: 'bg-blue-100 text-blue-700',
  Extension: 'bg-violet-100 text-violet-700',
};

const STATUS_COLORS: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Deprecated: 'bg-gray-200 text-gray-500',
};

const formatFileSize = (bytes: number | null): string => {
  if (bytes == null) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const ClientPackageList: React.FC = () => {
  const { t } = useLanguage();

  const [items, setItems] = useState<ClientPackage[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [loading, setLoading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ClientPackage | null>(null);

  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showAssetTypeFilter, setShowAssetTypeFilter] = useState(false);

  const assetTypeFilterOptions = useMemo(
    () => [
      { key: 'Client', label: t('deliveryAssets.clients.type.client') },
      { key: 'Extension', label: t('deliveryAssets.clients.type.extension') },
    ],
    [t],
  );

  const typeLabel = useCallback((value: string) => {
    if (value === 'Client') return t('deliveryAssets.clients.type.client');
    if (value === 'Extension') return t('deliveryAssets.clients.type.extension');
    return value;
  }, [t]);

  const statusLabel = useCallback((value: string) => {
    if (value === 'Active') return t('deliveryAssets.clients.status.active');
    if (value === 'Deprecated') return t('deliveryAssets.clients.status.deprecated');
    return value;
  }, [t]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getClientPackages({
        asset_type: filterType || undefined,
        search: searchTerm || undefined,
        page,
        limit: pageSize,
      });
      setItems(res.data || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error('Failed to load client packages:', err);
    } finally {
      setLoading(false);
    }
  }, [filterType, searchTerm, page, pageSize]);

  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => { setPage(1); }, [searchTerm, filterType]);

  const handleCreate = () => { setEditingItem(null); setDrawerOpen(true); };
  const handleEdit = (item: ClientPackage) => { setEditingItem(item); setDrawerOpen(true); };
  const handleSaved = () => { setDrawerOpen(false); setEditingItem(null); void loadData(); };
  const handleCloseDrawer = () => { setDrawerOpen(false); setEditingItem(null); };

  const handleDeleteConfirm = async () => {
    if (deleteId === null) return;
    setDeleting(true);
    try {
      await api.deleteClientPackage(deleteId);
      setDeleteId(null);
      void loadData();
    } catch (err) {
      console.error('Failed to delete:', err);
    } finally {
      setDeleting(false);
    }
  };

  const getDownloadUrl = (fileUrl: string) => {
    if (fileUrl.startsWith('http')) return fileUrl;
    return `/uploads/${fileUrl}`;
  };

  const formatDate = (d: string) => {
    if (!d) return '-';
    return new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <StandardCardList
      title={t('deliveryAssets.tab.clients')}
      titleIcon={<Package size={18} className="text-indigo-600" aria-hidden />}
      searchPlaceholder={t('deliveryAssets.clients.searchPlaceholder')}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      onSearchClear={() => setSearchTerm('')}
      headerActions={(
        <CardListActionButton
          label={t('deliveryAssets.clients.addNew')}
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
                  <span>{t('deliveryAssets.clients.col.assetType')}</span>
                  <ListColumnFilter
                    title={t('deliveryAssets.clients.col.assetType')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowAssetTypeFilter((open) => !open);
                    }}
                    isOpen={showAssetTypeFilter}
                    activeCount={filterType ? 1 : 0}
                    allLabel={t('deliveryAssets.clients.filterAll')}
                    isAllSelected={!filterType}
                    onClear={() => setFilterType('')}
                    options={assetTypeFilterOptions}
                    selectedKeys={filterType ? [filterType] : []}
                    onToggleOption={(key) => setFilterType((prev) => (prev === key ? '' : key))}
                    enableSearch
                    searchPlaceholder={t('common.search')}
                    dropdownClassName="min-w-[180px]"
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.assetName')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.category')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.version')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.gitlabBranch')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.fileSize')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.status')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.createdBy')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.clients.col.createdAt')}</th>
              <th className="px-6 py-4 font-medium text-right">{t('deliveryAssets.clients.col.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-6 py-12 text-center text-gray-500 text-sm">Loading...</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-6 py-12 text-center text-gray-500">
                  <Package size={40} className="mx-auto text-gray-300 mb-3" aria-hidden />
                  <p className="text-gray-400 text-sm">{t('deliveryAssets.empty.clients')}</p>
                </td>
              </tr>
            ) : items.map(item => (
              <tr key={item.id} className="group/assetRow hover:bg-indigo-50/30 transition-colors">
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLORS[item.asset_type] || 'bg-gray-100 text-gray-600'}`}>
                    {typeLabel(item.asset_type)}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className="font-medium text-gray-800">{item.asset_name}</span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.category || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <code className="px-2 py-0.5 bg-gray-100 rounded text-xs font-mono">{item.version}</code>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.gitlab_branch || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatFileSize(item.file_size)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[item.status] || ''}`}>
                    {statusLabel(item.status)}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.created_by_name || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatDate(item.created_at)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right">
                  <div className="inline-flex items-center gap-1">
                    <a
                      href={getDownloadUrl(item.file_url)}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded transition-colors"
                      title={t('deliveryAssets.clients.col.download')}
                    >
                      <Download size={15} />
                    </a>
                    <button type="button" onClick={() => handleEdit(item)} className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors" title="Edit">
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
              {t('deliveryAssets.clients.total')} {total} {t('deliveryAssets.clients.records')}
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

      <ClientPackageDrawer
        isOpen={drawerOpen}
        onClose={handleCloseDrawer}
        onSaved={handleSaved}
        editingItem={editingItem}
      />

      <ConfirmDialog
        isOpen={deleteId !== null}
        title={t('deliveryAssets.clients.deleteConfirmTitle')}
        message={t('deliveryAssets.clients.deleteConfirmMessage')}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteId(null)}
        confirmText={deleting ? '...' : undefined}
        variant="danger"
      />
    </StandardCardList>
  );
};

export default ClientPackageList;
