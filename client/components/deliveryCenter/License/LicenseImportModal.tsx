import { useState, useRef } from 'react';
import { UploadCloud, X, FileText, Loader2 } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';

interface LicenseImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
  productLineId: string | null;
}

export default function LicenseImportModal({ open, onClose, onImported, productLineId }: LicenseImportModalProps) {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [txtContent, setTxtContent] = useState('');
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<any[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setTxtContent(text);
      parsePreview(text);
    } catch {
      showNotification(t('deliveryCenter.license.importFailed'), 'error');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const parsePreview = (text: string) => {
    try {
      const lines = text.split('\n').filter(l => l.trim());
      const items: any[] = [];
      let current: any = {};
      for (const line of lines) {
        if (line.includes(':')) {
          const [key, ...valueParts] = line.split(':');
          const value = valueParts.join(':').trim();
          const k = key.trim().toLowerCase();
          if (k.includes('customer') || k.includes('客户')) current.customer_name = value;
          else if (k.includes('contract') || k.includes('合同')) current.contract_no = value;
          else if (k.includes('valid') || k.includes('有效期')) {
            if (k.includes('from') || k.includes('开始')) current.valid_from = value;
            else current.valid_until = value;
          }
          else if (k.includes('max') || k.includes('最大')) {
            if (k.includes('user') || k.includes('用户')) current.max_users = parseInt(value, 10);
            else if (k.includes('org') || k.includes('组织')) current.max_orgs = parseInt(value, 10);
          }
        }
        if (line.trim() === '' || line.startsWith('---')) {
          if (Object.keys(current).length > 0) {
            items.push(current);
            current = {};
          }
        }
      }
      if (Object.keys(current).length > 0) items.push(current);
      setPreview(items.length > 0 ? items : null);
    } catch {
      setPreview(null);
    }
  };

  const handleImport = async () => {
    if (!txtContent.trim() || !productLineId) return;
    setImporting(true);
    try {
      await deliveryCenterApi.importLicenseTxt(txtContent, productLineId);
      showNotification(t('deliveryCenter.license.importSuccess'), 'success');
      setTxtContent('');
      setPreview(null);
      onImported();
      onClose();
    } catch (e) {
      console.error('Failed to import license txt:', e);
      showNotification(t('deliveryCenter.license.importFailed'), 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleClose = () => {
    setTxtContent('');
    setPreview(null);
    onClose();
  };

  return (
    <StandardDrawer
      isOpen={open}
      onClose={handleClose}
      title={t('deliveryCenter.license.importTxtTitle')}
      widthClass="max-w-2xl"
      footerRightActions={[
        {
          id: 'import',
          label: importing ? t('common.saving') : t('deliveryCenter.license.import'),
          onClick: handleImport,
          disabled: importing || !txtContent.trim(),
          variant: 'primary'
        }
      ]}
    >
      <div className="space-y-4">
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.text"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 px-4 py-6 border-2 border-dashed border-gray-300 rounded-lg text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors"
          >
            <UploadCloud size={24} />
            <span className="text-sm">{t('deliveryCenter.license.selectTxtFile')}</span>
          </button>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('deliveryCenter.license.pasteContent')}
          </label>
          <textarea
            value={txtContent}
            onChange={(e) => { setTxtContent(e.target.value); parsePreview(e.target.value); }}
            className="w-full h-48 px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
            placeholder={`customer: Example Corp\ncontract: CN-2026-001\nvalid_from: 2026-01-01\nvalid_until: 2027-01-01\nmax_users: 100\n---\ncustomer: Another Corp\n...`}
          />
        </div>

        {preview && preview.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-2">
              <FileText size={16} className="text-green-500" />
              <span className="text-sm font-medium text-gray-700">
                {t('deliveryCenter.license.previewCount')} {preview.length}
              </span>
            </div>
            <div className="bg-gray-50 rounded-lg border border-gray-200 p-3 max-h-[200px] overflow-y-auto">
              {preview.map((item, idx) => (
                <div key={idx} className="text-xs text-gray-600 mb-2 pb-2 border-b border-gray-200 last:border-b-0">
                  <span className="font-medium">{item.customer_name || `Item ${idx + 1}`}</span>
                  {item.contract_no && <span className="ml-2 text-gray-400">({item.contract_no})</span>}
                  {item.valid_until && <span className="ml-2 text-gray-400">→ {item.valid_until}</span>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </StandardDrawer>
  );
}
