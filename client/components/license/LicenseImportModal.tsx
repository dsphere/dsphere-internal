import React, { useState, useRef } from 'react';
import { X, UploadCloud, FileText } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';

interface LicenseImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: () => void;
}

const LicenseImportModal: React.FC<LicenseImportModalProps> = ({ isOpen, onClose, onImported }) => {
  const { t } = useLanguage();
  const [file, setFile] = useState<File | null>(null);
  const [content, setContent] = useState<string>('');
  const [result, setResult] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetState = () => {
    setFile(null);
    setContent('');
    setResult(null);
    setError(null);
    setLoading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    setError(null);
    setResult(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = (event.target?.result || '') as string;
      setContent(text);
    };
    reader.readAsText(selectedFile);
  };

  const handleImport = async () => {
    if (!content) {
      setError(t('license.certificateImport.error.invalidFile'));
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const data = await api.importLicenseFromTxt(content, file?.name);
      setResult(data);
      resetState();
      if (onImported) {
        onImported();
      } else {
        onClose();
      }
    } catch (e: any) {
      setError(e.message || t('license.certificateImport.error.invalidFile'));
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const parsed = result?.result;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-6 border-b border-gray-100">
          <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
            <UploadCloud size={20} className="text-blue-600" />
            {t('license.certificateImport.title')}
          </h2>
          <button onClick={handleClose} className="text-gray-400 hover:text-gray-600">
            <X size={24} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <p className="text-sm text-gray-600">
            {t('license.certificateImport.description')}
          </p>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">
              {error}
            </div>
          )}

          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-dashed border-gray-300">
              <div className="flex items-center gap-3">
                <FileText className="text-gray-400" size={20} />
                <div>
                  <p className="text-sm font-medium text-gray-700">
                    {t('license.certificateImport.selectFile')}
                  </p>
                  {file && (
                    <p className="text-xs text-green-600">
                      {file.name}
                    </p>
                  )}
                </div>
              </div>
              <label className="cursor-pointer px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 rounded-md transition-colors">
                {t('license.import.selectFile')}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </label>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                {t('license.certificateImport.close')}
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={loading || !content}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading && (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                <span>{t('license.import.start')}</span>
              </button>
            </div>
          </div>

          {parsed && (
            <div className="mt-4 space-y-3">
              <h3 className="text-sm font-medium text-gray-700">
                {t('license.certificateImport.parsedInfo')}
              </h3>
              <div className="text-sm text-gray-700 space-y-1">
                <p>
                  <span className="font-medium">{t('license.certificateImport.rowKey')}:</span>{' '}
                  {result.rowKey}
                </p>
                <p>
                  <span className="font-medium">{t('license.certificateImport.version')}:</span>{' '}
                  {parsed.version}
                </p>
                {parsed.begin && parsed.end && (
                  <p>
                    <span className="font-medium">{t('license.certificateImport.validity')}:</span>{' '}
                    {parsed.begin} ~ {parsed.end}
                  </p>
                )}
                {parsed.maxCount != null && (
                  <p>
                    <span className="font-medium">{t('license.certificateImport.maxUsers')}:</span>{' '}
                    {parsed.maxCount}
                  </p>
                )}
              </div>

              {parsed.json && (
                <div className="mt-2">
                  <p className="text-xs font-medium text-gray-500 mb-1">
                    {t('license.certificateImport.rawJson')}
                  </p>
                  <pre className="text-xs bg-gray-900 text-green-100 rounded-lg p-3 max-h-64 overflow-auto">
                    {parsed.json}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LicenseImportModal;
