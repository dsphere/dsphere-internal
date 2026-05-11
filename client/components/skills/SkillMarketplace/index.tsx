import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Bot, Download, Link2, Package, Plus, RefreshCw, Upload } from 'lucide-react';
import { useAuth } from '../../../contexts/useAuth';
import { useLanguage } from '../../../contexts/useLanguage';
import { hasApiPermission } from '../../../utils/accessControl';
import { useNotification } from '../../../contexts/useNotification';
import { api } from '../../../services/api';
import StandardMainPage from '../../uicontrols/StandardMainPage';
import StandardCardList, { type StandardCardListTab } from '../../uicontrols/StandardCardList';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import SkillCatalogTable from './components/SkillCatalogTable';
import SkillCreateRequestDrawer from './components/SkillCreateRequestDrawer';
import SkillImportUrlDrawer from './components/SkillImportUrlDrawer';
import SkillMetadataDrawer from './components/SkillMetadataDrawer';
import SkillUploadDrawer from './components/SkillUploadDrawer';
import BindingsTabPanel from './components/BindingsTabPanel';
import InsightsTabPanel from './components/InsightsTabPanel';
import MyInstallsTabPanel from './components/MyInstallsTabPanel';
import SkillRecommendations from './components/SkillRecommendations';
import SyncTabPanel from './components/SyncTabPanel';
import { SkillItem, SkillMetadataFormValues } from './types';

type SkillMarketplaceTabKey = 'browse' | 'my-installs' | 'bindings' | 'insights' | 'sync';

const EMPTY_UPLOAD_FORM: SkillMetadataFormValues = {
  name: '',
  description: '',
  version: '1.0.0',
  tagsText: ''
};

