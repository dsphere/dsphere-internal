import React, { useMemo, useState } from 'react';
import { CheckCircle, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { api } from '../../../../services/api';

export type AiParsedCertificateItem = {
  id: string;
  file: File;
  sourceFileName: string;
  selected: boolean;
  status: 'success' | 'failed';
  error?: string;
  type: 'SOFTWARE_COPYRIGHT' | 'PATENT';
  name: string;
  ownerEntity: 'DSPHERE' | 'WEBSPHERE' | 'DSPHERE_LIMITED_PARTNERSHIP';
  certifiedDate: string;
  effectiveDate: string;
  certificateNo: string;
  registerNumber: string;
};

interface AiCertificateUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  tt: (key: string, fallback: string) => string;
  ownerEntityOptions: Array<{ id: 'DSPHERE' | 'WEBSPHERE' | 'DSPHERE_LIMITED_PARTNERSHIP'; key: string; fallback: string }>;
  onConfirm: (items: AiParsedCertificateItem[]) => Promise<void>;
}

const toDefaultName = (fileName: string) => String(fileName || '').replace(/\.[^/.]+$/, '').trim();

const AiCertificateUploadModal: React.FC<AiCertificateUploadModalProps> = ({
  isOpen,
  onClose,
  tt,
  ownerEntityOptions,
  onConfirm
}) => {
  const [files, setFiles] = useState<File[]>([]);
  const [parsedItems, setParsedItems] = useState<AiParsedCertificateItem[] | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [progressText, setProgressText] = useState('');
  const [parseType, setParseType] = useState<'SOFTWARE_COPYRIGHT' | 'PATENT'>('SOFTWARE_COPYRIGHT');

  const selectedCount = useMemo(
    () => (parsedItems || []).filter((item) => item.selected).length,
    [parsedItems]
  );

  if (!isOpen) return null;

  const handleClose = () => {
    if (isParsing || isSaving) return;
    setFiles([]);
    setParsedItems(null);
    setError('');
    setProgressText('');
    setParseType('SOFTWARE_COPYRIGHT');
    onClose();
  };

  const handleStartParse = async () => {
    if (files.length === 0) return;
    setError('');
    setIsParsing(true);
    setParsedItems([]);
    try {
      const nextItems: AiParsedCertificateItem[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setProgressText(tt('hr.assetInventory.certificate.ai.batch.progress', 'Parsing {current}/{total}: {name}')
          .replace('{current}', String(i + 1))
          .replace('{total}', String(files.length))
          .replace('{name}', file.name));
        try {
          const result = await api.parseHRSoftwareCopyrightCertificateFile(file, parseType);
          const parsed = result?.parsed || {};
          nextItems.push({
            id: `parsed-${i}-${Date.now()}`,
            file,
            sourceFileName: file.name,
            selected: true,
            status: 'success',
            type: (String(parsed?.type || parseType || 'SOFTWARE_COPYRIGHT') as any),
            name: String(parsed.name || toDefaultName(file.name)),
            ownerEntity: (String(parsed.ownerEntity || 'DSPHERE') as any),
            certifiedDate: String(parsed.certifiedDate || ''),
            effectiveDate: String(parsed.effectiveDate || ''),
            certificateNo: String(parsed.certificateNo || ''),
            registerNumber: String(parsed.registerNumber || '')
          });
        } catch (parseError: any) {
          nextItems.push({
            id: `parsed-${i}-${Date.now()}`,
            file,
            sourceFileName: file.name,
            selected: false,
            status: 'failed',
            error: String(parseError?.message || tt('hr.assetInventory.certificate.ai.parseFailed', 'AI parsing failed')),
            type: parseType,
            name: toDefaultName(file.name),
            ownerEntity: 'DSPHERE',
            certifiedDate: '',
            effectiveDate: '',
            certificateNo: '',
            registerNumber: ''
          });
        }
      }
      setParsedItems(nextItems);
    } finally {
      setIsParsing(false);
      setProgressText('');
    }
  };

  const handleConfirm = async () => {
    if (!parsedItems || parsedItems.length === 0) return;
    setIsSaving(true);
    setError('');
    try {
      await onConfirm(parsedItems);
      handleClose();
    } catch (saveError: any) {
      setError(String(saveError?.message || tt('hr.assetInventory.certificate.ai.batch.saveFailed', 'Failed to save parsed certificates')));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in" onClick={handleClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col animate-scale-in">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50 flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                <Sparkles className="text-white" size={20} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">{tt('hr.assetInventory.certificate.ai.batch.title', 'AI Uploading')}</h2>
                <p className="text-sm text-gray-600">{tt('hr.assetInventory.certificate.ai.batch.subtitle', 'Upload multiple certificate files, parse, confirm, and save')}</p>
              </div>
            </div>
            <button type="button" onClick={handleClose} disabled={isParsing || isSaving} className="p-2 rounded-full hover:bg-white/60 text-gray-500 disabled:opacity-50">
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {!parsedItems && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {tt('hr.field.type', 'Type')}
                    </label>
                    <select
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      value={parseType}
                      onChange={(e) => setParseType(e.target.value as 'SOFTWARE_COPYRIGHT' | 'PATENT')}
                    >
                      <option value="SOFTWARE_COPYRIGHT">{tt('hr.assetInventory.certificate.type.softwareCopyright', 'Software Copyright')}</option>
                      <option value="PATENT">{tt('hr.assetInventory.certificate.type.patent', 'Patent')}</option>
                    </select>
                  </div>
                </div>
                <div className="rounded-xl border-2 border-dashed border-gray-300 p-6 text-center">
                  <input
                    id="ai-certificate-file-input"
                    type="file"
                    accept=".pdf,image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => setFiles(Array.from(e.target.files || []))}
                  />
                  <label htmlFor="ai-certificate-file-input" className="cursor-pointer flex flex-col items-center gap-2">
                    <Upload size={32} className="text-gray-400" />
                    <p className="text-sm text-gray-700">{tt('hr.assetInventory.certificate.ai.batch.selectFiles', 'Select PDF or image files')}</p>
                    <p className="text-xs text-gray-500">{tt('hr.assetInventory.certificate.ai.batch.fileHint', 'Supports multiple files')}</p>
                  </label>
                </div>
                {files.length > 0 && (
                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="text-xs font-medium text-gray-600 mb-2">
                      {tt('hr.assetInventory.certificate.ai.batch.fileCount', 'Selected Files: {count}').replace('{count}', String(files.length))}
                    </p>
                    <div className="space-y-1 max-h-56 overflow-y-auto">
                      {files.map((file, idx) => (
                        <div key={`${file.name}-${idx}`} className="text-sm text-gray-700 truncate">{file.name}</div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {isParsing && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 flex items-center gap-3">
                <Loader2 size={18} className="animate-spin text-blue-600" />
                <div>
                  <p className="text-sm font-medium text-blue-800">{tt('hr.assetInventory.certificate.ai.parsing', 'Parsing...')}</p>
                  <p className="text-xs text-blue-700">{progressText}</p>
                </div>
              </div>
            )}

            {parsedItems && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-green-700">
                  <CheckCircle size={18} />
                  <span className="text-sm font-semibold">
                    {tt('hr.assetInventory.certificate.ai.batch.parsedReady', 'Parsing completed. Confirm the parsed result list before saving.')}
                  </span>
                </div>
                {(parsedItems || []).map((item, idx) => (
                  <div key={item.id} className="rounded-lg border border-gray-200 p-3 bg-white space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          disabled={item.status === 'failed'}
                          onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, selected: e.target.checked } : p)))}
                        />
                        <span className="font-medium text-gray-800">{item.sourceFileName}</span>
                      </label>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${item.status === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {item.status === 'success'
                          ? tt('hr.assetInventory.certificate.ai.batch.parseSuccessTag', 'Parsed')
                          : tt('hr.assetInventory.certificate.ai.batch.parseFailedTag', 'Failed')}
                      </span>
                    </div>
                    {item.status === 'failed' ? (
                      <p className="text-xs text-red-600">{item.error}</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <select
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                          value={item.type}
                          onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, type: e.target.value as 'SOFTWARE_COPYRIGHT' | 'PATENT' } : p)))}
                        >
                          <option value="SOFTWARE_COPYRIGHT">{tt('hr.assetInventory.certificate.type.softwareCopyright', 'Software Copyright')}</option>
                          <option value="PATENT">{tt('hr.assetInventory.certificate.type.patent', 'Patent')}</option>
                        </select>
                        <input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" value={item.name} onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, name: e.target.value } : p)))} placeholder={tt('hr.assetInventory.column.name', 'Name')} />
                        <select className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" value={item.ownerEntity} onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, ownerEntity: e.target.value as any } : p)))}>
                          {ownerEntityOptions.map((opt) => <option key={opt.id} value={opt.id}>{tt(opt.key, opt.fallback)}</option>)}
                        </select>
                        <input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" value={item.certifiedDate} onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, certifiedDate: e.target.value } : p)))} placeholder={tt('hr.assetInventory.certificate.column.certifiedDate', 'Certified Date')} />
                        <input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" value={item.effectiveDate} onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, effectiveDate: e.target.value } : p)))} placeholder={tt('hr.assetInventory.certificate.column.effectiveDate', 'Effective Date')} />
                        <input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" value={item.certificateNo} onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, certificateNo: e.target.value } : p)))} placeholder={tt('hr.assetInventory.certificate.column.certificateNo', 'Certificate Number')} />
                        {item.type === 'SOFTWARE_COPYRIGHT' ? (
                          <input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" value={item.registerNumber} onChange={(e) => setParsedItems((prev) => (prev || []).map((p) => (p.id === item.id ? { ...p, registerNumber: e.target.value } : p)))} placeholder={tt('hr.assetInventory.certificate.column.registerNumber', 'Register Number')} />
                        ) : (
                          <div className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 text-gray-400">
                            {tt('hr.assetInventory.certificate.ai.batch.notApplicable', 'N/A')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {error ? (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
            ) : null}
          </div>

          <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-end gap-3 flex-shrink-0">
            <button type="button" onClick={handleClose} disabled={isParsing || isSaving} className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50">
              {tt('common.cancel', 'Cancel')}
            </button>
            {!parsedItems ? (
              <button
                type="button"
                onClick={handleStartParse}
                disabled={files.length === 0 || isParsing}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors disabled:opacity-50"
              >
                {isParsing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {tt('hr.assetInventory.certificate.ai.batch.startParse', 'Start AI Parsing')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConfirm}
                disabled={selectedCount === 0 || isSaving}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
                {isSaving
                  ? tt('hr.assetInventory.certificate.ai.batch.saving', 'Saving...')
                  : tt('hr.assetInventory.certificate.ai.batch.confirmSave', 'Confirm and Save')}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default AiCertificateUploadModal;
