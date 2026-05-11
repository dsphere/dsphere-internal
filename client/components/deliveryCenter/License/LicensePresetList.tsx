import React, { useEffect, useState, useCallback } from 'react';
import { Plus, RefreshCw, Edit2, Trash2, Loader2, X } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { deliveryCenterApi } from '../api/deliveryCenterApi';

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
  productLineId: string | null;
  onSuccess?: (preset: LicensePresetItem) => void;
}

const LicensePresetList: React.FC<LicensePresetListProps> = ({
  productLineId,
  onSuccess,
}) => {
  const { t } = useLanguage();
  const [items, setItems] = useState<LicensePresetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [presetToDelete, setPresetToDelete] = useState<LicensePresetItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingPreset, setEditingPreset] = useState<LicensePresetItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formVersion, setFormVersion] = useState('');
  const [formConfigJson, setFormConfigJson] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchPresets = useCallback(async () => {
    setLoading(true);
    try {
      const data = await deliveryCenterApi.getLicensePresets(productLineId);
      setItems(data || []);
    } catch (e) {
      console.error('Failed to fetch license presets:', e);
    } finally {
      setLoading(false);
    }
  }, [productLineId]);

  useEffect(() => {
    fetchPresets();
  }, [fetchPresets]);

  const formatDateTime = (value?: string | null) => {
    if (!value) return '-';
    try {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return value;
      return d.toLocaleString();
    } catch {
      return value;
    }
  };

  const openCreateForm = () => {
    setEditingPreset(null);
    setFormName('');
    setFormVersion('');
    setFormConfigJson('');
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (preset: LicensePresetItem) => {
    setEditingPreset(preset);
    setFormName(preset.name);
    setFormVersion(preset.resourceVersionId || preset.resourceVersion || '');
    setFormConfigJson(
      preset.configJson != null ? JSON.stringify(preset.configJson, null, 2) : ''
    );
    setFormError('');
    setShowForm(true);
  };

  const closeForm = () => {
    if (isSaving) return;
    setShowForm(false);
    setEditingPreset(null);
    setFormError('');
  };

  const handleSave = async () => {
    const name = formName.trim();
    const version = formVersion.trim();
    if (!name) {
      setFormError(t('license.preset.errorNameRequired') || 'Name is required');
      return;
    }

    let configJson: any = undefined;
    if (formConfigJson.trim()) {
      try {
        configJson = JSON.parse(formConfigJson);
      } catch {
        setFormError(t('license.preset.errorInvalidJson') || 'Invalid JSON format');
        return;
      }
    }

    setIsSaving(true);
    setFormError('');
    try {
      if (editingPreset) {
        const updated = await deliveryCenterApi.updateLicensePreset(
          editingPreset.id,
          { name, version, configJson },
          productLineId
        );
        setItems((prev) =>
          prev.map((x) => (x.id === editingPreset.id ? { ...x, ...updated } as LicensePresetItem : x))
        );
        onSuccess?.(updated as LicensePresetItem);
      } else {
        const created = await deliveryCenterApi.createLicensePreset(
          { name, version, configJson },
          productLineId
        );
        setItems((prev) => [created as LicensePresetItem, ...prev]);
        onSuccess?.(created as LicensePresetItem);
      }
      closeForm();
    } catch (e) {
      console.error('Failed to save license preset:', e);
      setFormError(
        t('license.preset.errorSaveFailed') || 'Failed to save preset. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!presetToDelete) return;
    setIsDeleting(true);
    try {
      await deliveryCenterApi.deleteLicensePreset(presetToDelete.id, productLineId);
      setItems((prev) => prev.filter((x) => x.id !== presetToDelete.id));
      setPresetToDelete(null);
    } catch (e) {
      console.error('Failed to delete license preset:', e);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-white">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium shadow-sm"
          >
            <Plus size={16} />
            {t('common.new') || 'New'}
          </button>
          <button
            type="button"
            onClick={fetchPresets}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            {t('common.refresh') || 'Refresh'}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 size={32} className="animate-spin text-gray-400" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex items-center justify-center h-64 text-gray-500 text-sm">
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
                  className="h-[56px] hover:bg-blue-50/30 transition-colors group"
                >
                  <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-900">
                    {item.name}
                  </td>
                  <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-500">
                    <span className="inline-flex px-2 py-0.5 bg-gray-100 rounded border border-gray-200 text-xs font-medium">
                      {item.resourceVersion || item.resourceVersionId || '-'}
                    </span>
                  </td>
                  <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-500">
                    {formatDateTime(item.createdAt)}
                  </td>
                  <td className="px-6 py-3 whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100"
                        onClick={() => openEditForm(item)}
                      >
                        <Edit2 size={12} />
                        {t('common.edit') || 'Edit'}
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100"
                        onClick={() => setPresetToDelete(item)}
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

      {/* Delete Confirmation */}
      {presetToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">
                {t('license.preset.delete') || 'Delete preset'}
              </h3>
            </div>
            <div className="px-6 py-5 text-sm text-gray-700">
              {t('license.preset.confirmDelete') ||
                `Are you sure you want to delete "${presetToDelete.name}"?`}
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 disabled:opacity-50"
                disabled={isDeleting}
                onClick={() => setPresetToDelete(null)}
              >
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-70 disabled:cursor-not-allowed"
                disabled={isDeleting}
                onClick={handleDelete}
              >
                {isDeleting
                  ? t('common.deleting') || 'Deleting...'
                  : t('common.delete') || 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Form Modal */}
      {showForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full mx-4 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                {editingPreset
                  ? t('license.preset.editTitle') || 'Edit preset'
                  : t('license.preset.createTitle') || 'New preset'}
              </h3>
              <button
                type="button"
                onClick={closeForm}
                disabled={isSaving}
                className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.preset.name') || 'Name'} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={t('license.preset.namePlaceholder') || 'Preset name'}
                  disabled={isSaving}
                  autoFocus
                />
              </div>

              {/* Resource Version ID */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.preset.resourceVersionId') || 'Resource Version ID'}
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={formVersion}
                  onChange={(e) => setFormVersion(e.target.value)}
                  placeholder={t('license.preset.versionPlaceholder') || 'e.g. v1.0.0'}
                  disabled={isSaving}
                />
              </div>

              {/* Config JSON */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.preset.configJson') || 'Config JSON'}
                </label>
                <textarea
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
                  value={formConfigJson}
                  onChange={(e) => setFormConfigJson(e.target.value)}
                  placeholder='{\n  "key": "value"\n}'
                  rows={6}
                  disabled={isSaving}
                />
              </div>

              {/* Error message */}
              {formError && (
                <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 disabled:opacity-50"
                disabled={isSaving}
                onClick={closeForm}
              >
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-70 disabled:cursor-not-allowed"
                disabled={isSaving}
                onClick={handleSave}
              >
                {isSaving
                  ? t('common.saving') || 'Saving...'
                  : t('common.save') || 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LicensePresetList;
