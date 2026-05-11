import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Server } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import CardListActionButton from '../uicontrols/CardListActionButton';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ListColumnFilter from '../uicontrols/ListColumnFilter';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import ServiceImageDrawer from './ServiceImageDrawer';
import { ENV_OPTIONS, SERVICE_NAME_OPTIONS, type ServiceImage } from './serviceImageConstants';

const ENV_COLORS: Record<string, string> = {
  Development: 'bg-blue-100 text-blue-700',
  Testing: 'bg-amber-100 text-amber-700',
  Staging: 'bg-purple-100 text-purple-700',
  Production: 'bg-green-100 text-green-700',
};

const ServiceImageList: React.FC = () => {
  const { t } = useLanguage();

  const [items, setItems] = useState<ServiceImage[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [loading, setLoading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterService, setFilterService] = useState('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ServiceImage | null>(null);

  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showServiceFilter, setShowServiceFilter] = useState(false);

  const serviceFilterOptions = useMemo(
    () => SERVICE_NAME_OPTIONS.map((o) => ({ key: o.value, label: t(o.labelKey) })),
    [t],
  );

  const serviceNameLabel = useCallback((value: string) => {
    const opt = SERVICE_NAME_OPTIONS.find(o => o.value === value);
    return opt ? t(opt.labelKey) : value;
  }, [t]);

  const envLabel = useCallback((value: string) => {
    const opt = ENV_OPTIONS.find(o => o.value === value);
    return opt ? t(opt.labelKey) : value;
  }, [t]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getServiceImages({
        service_name: filterService || undefined,
        search: searchTerm || undefined,
        page,
        limit: pageSize,
      });
      setItems(res.data || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error('Failed to load service images:', err);
    } finally {
      setLoading(false);
    }
  }, [filterService, searchTerm, page, pageSize]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => { setPage(1); }, [searchTerm, filterService]);

  const handleCreate = () => { setEditingItem(null); setDrawerOpen(true); };
  const handleEdit = (item: ServiceImage) => { setEditingItem(item); setDrawerOpen(true); };
  const handleSaved = () => { setDrawerOpen(false); setEditingItem(null); void loadData(); };
  const handleCloseDrawer = () => { setDrawerOpen(false); setEditingItem(null); };

  const handleDeleteConfirm = async () => {
    if (deleteId === null) return;
    setDeleting(true);
    try {
      await api.deleteServiceImage(deleteId);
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
      title={t('deliveryAssets.tab.images')}
      titleIcon={<Server size={18} className="text-indigo-600" aria-hidden />}
      searchPlaceholder={t('deliveryAssets.images.searchPlaceholder')}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      onSearchClear={() => setSearchTerm('')}
      headerActions={(
        <CardListActionButton
          label={t('deliveryAssets.images.addNew')}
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
                  <span>{t('deliveryAssets.images.col.serviceName')}</span>
                  <ListColumnFilter
                    title={t('deliveryAssets.images.col.serviceName')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowServiceFilter((open) => !open);
                    }}
                    isOpen={showServiceFilter}
                    activeCount={filterService ? 1 : 0}
                    allLabel={t('deliveryAssets.images.filterAll')}
                    isAllSelected={!filterService}
                    onClear={() => setFilterService('')}
                    options={serviceFilterOptions}
                    selectedKeys={filterService ? [filterService] : []}
                    onToggleOption={(key) => setFilterService((prev) => (prev === key ? '' : key))}
                    enableSearch
                    searchPlaceholder={t('common.search')}
                    dropdownClassName="min-w-[220px]"
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.images.col.imageTag')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.images.col.sourceBranch')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.images.col.environments')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.images.col.registryUrl')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.images.col.createdBy')}</th>
              <th className="px-6 py-4 font-medium">{t('deliveryAssets.images.col.createdAt')}</th>
              <th className="px-6 py-4 font-medium text-right">{t('deliveryAssets.images.col.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-gray-500 text-sm">Loading...</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-gray-500">
                  <Server size={40} className="mx-auto text-gray-300 mb-3" aria-hidden />
                  <p className="text-gray-400 text-sm">{t('deliveryAssets.empty.images')}</p>
                </td>
              </tr>
            ) : items.map(item => (
              <tr key={item.id} className="group/assetRow hover:bg-indigo-50/30 transition-colors">
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className="font-medium text-gray-800">{serviceNameLabel(item.service_name)}</span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <code className="px-2 py-0.5 bg-gray-100 rounded text-xs font-mono">{item.image_tag}</code>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.source_branch || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700 whitespace-normal">
                  <div className="flex flex-wrap gap-1">
                    {(item.environments || []).map(env => (
                      <span key={env} className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${ENV_COLORS[env] || 'bg-gray-100 text-gray-600'}`}>
                        {envLabel(env)}
                      </span>
                    ))}
                    {(!item.environments || item.environments.length === 0) && '-'}
                  </div>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  {item.registry_url ? (
                    <span className="truncate max-w-[180px] block text-xs text-gray-500" title={item.registry_url}>{item.registry_url}</span>
                  ) : '-'}
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{item.created_by_name || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatDate(item.created_at)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right">
                  <div className="inline-flex items-center gap-1">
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
              {t('deliveryAssets.images.total')} {total} {t('deliveryAssets.images.records')}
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

      <ServiceImageDrawer
        isOpen={drawerOpen}
        onClose={handleCloseDrawer}
        onSaved={handleSaved}
        editingItem={editingItem}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        isOpen={deleteId !== null}
        title={t('deliveryAssets.images.deleteConfirmTitle')}
        message={t('deliveryAssets.images.deleteConfirmMessage')}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteId(null)}
        confirmText={deleting ? '...' : undefined}
        variant="danger"
      />
    </StandardCardList>
  );
};

export default ServiceImageList;
