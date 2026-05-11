import { useState, useCallback } from 'react';
import { FileText, Award } from 'lucide-react';
import StandardCardList, { StandardCardListTab } from '../../uicontrols/StandardCardList';
import { useLanguage } from '../../../contexts/useLanguage';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import LicenseList, { LicenseListItem } from './LicenseList';
import LicenseEditor from './LicenseEditor';
import LicenseDetailDrawer from './LicenseDetailDrawer';
import LicenseImportModal from './LicenseImportModal';

interface LicenseManagementProps {}

export default function LicenseManagement(_props: LicenseManagementProps) {
  const { t } = useLanguage();
  const { selectedProductLineId } = useDeliveryCenter();
  const [activeTab, setActiveTab] = useState('certificates');
  const [licenseListKey, setLicenseListKey] = useState(0);

  const [editLicense, setEditLicense] = useState<Partial<LicenseListItem> | undefined>(undefined);
  const [editorOpen, setEditorOpen] = useState(false);

  const [detailLicense, setDetailLicense] = useState<LicenseListItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [importOpen, setImportOpen] = useState(false);

  const handleViewDetail = useCallback((license: LicenseListItem) => {
    setDetailLicense(license);
    setDetailOpen(true);
  }, []);

  const handleEdit = useCallback((license: LicenseListItem) => {
    setEditLicense(license);
    setEditorOpen(true);
  }, []);

  const handleCreate = useCallback(() => {
    setEditLicense({});
    setEditorOpen(true);
  }, []);

  const handleEditorClose = useCallback(() => {
    setEditorOpen(false);
    setEditLicense(undefined);
  }, []);

  const handleSaved = useCallback(() => {
    setLicenseListKey(k => k + 1);
    setEditorOpen(false);
    setEditLicense(undefined);
  }, []);

  const handleImported = useCallback(() => {
    setLicenseListKey(k => k + 1);
  }, []);

  const tabs: StandardCardListTab[] = [
    { id: 'certificates', label: t('deliveryCenter.license.tabs.certificates'), icon: <Award size={16} /> },
  ];

  return (
    <>
      <StandardCardList
        title={t('deliveryCenter.license.title')}
        titleIcon={<FileText size={22} className="text-indigo-600" />}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      >
        {activeTab === 'certificates' && (
          <LicenseList
            key={licenseListKey}
            productLineId={selectedProductLineId}
            onViewDetail={handleViewDetail}
            onEdit={handleEdit}
            onCreate={handleCreate}
            onImport={() => setImportOpen(true)}
          />
        )}
      </StandardCardList>

      <LicenseEditor
        isOpen={editorOpen}
        onClose={handleEditorClose}
        initialData={editLicense}
        productLineId={selectedProductLineId}
        onSaved={handleSaved}
      />

      <LicenseDetailDrawer
        open={detailOpen}
        license={detailLicense}
        onClose={() => { setDetailOpen(false); setDetailLicense(null); }}
      />

      <LicenseImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={handleImported}
        productLineId={selectedProductLineId}
      />
    </>
  );
}
