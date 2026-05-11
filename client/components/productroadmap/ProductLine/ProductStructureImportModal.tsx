import React, { useState } from 'react';
import { X, UploadCloud, Check, FileText } from 'lucide-react';
import { getAuthHeaders } from '../../../utils/auth';
import { useLanguage } from '../../../contexts/useLanguage';
import { api } from '../../../services/api';

interface ProductStructureImportModalProps {
  onClose: () => void;
  productLineId?: string;
  iterationId?: string;
}

const ProductStructureImportModal: React.FC<ProductStructureImportModalProps> = ({ onClose, productLineId, iterationId }) => {
  const { t } = useLanguage();
  const [version, setVersion] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<{ [key: string]: File | null }>({
    menu: null,
    strategy: null,
    feature: null,
    allFeature: null,
    featureGroup: null
  });

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileLabels: { [key: string]: string } = {
    menu: t('license.import.file.menu'),
    strategy: t('license.import.file.strategy'),
    feature: t('license.import.file.feature'),
    allFeature: t('license.import.file.allFeature'),
    featureGroup: t('license.import.file.featureGroup')
  };

  const handleFileChange = (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFiles({ ...files, [key]: e.target.files[0] });
    }
  };

  const readFileContent = (file: File): Promise<any> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const json = JSON.parse(e.target?.result as string);
          resolve(json);
        } catch (err) {
          reject(new Error(`Failed to parse ${file.name}: Invalid JSON`));
        }
      };
      reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
      reader.readAsText(file);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    setError(null);

    try {
      // 1. Validate all files selected
      const missingFiles = Object.keys(fileLabels).filter(k => !files[k]);
      if (missingFiles.length > 0) {
        throw new Error(`${t('license.import.error.missingFiles')}: ${missingFiles.map(k => fileLabels[k]).join(', ')}`);
      }

      // 2. Read all files
      const fileContents: any = {};
      for (const [key, file] of Object.entries(files)) {
        if (file) {
          fileContents[key] = await readFileContent(file);
        }
      }

      // 3. Send to API
      const payload = {
        version,
        description,
        menu_json: fileContents.menu,
        strategy_json: fileContents.strategy,
        feature_json: fileContents.feature,
        all_feature_json: fileContents.allFeature,
        feature_group_json: fileContents.featureGroup
      };

      if (productLineId) {
        await api.importProductLineResourceVersion(productLineId, { ...payload, iteration_id: iterationId });
      } else {
        const response = await fetch('/api/license/resource/import', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(payload)
        });
        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.error || 'Upload failed');
        }
      }

      onClose();
    } catch (err: any) {
      console.error('Import failed:', err);
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-6 border-b border-gray-100">
          <h2 className="text-xl font-semibold text-gray-800">{t('license.import.title')}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={24} />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="grid grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('license.import.version')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder={t('license.import.version.placeholder')}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('license.import.description')}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('license.import.description.placeholder')}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-medium text-gray-700 border-b pb-2">{t('license.import.section.files')}</h3>
            
            {Object.entries(fileLabels).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                <div className="flex items-center gap-3">
                  <FileText className="text-gray-400" size={20} />
                  <div>
                    <p className="text-sm font-medium text-gray-700">{label}</p>
                    {files[key] && (
                      <p className="text-xs text-green-600 flex items-center gap-1">
                        <Check size={12} />
                        {files[key]?.name}
                      </p>
                    )}
                  </div>
                </div>
                <label className="cursor-pointer px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 rounded-md transition-colors">
                  {t('license.import.selectFile')}
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => handleFileChange(key, e)}
                  />
                </label>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
            >
              {t('license.import.cancel')}
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  {t('license.import.uploading')}
                </>
              ) : (
                <>
                  <UploadCloud size={18} />
                  {t('license.import.start')}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProductStructureImportModal;
