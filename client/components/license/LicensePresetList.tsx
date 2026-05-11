import React, { useEffect, useState } from 'react';
import { Edit2, Trash2, Copy } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';

export interface LicensePresetItem {
  id: string;
  name: string;
  resourceVersion: string;
  resourceVersionId?: string;
  configJson?: any;
   createdBy?: string;
   createdAt?: string | null;
}

interface LicensePresetListProps {
  onEditPreset?: (preset: LicensePresetItem) => void;
  reloadToken?: number;
}

const LicensePresetList: React.FC<LicensePresetListProps> = ({
  onEditPreset,
  reloadToken,
}) => {
  const { t } = useLanguage();
  const [items, setItems] = useState<LicensePresetItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [presetToDelete, setPresetToDelete] = useState<LicensePresetItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [copySource, setCopySource] = useState<LicensePresetItem | null>(null);
  const [copyName, setCopyName] = useState('');
  const [isCopying, setIsCopying] = useState(false);

  const reload = async () => {
    try {
      setIsLoading(true);
      const data = await api.getLicensePresets();
      setItems(data || []);
    } catch (error) {
      console.error('Failed to load license presets list:', error);
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    reload();
     
  }, [reloadToken]);

  const formatDateTime = (value?: string | null) => {
    if (!value) return '';
    try {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return value;
      return d.toLocaleString();
    } catch {
      return value;
    }
  };

  return (
    <div className="h-full min-h-[520px] flex flex-col">
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="p-6 text-sm text-gray-500">
            {t('common.loading') || 'Loading...'}
          </div>
        ) : items.length === 0 ? (
          <div className="p-6 text-sm text-gray-500">
            {t('license.preset.empty') || 'No presets yet.'}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                <th className="px-6 py-3 font-medium">
                  {t('license.preset.header.name') || 'Name'}
                </th>
                <th className="px-6 py-3 font-medium">
                  {t('license.preset.header.resourceVersion') || 'Resource Version'}
                </th>
                <th className="px-6 py-3 font-medium">
                  {t('license.preset.header.createdBy') || 'Created By'}
                </th>
                <th className="px-6 py-3 font-medium">
                  {t('license.preset.header.createdAt') || 'Created At'}
                </th>
                <th className="px-6 py-3 font-medium text-right">
                  {t('license.preset.header.actions') || 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="h-[56px] hover:bg-blue-50/30 transition-colors group cursor-pointer"
                  onClick={() => onEditPreset?.(item)}
                >
                  <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-900">
                    {item.name}
                  </td>
                  <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-500">
                    {item.resourceVersion}
                  </td>
                  <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-500">
                    {item.createdBy || ''}
                  </td>
                  <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-500">
                    {formatDateTime(item.createdAt)}
                  </td>
                  <td className="px-6 py-3 whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditPreset?.(item);
                        }}
                      >
                        <Edit2 size={12} />
                        {t('common.edit') || 'Edit'}
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-medium"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCopySource(item);
                          setCopyName(item.name);
                        }}
                      >
                        <Copy size={12} />
                        {t('common.copy') || 'Copy'}
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-medium"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPresetToDelete(item);
                        }}
                      >
                        <Trash2 size={12} />
                        {t('common.delete') || 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {presetToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">
                {t('license.preset.delete') || 'Delete preset'}
              </h3>
            </div>
            <div className="px-6 py-5 text-sm text-gray-700">
              {t('license.preset.confirmDelete') || 'Are you sure you want to delete this preset?'}
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50"
                disabled={isDeleting}
                onClick={() => {
                  if (isDeleting) return;
                  setPresetToDelete(null);
                }}
              >
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-70 disabled:cursor-not-allowed"
                disabled={isDeleting}
                onClick={async () => {
                  if (!presetToDelete) return;
                  try {
                    setIsDeleting(true);
                    await api.deleteLicensePreset(presetToDelete.id);
                    setItems((prev) => prev.filter((x) => x.id !== presetToDelete.id));
                    setPresetToDelete(null);
                  } catch (error) {
                    console.error('Failed to delete license preset:', error);
                  } finally {
                    setIsDeleting(false);
                  }
                }}
              >
                {t('common.delete') || 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {copySource && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">
                {t('license.preset.copyTitle') || 'Copy preset'}
              </h3>
            </div>
            <div className="px-6 py-5 space-y-3">
              <div className="text-sm text-gray-700">
                {t('license.preset.copyDescription') ||
                  'Create a new preset based on the selected one.'}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">
                  {t('license.preset.name') || 'Preset name'}
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={copyName}
                  onChange={(e) => setCopyName(e.target.value)}
                  autoFocus
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50"
                disabled={isCopying}
                onClick={() => {
                  if (isCopying) return;
                  setCopySource(null);
                  setCopyName('');
                }}
              >
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 disabled:cursor-not-allowed"
                disabled={isCopying}
                onClick={async () => {
                  if (!copySource) return;
                  const name = copyName.trim();
                  if (!name) {
                    return;
                  }
                  try {
                    setIsCopying(true);
                    const created = await api.createLicensePreset({
                      name,
                      version: copySource.resourceVersion,
                      configJson: copySource.configJson,
                    });
                    setItems((prev) => [created as LicensePresetItem, ...prev]);
                    setCopySource(null);
                    setCopyName('');
                  } catch (error) {
                    console.error('Failed to copy license preset:', error);
                  } finally {
                    setIsCopying(false);
                  }
                }}
              >
                {t('common.confirm') || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LicensePresetList;
