/**
 * BPM Validation Panel
 * 
 * Displays validation results for the current flow definition.
 */

import React from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { BpmValidationResult } from '../../../../services/api/bpm';

interface BpmValidationPanelProps {
  validation: BpmValidationResult | null;
}

const BpmValidationPanel: React.FC<BpmValidationPanelProps> = ({ validation }) => {
  const { t } = useLanguage();
  
  if (!validation) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-gray-500">
        <Info size={32} className="mb-2 opacity-50" />
        <p className="text-sm">{t('bpmDesigner.validation.noData') || 'No validation data yet'}</p>
        <p className="text-xs mt-1">{t('bpmDesigner.validation.noDataHint') || 'Add nodes to your flow to see validation'}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className={`flex items-center gap-2 p-3 rounded-lg ${
        validation.valid ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'
      }`}>
        {validation.valid ? (
          <CheckCircle2 size={20} className="flex-shrink-0" />
        ) : (
          <XCircle size={20} className="flex-shrink-0" />
        )}
        <span className="text-sm font-medium">
          {validation.valid
            ? (t('bpmDesigner.validation.valid') || 'Flow definition is valid')
            : (t('bpmDesigner.validation.invalid') || 'Flow definition has errors')
          }
        </span>
      </div>

      {/* Errors */}
      {validation.errors.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-red-700 uppercase tracking-wider">
            {t('bpmDesigner.validation.errors') || 'Errors'} ({validation.errors.length})
          </div>
          <ul className="space-y-2">
            {validation.errors.map((error, index) => (
              <li
                key={index}
                className="flex items-start gap-2 p-2 bg-red-50 rounded text-sm text-red-700"
              >
                <XCircle size={16} className="flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Warnings */}
      {validation.warnings.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-amber-700 uppercase tracking-wider">
            {t('bpmDesigner.validation.warnings') || 'Warnings'} ({validation.warnings.length})
          </div>
          <ul className="space-y-2">
            {validation.warnings.map((warning, index) => (
              <li
                key={index}
                className="flex items-start gap-2 p-2 bg-amber-50 rounded text-sm text-amber-700"
              >
                <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* All clear */}
      {validation.valid && validation.errors.length === 0 && validation.warnings.length === 0 && (
        <div className="text-center py-4 text-gray-500">
          <CheckCircle2 size={40} className="mx-auto mb-2 text-green-500 opacity-50" />
          <p className="text-sm">{t('bpmDesigner.validation.allClear') || 'All checks passed'}</p>
        </div>
      )}
    </div>
  );
};

export default BpmValidationPanel;
