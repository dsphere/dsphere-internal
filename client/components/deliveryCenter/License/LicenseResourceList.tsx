import React, { useState, useCallback, useRef } from 'react';
import { UploadCloud, RefreshCw, FileJson, Loader2, X } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import StatusBadge from '../../uicontrols/StatusBadge';
import { deliveryCenterApi } from '../api/deliveryCenterApi';

export interface LicenseResourceItem {
  id: string;
  version?: string;
  description?: string;
  created_at?: string;
  createdAt?: string;
  status?: string;
  is_active?: boolean;
  isActive?: boolean;
}

interface LicenseResourceListProps {
  productLineId: string | null;
}

const LicenseResourceList: React.FC<LicenseResourceListProps> = ({
  productLineId,
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [resources, setResources] = useState<LicenseResourceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchResources = useCallback(async () => {
    if (!productLineId) return;
    setLoading(true);
    try {
      const data = await deliveryCenterApi.getLicenseResources(productLineId);
      setResources(data || []);
    } catch (e) {
      console.error('Failed to fetch license resources:', e);
    } finally {
      setLoading(false);
    }
  }, [productLineId]);

  React.useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  const handleImport = async () => {
    if (!productLineId) return;
    setImporting(true);
    try {
      let data: any = {};
      if (importJson.trim()) {
        try {
          data = JSON.parse(importJson);
        } catch {
          showNotification(t('license.preset.errorInvalidJson'), 'error');
          setImporting(false);
          return;
        }
      }
      await deliveryCenterApi.importLicenseResource(productLineId, data);
      showNotification(t('deliveryCenter.license.importSuccess'), 'success');
      setShowImportModal(false);
      setImportJson('');
      await fetchResources();
    } catch (e) {
      console.error('Failed to import license resource:', e);
      showNotification(t('deliveryCenter.license.importFailed'), 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportJson(text);
    } catch {
      showNotification(t('deliveryCenter.license.importFailed'), 'error');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const getVersionValue = (resource: LicenseResourceItem) => resource.version || '-';
  const getDescriptionValue = (resource: LicenseResourceItem) => resource.description || '-';
  const getCreatedAtValue = (resource: LicenseResourceItem) => {
    const createdAt = resource.created_at || resource.createdAt;
    if (!createdAt) return '-';
    try {
      return new Date(createdAt).toLocaleString();
    } catch {
      return createdAt;
    }
  };
  const isActive = (resource: LicenseResourceItem) => resource.is_active ?? resource.isActive ?? false;

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-white">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            disabled={!productLineId}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <UploadCloud size={16} />
            {t('deliveryCenter.license.import')}
          </button>
          <button
            type="button"
            onClick={fetchResources}
            disabled={loading || !productLineId}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            {t('deliveryCenter.license.refresh')}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {loading && resources.length === 0 ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 size={32} className="animate-spin text-gray-400" />
          </div>
        ) : resources.length === 0 ? (
          <div className="flex items-center justify-center h-64 text-gray-500">
            {t('deliveryCenter.license.noData')}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.resourceVersion')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.description')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.createdAt')}</th>
                <th className="px-6 py-4 font-medium">{t('deliveryCenter.license.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {resources.map((resource) => (
                <tr
                  key={resource.id}
                  className="h-[72px] hover:bg-blue-50/30 transition-colors group cursor-pointer"
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <FileJson size={18} className="text-indigo-500" />
                      <span className="font-medium text-gray-900">{getVersionValue(resource)}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {getDescriptionValue(resource)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {getCreatedAtValue(resource)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <StatusBadge status={isActive(resource) ? 'Completed' : 'Canceled'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-lg w-full mx-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">{t('deliveryCenter.license.importResourceTitle')}</h3>
              <button onClick={() => { setShowImportModal(false); setImportJson(''); }} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <div className="mb-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 px-4 py-6 border-2 border-dashed border-gray-300 rounded-lg text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors"
              >
                <UploadCloud size={24} />
                <span className="text-sm">{t('deliveryCenter.license.selectFile')}</span>
              </button>
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('deliveryCenter.license.pasteJson')}
              </label>
              <textarea
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                className="w-full h-32 px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                placeholder='{"version": "v1.0.0", "description": "..."}'
              />
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => { setShowImportModal(false); setImportJson(''); }}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleImport}
                disabled={importing}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm disabled:opacity-50"
              >
                {importing ? t('common.saving') : t('deliveryCenter.license.import')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LicenseResourceList;
