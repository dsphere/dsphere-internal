import React, { useState, useCallback } from 'react';
import { RefreshCw, Award, Copy, Trash2, Clock, Download, Eye, Edit2, Loader2, UploadCloud, Plus, Search, X } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import SearchableComboBox, { ComboBoxOption } from '../../uicontrols/SearchableComboBox';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { formatDateForDisplay } from '../../../utils/dateDisplay';

export type LicenseStatus = 'Active' | 'Expiring' | 'Expired' | 'Pending';

export interface LicenseListItem {
  id: string;
  customerName?: string;
  resourceVersion?: string;
  resourceVersionId?: string;
  type?: string;
  validFrom?: string;
  validUntil?: string;
  /** @deprecated Use computeLicenseStatus() instead - status is computed from validFrom/validUntil */
  status?: string;
  maxUsers?: number;
  maxOrgs?: number;
  configJson?: any;
  menuJson?: any;
  strategyJson?: any;
  licenseKey?: string;
}

export const computeLicenseStatus = (license: LicenseListItem): LicenseStatus => {
  const validUntil = license.validUntil;
  const validFrom = license.validFrom;
  if (!validFrom || !validUntil) {
    return 'Expired';
  }
  const today = new Date();
  const start = new Date(validFrom);
  const end = new Date(validUntil);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 'Expired';
  }
  if (today < start) {
    return 'Pending';
  }
  if (today > end) {
    return 'Expired';
  }
  const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
  if (end <= thirtyDaysFromNow) {
    return 'Expiring';
  }
  return 'Active';
};

interface LicenseListProps {
  productLineId: string | null;
  projectId?: number;
  onViewDetail?: (license: LicenseListItem) => void;
  onEdit?: (license: LicenseListItem) => void;
  onCreate?: () => void;
  onImport?: () => void;
}

