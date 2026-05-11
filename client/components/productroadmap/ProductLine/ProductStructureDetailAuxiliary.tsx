import React from 'react';
import { Save } from 'lucide-react';
import { normalizeFeatureJsonForStructuredView } from './ProductStructureDataUtils';

type TranslateFn = (key: string) => string;

interface ProductStructureFeatureFallbackViewProps {
  activeTab: string;
  raw: unknown;
  t: TranslateFn;
}

interface ProductStructureSaveVersionModalProps {
  isOpen: boolean;
  isSaving: boolean;
  showOverwriteConfirm: boolean;
  saveVersionInput: string;
  saveError: string | null;
  t: TranslateFn;
  onClose: () => void;
  onVersionInputChange: (value: string) => void;
  onConfirmSave: (overwrite: boolean) => void;
  onCancelOverwrite: () => void;
}

const toCellText = (value: unknown): string => {
  if (value == null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

export function ProductStructureFeatureFallbackView({
  activeTab,
  raw,
  t,
}: ProductStructureFeatureFallbackViewProps) {
  // Feature tab: array / JSON string / wrapped or map keyed by configCode
  if (activeTab === 'feature') {
    if (raw == null || raw === '') {
      return <div className="text-gray-500 p-4">{t('license.detail.noData')}</div>;
    }
    const featureRows = normalizeFeatureJsonForStructuredView(raw);
    if (featureRows.length === 0) {
      return <div className="text-gray-500 p-4">{t('license.detail.noData')}</div>;
    }
    if (typeof featureRows[0] === 'string') {
      return (
        <div className="flex flex-wrap gap-2 p-4">
          {(featureRows as string[]).map((item: string, idx: number) => (
            <span key={idx} className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm border border-blue-100">
              {item}
            </span>
          ))}
        </div>
      );
    }
    if (typeof featureRows[0] === 'object' && featureRows[0] !== null) {
      const rows = featureRows as Array<Record<string, unknown>>;
      const columns = Object.keys(rows[0]).slice(0, 6);
      return (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-16">#</th>
                {columns.map((col) => (
                  <th key={col} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {rows.map((item, idx: number) => (
                <tr key={idx} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{idx + 1}</td>
                  {columns.map((col) => (
                    <td key={col} className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate">
                      {toCellText(item[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    return <div className="p-4 text-gray-700">{String(featureRows[0])}</div>;
  }

  if (raw == null || raw === '') {
    return <div className="text-gray-500 p-4">{t('license.detail.noData')}</div>;
  }

  // Helper to render arrays of strings (like featureGroup)
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'string') {
    return (
      <div className="flex flex-wrap gap-2 p-4">
        {(raw as string[]).map((item: string, idx: number) => (
          <span key={idx} className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm border border-blue-100">
            {item}
          </span>
        ))}
      </div>
    );
  }

  // Helper to render arrays of objects (like allFeature)
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'object' && raw[0] !== null) {
    const rows = raw as Array<Record<string, unknown>>;
    const columns = Object.keys(rows[0]).slice(0, 6);
    return (
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-16">#</th>
              {columns.map((col) => (
                <th key={col} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {rows.map((item, idx: number) => (
              <tr key={idx} className="hover:bg-gray-50">
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{idx + 1}</td>
                {columns.map((col) => (
                  <td key={col} className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate">
                    {toCellText(item[col])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Helper to render simple objects
  if (typeof raw === 'object' && raw !== null) {
    return (
      <div className="p-4">
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <tbody className="divide-y divide-gray-200">
              {Object.entries(raw).map(([key, value], idx) => (
                <tr key={key} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 w-1/4">{key}</td>
                  <td className="px-6 py-4 text-sm text-gray-500 break-all">
                    {typeof value === 'object' && value !== null ? (
                      <pre className="text-xs">{JSON.stringify(value, null, 2)}</pre>
                    ) : (
                      String(value)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Fallback for primitives
  return <div className="p-4 text-gray-700">{String(raw)}</div>;
}

export function ProductStructureSaveVersionModal({
  isOpen,
  isSaving,
  showOverwriteConfirm,
  saveVersionInput,
  saveError,
  t,
  onClose,
  onVersionInputChange,
  onConfirmSave,
  onCancelOverwrite,
}: ProductStructureSaveVersionModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100] p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl p-6 max-w-md w-full" onClick={(event) => event.stopPropagation()}>
        <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('license.detail.saveVersionTitle') || 'Save resource version'}</h3>
        {!showOverwriteConfirm ? (
          <>
            <p className="text-sm text-gray-500 mb-4">{t('license.detail.saveVersionHint') || 'Enter version number to confirm save.'}</p>
            <input
              type="text"
              value={saveVersionInput}
              onChange={(event) => onVersionInputChange(event.target.value)}
              placeholder={t('license.detail.versionPlaceholder') || 'e.g. 5.8.0'}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {saveError && <p className="text-sm text-red-600 mt-2">{saveError}</p>}
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" onClick={onClose} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => onConfirmSave(false)}
                disabled={isSaving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isSaving ? <span className="animate-spin">...</span> : <Save size={16} />}
                {isSaving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
              {t('license.detail.overwriteWarning') || 'This version number already exists. Saving will overwrite that version.'}
              <br />
              <span className="font-medium">{saveVersionInput}</span>
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" onClick={onCancelOverwrite} disabled={isSaving} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => onConfirmSave(true)}
                disabled={isSaving}
                className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isSaving ? <span className="animate-spin">...</span> : <Save size={16} />}
                {isSaving ? (t('common.saving') || 'Saving...') : (t('license.detail.confirmOverwriteSave') || 'Confirm overwrite and save')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
