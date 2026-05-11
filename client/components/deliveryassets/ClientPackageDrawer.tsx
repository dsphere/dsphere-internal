import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Save, Package, Upload, CheckCircle, FileIcon, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { ClientPackage } from './ClientPackageList';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingItem: ClientPackage | null;
}

const EMPTY_FORM = {
  asset_type: 'Client' as 'Client' | 'Extension',
  asset_name: '',
  category: '',
  version: '',
  gitlab_branch: '',
  file_url: '',
  file_name: '',
  file_size: 0,
  changelog: '',
  status: 'Active' as 'Active' | 'Deprecated',
};

const ClientPackageDrawer: React.FC<Props> = ({ isOpen, onClose, onSaved, editingItem }) => {
  const { t } = useLanguage();
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (editingItem) {
        setForm({
          asset_type: editingItem.asset_type,
          asset_name: editingItem.asset_name || '',
          category: editingItem.category || '',
          version: editingItem.version || '',
          gitlab_branch: editingItem.gitlab_branch || '',
          file_url: editingItem.file_url || '',
          file_name: editingItem.file_name || '',
          file_size: editingItem.file_size || 0,
          changelog: editingItem.changelog || '',
          status: editingItem.status || 'Active',
        });
      } else {
        setForm({ ...EMPTY_FORM });
      }
      setUploadProgress('');
    }
  }, [isOpen, editingItem]);

  const handleFileUpload = useCallback(async (file: File) => {
    setUploading(true);
    setUploadProgress(t('deliveryAssets.clients.form.uploading'));
    try {
      const result = await api.uploadFile(file, 'client-packages');
      setForm(prev => ({
        ...prev,
        file_url: result.filePath || result.url,
        file_name: result.fileName || file.name,
        file_size: result.fileSize || file.size,
      }));
      setUploadProgress(t('deliveryAssets.clients.form.uploaded'));
    } catch (err) {
      console.error('Upload failed:', err);
      setUploadProgress('Upload failed');
    } finally {
      setUploading(false);
    }
  }, [t]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFileUpload(file);
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileUpload(file);
  }, [handleFileUpload]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleClearFile = () => {
    setForm(prev => ({ ...prev, file_url: '', file_name: '', file_size: 0 }));
    setUploadProgress('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSave = async () => {
    if (!form.asset_type || !form.asset_name || !form.version || !form.file_url) return;
    setSaving(true);
    try {
      const payload = {
        asset_type: form.asset_type,
        asset_name: form.asset_name,
        category: form.category || null,
        version: form.version,
        gitlab_branch: form.gitlab_branch || null,
        file_url: form.file_url,
        file_name: form.file_name || null,
        file_size: form.file_size || null,
        changelog: form.changelog || null,
        status: form.status,
      };

      if (editingItem) {
        await api.updateClientPackage(editingItem.id, payload);
        reportUsage('DELIVERY_ASSETS', 'edit');
      } else {
        await api.createClientPackage(payload);
        reportUsage('DELIVERY_ASSETS', 'create');
      }
      onSaved();
    } catch (err) {
      console.error('Failed to save client package:', err);
    } finally {
      setSaving(false);
    }
  };

  const isEditing = !!editingItem;
  const labelClass = 'block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2';
  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-sm';
  const canSave = form.asset_type && form.asset_name && form.version && form.file_url && !uploading;

  const formatSize = (bytes: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t('deliveryAssets.clients.editTitle') : t('deliveryAssets.clients.createTitle')}
      subtitle={t('deliveryAssets.clients.subtitle')}
      headerIcon={<Package size={18} />}
      footerRightActions={[
        { id: 'cancel', label: t('common.cancel') || 'Cancel', onClick: onClose, variant: 'secondary' },
        {
          id: 'save',
          label: saving ? '...' : (t('common.save') || 'Save'),
          icon: <Save size={16} />,
          onClick: handleSave,
          disabled: saving || !canSave,
          variant: 'primary',
        },
      ]}
    >
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
        {/* Asset Type */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.clients.form.assetType')} <span className="text-red-500">*</span>
          </label>
          <select
            value={form.asset_type}
            onChange={e => setForm(prev => ({ ...prev, asset_type: e.target.value as 'Client' | 'Extension' }))}
            className={inputClass}
          >
            <option value="Client">{t('deliveryAssets.clients.type.client')}</option>
            <option value="Extension">{t('deliveryAssets.clients.type.extension')}</option>
          </select>
        </div>

        {/* Asset Name */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.clients.form.assetName')} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={form.asset_name}
            onChange={e => setForm(prev => ({ ...prev, asset_name: e.target.value }))}
            placeholder="e.g. Windows Main Program"
            className={inputClass}
          />
        </div>

        {/* Category */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.clients.form.category')}</label>
          <input
            type="text"
            value={form.category}
            onChange={e => setForm(prev => ({ ...prev, category: e.target.value }))}
            placeholder={t('deliveryAssets.clients.categoryHint')}
            className={inputClass}
          />
        </div>

        {/* Version */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.clients.form.version')} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={form.version}
            onChange={e => setForm(prev => ({ ...prev, version: e.target.value }))}
            placeholder="e.g. v1.0.0"
            className={inputClass}
          />
        </div>

        {/* Gitlab Branch */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.clients.form.gitlabBranch')}</label>
          <input
            type="text"
            value={form.gitlab_branch}
            onChange={e => setForm(prev => ({ ...prev, gitlab_branch: e.target.value }))}
            placeholder="e.g. release/v1.0.0"
            className={inputClass}
          />
        </div>

        {/* File Upload */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.clients.form.file')} <span className="text-red-500">*</span>
          </label>

          {form.file_url ? (
            <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-lg">
              <CheckCircle size={20} className="text-green-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <FileIcon size={14} className="text-gray-500 shrink-0" />
                  <span className="text-sm font-medium text-gray-800 truncate">{form.file_name || 'File'}</span>
                </div>
                {form.file_size > 0 && (
                  <span className="text-xs text-gray-500">{formatSize(form.file_size)}</span>
                )}
              </div>
              <button
                type="button"
                onClick={handleClearFile}
                className="text-xs text-blue-600 hover:text-blue-800 font-medium whitespace-nowrap"
              >
                {t('deliveryAssets.clients.form.reupload')}
              </button>
              <button
                type="button"
                onClick={handleClearFile}
                className="p-1 text-gray-400 hover:text-red-500 rounded"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onClick={() => fileInputRef.current?.click()}
              className={`flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
                uploading ? 'border-blue-300 bg-blue-50' : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'
              }`}
            >
              {uploading ? (
                <>
                  <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mb-2" />
                  <span className="text-sm text-blue-600">{uploadProgress}</span>
                </>
              ) : (
                <>
                  <Upload size={24} className="text-gray-400 mb-2" />
                  <span className="text-sm text-gray-500">{t('deliveryAssets.clients.form.uploadHint')}</span>
                </>
              )}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Status */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.clients.form.status')}</label>
          <select
            value={form.status}
            onChange={e => setForm(prev => ({ ...prev, status: e.target.value as 'Active' | 'Deprecated' }))}
            className={inputClass}
          >
            <option value="Active">{t('deliveryAssets.clients.status.active')}</option>
            <option value="Deprecated">{t('deliveryAssets.clients.status.deprecated')}</option>
          </select>
        </div>

        {/* Changelog */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.clients.form.changelog')}</label>
          <textarea
            value={form.changelog}
            onChange={e => setForm(prev => ({ ...prev, changelog: e.target.value }))}
            rows={5}
            className={`${inputClass} resize-none`}
          />
        </div>
      </div>
    </StandardDrawer>
  );
};

export default ClientPackageDrawer;