const LicenseList: React.FC<LicenseListProps> = ({
  productLineId,
  projectId,
  onViewDetail,
  onEdit,
  onCreate,
  onImport,
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [licenses, setLicenses] = useState<LicenseListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LicenseListItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [extendTarget, setExtendTarget] = useState<LicenseListItem | null>(null);
  const [extendDate, setExtendDate] = useState('');
  const [extendLoading, setExtendLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('');

  const fetchLicenses = useCallback(async () => {
    setLoading(true);
    try {
      const params: { customerName?: string; type?: string } = {};
      if (searchTerm) params.customerName = searchTerm;
      if (typeFilter) params.type = typeFilter;
      const data = await deliveryCenterApi.getLicenses(projectId, productLineId, params);
      setLicenses(data || []);
    } catch (e) {
      console.error('Failed to fetch licenses:', e);
    } finally {
      setLoading(false);
    }
  }, [productLineId, projectId, searchTerm, typeFilter]);

  React.useEffect(() => {
    fetchLicenses();
  }, [fetchLicenses]);

  // Debounce search to avoid too many API calls
  const [searchInput, setSearchInput] = useState('');
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const typeOptions: ComboBoxOption[] = [
    { value: '', label: t('deliveryCenter.license.filter.allTypes') || 'All Types' },
    { value: 'Production', label: t('license.list.type.production') || 'Production' },
    { value: 'Trial', label: t('license.list.type.trial') || 'Trial' },
    { value: 'Development', label: t('license.list.type.development') || 'Development' },
  ];

  const getTypeLabel = (type?: string) => {
    if (!type) return '-';
    switch (type) {
      case 'Production':
        return t('license.list.type.production');
      case 'Trial':
        return t('license.list.type.trial');
      case 'Development':
        return t('license.list.type.development');
      default:
        return type;
    }
  };

  const getStatusBadge = (license: LicenseListItem) => {
    const status = computeLicenseStatus(license);
    const styleMap: Record<LicenseStatus, string> = {
      Active: 'bg-green-100 text-green-700 border-green-200',
      Expiring: 'bg-yellow-100 text-yellow-700 border-yellow-200',
      Expired: 'bg-red-100 text-red-700 border-red-200',
      Pending: 'bg-blue-100 text-blue-700 border-blue-200',
    };
    const labelKey: Record<LicenseStatus, string> = {
      Active: 'deliveryCenter.license.active',
      Expiring: 'deliveryCenter.license.expiring',
      Expired: 'deliveryCenter.license.expired',
      Pending: 'deliveryCenter.license.pending',
    };
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${styleMap[status]}`}>
        {t(labelKey[status])}
      </span>
    );
  };

  const handleCopy = (license: LicenseListItem) => {
    // Clone the license and clear the id to create a new license (same as old version)
    const clonedLicense: LicenseListItem = {
      ...license,
      id: '',
    };
    onEdit?.(clonedLicense);
  };

  const handleExtend = async () => {
    if (!extendTarget || !extendDate) return;
    setExtendLoading(true);
    try {
      const licenseId = extendTarget.id;
      await deliveryCenterApi.extendLicense(licenseId, extendDate, productLineId);
      setExtendTarget(null);
      setExtendDate('');
      await fetchLicenses();
    } catch (e) {
      console.error('Failed to extend license:', e);
    } finally {
      setExtendLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await deliveryCenterApi.deleteLicense(deleteTarget.id, productLineId);
      setDeleteTarget(null);
      await fetchLicenses();
    } catch (e) {
      console.error('Failed to delete license:', e);
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDownload = async (license: LicenseListItem) => {
    try {
      const { filename, content } = await deliveryCenterApi.downloadLicense(license.id, productLineId);
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Failed to download license:', e);
    }
  };

  const customerName = (license: LicenseListItem) => license.customerName || '-';
  const resourceVersion = (license: LicenseListItem) => license.resourceVersion || '-';
  const validFrom = (license: LicenseListItem) => formatDateForDisplay(license.validFrom, '-');
  const validUntil = (license: LicenseListItem) => formatDateForDisplay(license.validUntil, '-');
  const maxUsers = (license: LicenseListItem) => license.maxUsers ?? '-';
  const maxOrgs = (license: LicenseListItem) => license.maxOrgs ?? '-';

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-white gap-4">
        {/* Search and Filters */}
        <div className="flex items-center gap-3 flex-1">
          {/* Search Input */}
          <div className="relative flex-1 max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('deliveryCenter.license.searchPlaceholder') || 'Search by customer name...'}
              className="w-full pl-9 pr-8 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Type Filter */}
          <SearchableComboBox
            options={typeOptions}
            value={typeFilter}
            onValueChange={(value) => setTypeFilter(value)}
            placeholder={t('deliveryCenter.license.filter.type') || 'Type'}
            className="w-40"
          />

          {/* Clear Filters */}
          {(searchTerm || typeFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setSearchTerm('');
                setTypeFilter('');
              }}
              className="text-sm text-gray-500 hover:text-gray-700"
            >
              {t('deliveryCenter.license.filter.clear') || 'Clear'}
            </button>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            <Plus size={16} />
            {t('deliveryCenter.license.new')}
          </button>
          {onImport && (
            <button
              type="button"
              onClick={onImport}
              className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium"
            >
              <UploadCloud size={16} />
              {t('deliveryCenter.license.importTxt')}
            </button>
          )}
          <button
            type="button"
            onClick={fetchLicenses}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            {t('deliveryCenter.license.refresh')}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {loading && licenses.length === 0 ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 size={32} className="animate-spin text-gray-400" />
          </div>
        ) : licenses.length === 0 ? (
          <div className="flex items-center justify-center h-64 text-gray-500">
            {t('deliveryCenter.license.noData')}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.customer')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.resourceVersion')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.type')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.validity')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.quota')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.status')}</th>
                <th className="px-6 py-4 font-medium text-right">{t('deliveryCenter.license.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {licenses.map((license) => (
                <tr
                  key={license.id}
                  className="h-[72px] hover:bg-blue-50/30 transition-colors group cursor-pointer"
                  onClick={() => onViewDetail?.(license)}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Award size={18} className="text-purple-500" />
                      <span className="font-medium text-gray-900">{customerName(license)}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    <span className="inline-flex px-2 py-0.5 bg-gray-100 rounded border border-gray-200 text-xs font-medium">
                      {resourceVersion(license)}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {getTypeLabel(license.type)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {validFrom(license)} ~ {validUntil(license)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {maxUsers(license)} / {maxOrgs(license)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {getStatusBadge(license)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gray-200 bg-white text-gray-600 text-xs font-medium hover:bg-gray-50"
                        title={t('deliveryCenter.license.viewDetail')}
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewDetail?.(license);
                        }}
                      >
                        <Eye size={12} />
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100"
                        title={t('deliveryCenter.license.edit')}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEdit?.(license);
                        }}
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gray-200 bg-gray-50 text-gray-600 text-xs font-medium hover:bg-gray-100"
                        title={t('deliveryCenter.license.copy')}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopy(license);
                        }}
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-200 bg-amber-50 text-amber-700 text-xs font-medium hover:bg-amber-100"
                        title={t('deliveryCenter.license.extend')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExtendTarget(license);
                          const thirtyDays = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
                          setExtendDate(thirtyDays.toISOString().split('T')[0]);
                        }}
                      >
                        <Clock size={12} />
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100"
                        title={t('deliveryCenter.license.delete')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(license);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100"
                        title={t('deliveryCenter.license.download')}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownload(license);
                        }}
                      >
                        <Download size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        title={t('deliveryCenter.license.deleteConfirmTitle')}
        message={`${t('deliveryCenter.license.deleteConfirmMessage')} ${deleteTarget ? customerName(deleteTarget) : ''}`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        variant="danger"
        isLoading={deleteLoading}
      />

      {/* Extend Dialog */}
      {extendTarget && (
        <ConfirmDialog
          isOpen={!!extendTarget}
          title={t('deliveryCenter.license.extendConfirmTitle')}
          message={`${t('deliveryCenter.license.extendConfirmMessage')} ${customerName(extendTarget)}`}
          onConfirm={handleExtend}
          onCancel={() => {
            setExtendTarget(null);
            setExtendDate('');
          }}
          variant="warning"
          isLoading={extendLoading}
        >
          <div className="mt-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('deliveryCenter.license.newExpiryDate')}
            </label>
            <input
              type="date"
              value={extendDate}
              onChange={(e) => setExtendDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
};

export default LicenseList;
