import React, { useEffect, useState } from 'react';
import { Award, FileJson, Sparkles, Search, Plus, Upload, RefreshCw, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import ProductStructureVersionList from '../productroadmap/ProductLine/ProductStructureVersionList';
import LicenseList, { LicenseListItem } from './LicenseList';
import LicenseEditor from './LicenseEditor';
import LicenseImportModal from './LicenseImportModal';
import LicensePresetList, { LicensePresetItem } from './LicensePresetList';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';

interface LicenseManagementProps {
  onViewResourceDetail?: (id: string) => void;
}

const LicenseManagement: React.FC<LicenseManagementProps> = ({ onViewResourceDetail }) => {
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'certificates';
  
  const [licenses, setLicenses] = useState<LicenseListItem[]>([]);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingLicense, setEditingLicense] = useState<LicenseListItem | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [extendMode, setExtendMode] = useState(false);
  const [showDeleteVerify, setShowDeleteVerify] = useState(false);
  const [licenseToDelete, setLicenseToDelete] = useState<LicenseListItem | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isVerifyingDelete, setIsVerifyingDelete] = useState(false);
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
  const [selectedPresetIdForNew, setSelectedPresetIdForNew] = useState('');
  const [presetsForNew, setPresetsForNew] = useState<LicensePresetItem[]>([]);
  const [isLoadingPresetsForNew, setIsLoadingPresetsForNew] = useState(false);
  const [editingPreset, setEditingPreset] = useState<LicensePresetItem | null>(null);
  const [certificateSearch, setCertificateSearch] = useState('');
  const [resourceReloadToken, setResourceReloadToken] = useState(0);
  const [resourceImportTriggerToken, setResourceImportTriggerToken] = useState(0);
  const [presetReloadToken, setPresetReloadToken] = useState(0);

  const setActiveTab = (tab: string) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('tab', tab);
      return newParams;
    }, { replace: true });
  };

  const loadLicenses = async () => {
    try {
      const data = await api.getLicenses();
      setLicenses((data || []) as LicenseListItem[]);
    } catch (error) {
      console.error('Failed to load licenses:', error);
      showNotification(t('common.loadFailed') || 'Failed to load licenses', 'error');
    }
  };

  useEffect(() => {
    if (activeTab === 'certificates') {
      loadLicenses();
    }
  }, [activeTab]);

  const handleCreateCertificate = () => {
    setEditingLicense(null);
    setExtendMode(false);
    setEditingPreset(null);
    setIsEditorOpen(true);
  };

  const handleCreateFromPreset = async () => {
    try {
      setIsPresetModalOpen(true);
      setIsLoadingPresetsForNew(true);
      const data = await api.getLicensePresets();
      setPresetsForNew(data || []);
    } catch (error) {
      console.error('Failed to load license presets for quick create:', error);
      showNotification(t('common.loadFailed') || 'Failed to load presets', 'error');
      setPresetsForNew([]);
    } finally {
      setIsLoadingPresetsForNew(false);
    }
  };

  const filteredLicenses = licenses.filter((license) => {
    const q = certificateSearch.trim().toLowerCase();
    const matchesSearch = !q || [
      license.customerName,
      license.resourceVersion,
      license.type,
      String(license.maxUsers ?? ''),
      String(license.maxOrgs ?? '')
    ].some((value) => String(value || '').toLowerCase().includes(q));
    return matchesSearch;
  });

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col">
        <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
          <div className="flex flex-col lg:flex-row gap-4 lg:justify-between lg:items-center">
            <div>
              <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <Award className="text-indigo-600" size={24} />
                {t('sidebar.license')}
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                {t('license.management.subtitle') || 'Manage certificates, resources, and reusable presets in one place.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 lg:justify-end">
            {activeTab === 'certificates' && (
              <>
                <div className="relative w-full sm:w-auto sm:min-w-[260px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    type="text"
                    value={certificateSearch}
                    onChange={(e) => setCertificateSearch(e.target.value)}
                    placeholder={t('license.list.searchPlaceholder')}
                    className="w-full pl-10 pr-10 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  />
                  {certificateSearch && (
                    <button
                      type="button"
                      onClick={() => setCertificateSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      title={t('common.clear') || 'Clear'}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCreateCertificate}
                  className="inline-flex items-center justify-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                >
                  <Plus size={18} />
                  {t('license.list.create')}
                </button>
                <button
                  type="button"
                  onClick={handleCreateFromPreset}
                  className="inline-flex items-center justify-center gap-2 bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors font-medium whitespace-nowrap"
                >
                  <Sparkles size={18} />
                  {t('license.list.createFromPreset') || 'From Preset'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 border border-gray-200 bg-white text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                >
                  <Upload size={18} />
                  {t('license.list.importCertificate')}
                </button>
              </>
            )}
            {activeTab === 'resources' && (
              <>
                <button
                  type="button"
                  onClick={() => setResourceReloadToken((v) => v + 1)}
                  className="inline-flex items-center justify-center gap-2 border border-gray-200 bg-white text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                >
                  <RefreshCw size={18} />
                  {t('common.refresh') || 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={() => setResourceImportTriggerToken((v) => v + 1)}
                  className="inline-flex items-center justify-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                >
                  <Upload size={18} />
                  {t('license.resourceList.importNew')}
                </button>
              </>
            )}
            {activeTab === 'presets' && (
              <>
                <button
                  type="button"
                  onClick={() => setPresetReloadToken((v) => v + 1)}
                  className="inline-flex items-center justify-center gap-2 border border-gray-200 bg-white text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                >
                  <RefreshCw size={18} />
                  {t('common.refresh') || 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingLicense(null);
                    setExtendMode(false);
                    setEditingPreset(null);
                    setIsEditorOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-2 bg-amber-500 text-white px-4 py-2 rounded-lg hover:bg-amber-600 transition-colors font-medium whitespace-nowrap"
                >
                  <Plus size={18} />
                  {t('license.preset.create') || 'New Preset'}
                </button>
              </>
            )}
            </div>
          </div>
        </div>
        <div className="border-b border-gray-200 bg-white px-5">
          <div className="flex gap-6">
            <button
              onClick={() => setActiveTab('certificates')}
              className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === 'certificates'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <div className="flex items-center gap-2">
                <Award size={16} />
                {t('license.management.tabs.certificates')}
                <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 text-xs rounded-full">
                  {licenses.length}
                </span>
              </div>
            </button>
            <button
              onClick={() => setActiveTab('resources')}
              className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === 'resources'
                  ? 'border-purple-600 text-purple-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <div className="flex items-center gap-2">
                <FileJson size={16} />
                {t('license.management.tabs.resources')}
              </div>
            </button>
            <button
              onClick={() => setActiveTab('presets')}
              className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === 'presets'
                  ? 'border-amber-500 text-amber-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-amber-500" />
                {t('license.management.tabs.presets') || 'Presets'}
              </div>
            </button>
          </div>
        </div>
        {activeTab === 'certificates' && certificateSearch.trim() && (
          <div className="px-5 py-2 bg-indigo-50 border-b border-indigo-100">
            <p className="text-sm text-indigo-700">
              {filteredLicenses.length === 0
                ? (t('license.list.noSearchResults') || 'No certificates matched your search.')
                : (t('license.list.searchResults')?.replace('{count}', String(filteredLicenses.length))
                  || `Found ${filteredLicenses.length} certificates`)}
            </p>
          </div>
        )}
        <div className="flex-1 bg-white">
          {activeTab === 'certificates' && (
            <LicenseList
              licenses={filteredLicenses}
              onRowClick={(license) => {
                setEditingLicense(license);
                setExtendMode(false);
                setEditingPreset(null);
                setIsEditorOpen(true);
              }}
              onCopy={(license) => {
                setEditingLicense({
                  ...license,
                  id: '',
                });
                setExtendMode(false);
                setEditingPreset(null);
                setIsEditorOpen(true);
              }}
              onExtend={(license) => {
                setEditingLicense(license);
                setExtendMode(true);
                setEditingPreset(null);
                setIsEditorOpen(true);
              }}
              onDelete={(license) => {
                setLicenseToDelete(license);
                setVerificationCode('');
                setShowDeleteVerify(true);
              }}
              onDownload={async (license) => {
                try {
                  const beginStr = (license.validFrom || '').replace(/-/g, '') || '00000000';
                  const endStr = (license.validUntil || '').replace(/-/g, '') || '00000000';
                  const safeName = String(license.customerName || 'license').replace(/[\\/:*?"<>|]/g, '_');
                  const filename = `${safeName}_v${license.resourceVersion}_${beginStr}-${endStr}.txt`;
                  await api.downloadLicenseTxt(license.id, filename);
                } catch (error) {
                  console.error('Failed to download license file:', error);
                  showNotification(t('common.loadFailed') || 'Failed to download license', 'error');
                }
              }}
            />
          )}
          {activeTab === 'resources' && (
            <ProductStructureVersionList
              onViewDetail={onViewResourceDetail}
              reloadToken={resourceReloadToken}
              importTriggerToken={resourceImportTriggerToken}
            />
          )}
          {activeTab === 'presets' && (
            <LicensePresetList
              onEditPreset={(preset) => {
                setEditingLicense(null);
                setExtendMode(false);
                setEditingPreset(preset);
                setIsEditorOpen(true);
              }}
              reloadToken={presetReloadToken}
            />
          )}
        </div>
        {activeTab === 'certificates' && (
          <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between items-center">
            <span>
              {(t('license.list.showing')?.replace('{count}', String(filteredLicenses.length)))
                || `Showing ${filteredLicenses.length} certificates`}
            </span>
            <span>
              {(t('license.list.total')?.replace('{total}', String(licenses.length)))
                || `Total: ${licenses.length}`}
            </span>
          </div>
        )}
      </div>

      <LicenseEditor
        isOpen={isEditorOpen}
        onClose={() => {
          setIsEditorOpen(false);
          setEditingPreset(null);
        }}
        initialData={editingLicense ? {
          id: editingLicense.id,
          resourceVersionId: editingLicense.resourceVersionId,
          version: editingLicense.resourceVersion,
          customerName: editingLicense.customerName,
          type: editingLicense.type,
          validFrom: editingLicense.validFrom,
          validUntil: editingLicense.validUntil,
          maxUsers: editingLicense.maxUsers,
          maxOrgs: editingLicense.maxOrgs,
          configJson: editingLicense.configJson,
          licenseKey: editingLicense.licenseKey,
        } : editingPreset ? {
          version: editingPreset.resourceVersion,
          resourceVersionId: editingPreset.resourceVersionId,
          configJson: editingPreset.configJson,
        } : (() => {
          const preset = presetsForNew.find((p) => p.id === selectedPresetIdForNew);
          if (!preset) return undefined;
          return {
            version: preset.resourceVersion,
            resourceVersionId: preset.resourceVersionId,
            configJson: preset.configJson,
          } as any;
        })()}
        extendMode={extendMode}
        initialPresetId={editingPreset?.id}
        onSaved={async () => {
          await loadLicenses();
        }}
      />

      <LicenseImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImported={async () => {
          setIsImportModalOpen(false);
          await loadLicenses();
        }}
      />

      {isPresetModalOpen && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">
                {t('license.list.createFromPreset') || 'New from preset'}
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                {t('license.preset.descriptionQuickCreate') || 'Select a preset, then fill customer information in the editor.'}
              </p>
            </div>
            <div className="p-6 space-y-4">
              {isLoadingPresetsForNew ? (
                <div className="text-sm text-gray-500">Loading presets...</div>
              ) : presetsForNew.length === 0 ? (
                <div className="text-sm text-gray-500">
                  {t('license.preset.empty') || 'No presets available yet. Please create one in the editor first.'}
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('license.preset.label')}
                  </label>
                  <select
                    value={selectedPresetIdForNew}
                    onChange={(e) => setSelectedPresetIdForNew(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                  >
                    <option value="">{t('license.preset.placeholder')}</option>
                    {presetsForNew.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.resourceVersion})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsPresetModalOpen(false);
                  setSelectedPresetIdForNew('');
                }}
                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!selectedPresetIdForNew || presetsForNew.length === 0}
                onClick={() => {
                  if (!selectedPresetIdForNew) return;
                  setIsPresetModalOpen(false);
                  setEditingLicense(null);
                  setExtendMode(false);
                  setIsEditorOpen(true);
                }}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t('license.preset.apply') || 'Apply preset'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteVerify && licenseToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full mx-4 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">
                {t('license.delete.verificationTitle') || 'Verify License Deletion'}
              </h3>
              <p className="text-sm text-red-600 mt-1">
                {t('license.delete.verificationWarning') || 'This action cannot be undone. Please verify your identity.'}
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="text-sm text-gray-600">
                {t('license.delete.verificationMessage') || 'To confirm deletion of license'}{' '}
                <b>{licenseToDelete.customerName}</b>,{' '}
                {t('license.delete.enterCode') || 'please enter the verification code sent to'}{' '}
                <b>{user?.email}</b>.
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={t('verification.codePlaceholder') || '000000'}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!user?.email) {
                      showNotification('User email not found', 'error');
                      return;
                    }
                    try {
                      setIsSendingCode(true);
                      await api.sendActionCode(user.email, `许可证删除 / License Deletion: ${licenseToDelete.customerName}`);
                      showNotification(t('verification.codeSent') || 'Verification code sent!', 'success');
                    } catch (e) {
                      console.error('Failed to send verification code', e);
                      showNotification(t('verification.sendFailed') || 'Failed to send verification code', 'error');
                    } finally {
                      setIsSendingCode(false);
                    }
                  }}
                  disabled={isSendingCode}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSendingCode
                    ? (t('verification.sending') || 'Sending...')
                    : (t('verification.sendCode') || 'Send Code')}
                </button>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteVerify(false);
                  setLicenseToDelete(null);
                  setVerificationCode('');
                }}
                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                disabled={isVerifyingDelete}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!verificationCode || !user?.email || !licenseToDelete) return;
                  try {
                    setIsVerifyingDelete(true);
                    await api.verifyActionCode(user.email, verificationCode);
                    await api.deleteLicense(licenseToDelete.id);
                    await loadLicenses();
                    showNotification(t('dialog.confirmDelete.title') || 'Deleted successfully', 'success');
                    setShowDeleteVerify(false);
                    setLicenseToDelete(null);
                    setVerificationCode('');
                  } catch (e) {
                    console.error('Verification or deletion failed', e);
                    showNotification(
                      t('verification.error') || 'Invalid verification code or deletion failed',
                      'error'
                    );
                  } finally {
                    setIsVerifyingDelete(false);
                  }
                }}
                disabled={!verificationCode || verificationCode.length !== 6 || isVerifyingDelete}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isVerifyingDelete
                  ? (t('verification.verifying') || 'Verifying...')
                  : (t('verification.confirmDelete') || 'Verify & Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LicenseManagement;