const SkillMarketplacePage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const queryClient = useQueryClient();
  const canEditSkillPackages = hasApiPermission(user, 'SKILL_MARKETPLACE', 'EDIT');
  const canDeleteSkillPackages = hasApiPermission(user, 'SKILL_MARKETPLACE', 'DELETE');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<SkillItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isUploadDrawerOpen, setIsUploadDrawerOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadForm, setUploadForm] = useState<SkillMetadataFormValues>(EMPTY_UPLOAD_FORM);
  const [showCreateDrawer, setShowCreateDrawer] = useState(false);
  const [showImportDrawer, setShowImportDrawer] = useState(false);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '' });
  const [importUrl, setImportUrl] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [installInProgressBySkillId, setInstallInProgressBySkillId] = useState<Record<string, boolean>>({});
  const installInProgressRef = useRef<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<SkillMarketplaceTabKey>('browse');

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // React Query for skills list
  const { data: skillsData, isLoading: loading, refetch: refetchSkills } = useQuery({
    queryKey: ['skillMarketplace', 'skills', debouncedSearch],
    queryFn: async () => {
      const response = await api.getSkillMarketplaceSkills({ search: debouncedSearch || undefined });
      return Array.isArray(response?.data) ? response.data : [];
    },
    select: (data) => data as SkillItem[],
  });

  const skills = skillsData ?? [];

  useEffect(() => {
    if (!selectedSkill?.id) return;
    const inList = skills.find((item) => item.id === selectedSkill.id);
    if (inList) setSelectedSkill((prev) => ({ ...(prev || {} as SkillItem), ...inList }));
  }, [selectedSkill?.id, skills]);

  const resetUpload = useCallback(() => {
    setUploadFile(null);
    setUploadForm(EMPTY_UPLOAD_FORM);
  }, []);

  const closeUploadDrawer = () => {
    if (uploading) return;
    setIsUploadDrawerOpen(false);
    resetUpload();
  };

  const handleUpload = async () => {
    if (!uploadFile) return;
    setUploading(true);
    try {
      await api.uploadSkillMarketplacePackage({
        file: uploadFile,
        name: uploadForm.name || undefined,
        description: uploadForm.description || undefined,
        tags: uploadForm.tagsText || undefined
      });
      setIsUploadDrawerOpen(false);
      resetUpload();
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
      showNotification(t('skill.upload.success') || 'Skill package uploaded', 'success');
    } catch (error) {
      console.error('Failed to upload skill', error);
      showNotification(t('skill.upload.error') || 'Failed to upload skill package', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenSkill = async (skill: SkillItem) => {
    setSelectedSkill(skill);
    try {
      const detail = await api.getSkillMarketplaceSkillById(skill.id);
      setSelectedSkill(detail);
    } catch (error) {
      console.error('Failed to fetch skill metadata', error);
    }
  };

  const handleInstallSkill = async (skill: SkillItem) => {
    if (skill.installed) return;
    if (installInProgressRef.current[skill.id]) return;
    installInProgressRef.current[skill.id] = true;
    setInstallInProgressBySkillId((prev) => ({ ...prev, [skill.id]: true }));
    try {
      await api.installSkillMarketplaceSkill(skill.id);
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'myInstalls'] });
      showNotification(t('skill.install.success') || 'Skill installed', 'success');
    } catch (error) {
      console.error('Failed to install skill', error);
      showNotification(t('skill.install.error') || 'Failed to install skill', 'error');
    } finally {
      setInstallInProgressBySkillId((prev) => {
        const next = { ...prev };
        delete next[skill.id];
        return next;
      });
      delete installInProgressRef.current[skill.id];
    }
  };

  useEffect(() => () => {
    installInProgressRef.current = {};
  }, []);

  useEffect(() => {
    if (!uploadFile || !uploadFile.name.toLowerCase().endsWith('.zip')) return;
    let cancelled = false;
    void (async () => {
      try {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(await uploadFile.arrayBuffer());
        const files = Object.keys(zip.files || {});
        const skillMdName = files.find((name) => /(^|\/)skill\.md$/i.test(name));
        const manifestName = files.find((name) => /(^|\/)(skill-manifest\.json|manifest\.json)$/i.test(name));
        const skillMdText = skillMdName ? (await zip.file(skillMdName)?.async('string')) : '';
        let manifest = null;
        if (manifestName) {
          const manifestText = await zip.file(manifestName)?.async('string');
          if (manifestText) {
            try {
              manifest = JSON.parse(manifestText);
            } catch {
              manifest = null;
            }
          }
        }
        const lines = String(skillMdText || '')
          .split(/\r?\n/)
          .map((line) => line.trim());
        const heading = lines.find((line) => /^#\s+/.test(line));
        const skillNameFromMd = heading ? heading.replace(/^#\s+/, '').trim() : '';
        const paragraphs = String(skillMdText || '')
          .split(/\r?\n\r?\n/g)
          .map((part) => part.replace(/\r?\n/g, ' ').trim())
          .filter(Boolean);
        const descriptionFromMd = paragraphs.find((part) => !part.startsWith('#')) || '';
        if (cancelled) return;
        setUploadForm((prev) => ({
          name: skillNameFromMd || String(manifest?.name || '').trim() || prev.name,
          description: descriptionFromMd || String(manifest?.description || '').trim() || prev.description,
          version: String(manifest?.version || '').trim() || prev.version || '1.0.0',
          tagsText: Array.isArray(manifest?.tags) && manifest.tags.length > 0
            ? manifest.tags.map((item: unknown) => String(item || '').trim()).filter(Boolean).join(', ')
            : prev.tagsText
        }));
      } catch (error) {
        console.error('Failed to parse ZIP metadata', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uploadFile]);

  const handleCreateRequest = async () => {
    setCreateSubmitting(true);
    try {
      const response = await api.createSkillMarketplaceSkillRequest(createForm);
      setShowCreateDrawer(false);
      setCreateForm({ name: '', description: '' });
      showNotification(t('skill.create.queued') || 'Skill creation request queued', 'success');
      const requestId = String(response?.requestId || '').trim();
      if (requestId) {
        for (let i = 0; i < 10; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const statusData = await api.getSkillMarketplaceCreateRequestStatus(requestId);
          if (statusData?.status === 'completed' || statusData?.status === 'failed') break;
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
    } catch (error) {
      console.error('Failed to create skill request', error);
      showNotification(t('skill.create.error') || 'Failed to queue skill request', 'error');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleImportFromUrl = async () => {
    setImportSubmitting(true);
    try {
      await api.importSkillMarketplaceFromUrl({ skillUrl: importUrl });
      setShowImportDrawer(false);
      setImportUrl('');
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
      showNotification(t('skill.import.success') || 'Skill imported successfully', 'success');
    } catch (error) {
      console.error('Failed to import skill URL', error);
      showNotification(t('skill.import.error') || 'Failed to import skill URL', 'error');
    } finally {
      setImportSubmitting(false);
    }
  };

  const handleDeleteSkill = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await api.deleteSkillMarketplaceSkill(deleteId);
      if (selectedSkill?.id === deleteId) setSelectedSkill(null);
      setDeleteId(null);
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'myInstalls'] });
      showNotification(t('skill.delete.success') || 'Skill removed', 'success');
    } catch (error) {
      console.error('Failed to remove skill', error);
      showNotification(t('skill.delete.error') || 'Failed to remove skill', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadSkill = async () => {
    if (!selectedSkill?.id) return;
    setDownloading(true);
    try {
      const result = await api.getSkillMarketplaceSkillDownload(selectedSkill.id);
      const anchor = document.createElement('a');
      anchor.href = result.downloadUrl;
      anchor.download = result.fileName || `${selectedSkill.name || 'skill'}.zip`;
      anchor.target = '_blank';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      console.error('Failed to download skill', error);
      showNotification('Failed to download skill package', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const selectedSkillName = useMemo(() => selectedSkill?.name || 'Skill', [selectedSkill]);

  const headerActions = (
    <div className="flex items-center gap-2">
      {canEditSkillPackages ? (
        <>
          <CardListActionButton label={t('skill.action.create') || 'Create Skill'} icon={<Plus size={16} />} onClick={() => setShowCreateDrawer(true)} />
          <CardListActionButton label={t('skill.action.upload') || 'Upload Skill'} icon={<Upload size={16} />} onClick={() => setIsUploadDrawerOpen(true)} />
        </>
      ) : null}
      <CardListActionButton
        label={t('common.refresh') || 'Refresh'}
        icon={<RefreshCw size={16} />}
        variant="secondary"
        onClick={() => {
          if (activeTab === 'my-installs') {
            void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'myInstalls'] });
            return;
          }
          void refetchSkills();
        }}
      />
    </div>
  );

  const tabs: StandardCardListTab[] = useMemo(() => [
    { id: 'browse', label: t('skill.tab.browse') || 'Browse', icon: <Package size={16} /> },
    { id: 'my-installs', label: t('skill.tab.myInstalls') || 'My Installs', icon: <Download size={16} /> },
    { id: 'bindings', label: t('skill.tab.bindings') || 'Bindings', icon: <Link2 size={16} /> },
    { id: 'insights', label: t('skill.tab.insights') || 'Insights', icon: <BarChart3 size={16} /> },
    { id: 'sync', label: t('skill.tab.sync') || 'Sync', icon: <RefreshCw size={16} /> },
  ], [t]);

  return (
    <StandardMainPage
      pageIcon={<Bot size={24} className="text-blue-600" />}
      title={t('skill.marketplace.title') || 'Skill Marketplace'}
      subtitle={t('skill.marketplace.subtitle') || 'Manage skill catalog and runtime installs.'}
      middleClassName="min-h-[600px] flex flex-col"
    >
      <StandardCardList
        title={t('skill.catalog.title') || 'Skill Catalog'}
        subtitle={t('skill.catalog.subtitle') || 'Search and manage skills available to your CLI environment.'}
        titleIcon={<Bot size={18} className="text-indigo-600" />}
        searchPlaceholder={t('skill.search.placeholder') || 'Search Skills'}
        searchValue={search}
        onSearchChange={setSearch}
        onSearchClear={search ? () => setSearch('') : undefined}
        headerActions={headerActions}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={(tabId) => setActiveTab(tabId as SkillMarketplaceTabKey)}
      >
        {activeTab === 'browse' && (
          <>
            <SkillRecommendations />
            <SkillCatalogTable
              loading={loading}
              skills={skills}
              installInProgressBySkillId={installInProgressBySkillId}
              onInstall={(skill) => { void handleInstallSkill(skill); }}
              onOpenSkill={(skill) => { void handleOpenSkill(skill); }}
            />
          </>
        )}
        {activeTab === 'my-installs' && <MyInstallsTabPanel onOpenSkill={handleOpenSkill} />}
        {activeTab === 'bindings' && <BindingsTabPanel />}
        {activeTab === 'insights' && <InsightsTabPanel />}
        {activeTab === 'sync' && <SyncTabPanel />}
      </StandardCardList>
      <SkillMetadataDrawer skill={selectedSkill} canDeleteSkillPackages={canDeleteSkillPackages} deleting={deleting} downloading={downloading} onClose={() => setSelectedSkill(null)} onDelete={() => setDeleteId(selectedSkill?.id || null)} onDownload={() => void handleDownloadSkill()} />
      <SkillUploadDrawer isOpen={isUploadDrawerOpen} uploading={uploading} uploadFile={uploadFile} uploadForm={uploadForm} onClose={closeUploadDrawer} onUpload={() => void handleUpload()} onFileChange={setUploadFile} onFormChange={setUploadForm} />
      <SkillCreateRequestDrawer isOpen={showCreateDrawer} form={createForm} submitting={createSubmitting} onClose={() => setShowCreateDrawer(false)} onChange={setCreateForm} onSubmit={() => void handleCreateRequest()} />
      <SkillImportUrlDrawer isOpen={showImportDrawer} skillUrl={importUrl} importing={importSubmitting} onClose={() => setShowImportDrawer(false)} onChangeUrl={setImportUrl} onSubmit={() => void handleImportFromUrl()} />
      <ConfirmDialog isOpen={Boolean(deleteId)} title={`${t('common.delete') || 'Delete'} ${selectedSkillName}`} message={t('skill.delete.confirm') || 'This will remove the skill package and uninstall it for all users. Continue?'} onCancel={() => setDeleteId(null)} onConfirm={() => void handleDeleteSkill()} variant="danger" />
    </StandardMainPage>
  );
};

export default SkillMarketplacePage;
