/**
 * BPM Version History Drawer
 * 
 * Shows version history for a BPM definition with comparison capabilities.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { History, Loader2, CheckCircle2, Download } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import StandardDrawer from '../../../uicontrols/StandardDrawer';
import bpmApi, { BpmDefinition, BpmDefinitionVersion, BpmGraphJson } from '../../../../services/api/bpm';
import { useNotification } from '../../../../contexts/useNotification';

interface BpmVersionHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  definition: BpmDefinition;
  currentGraphJson: BpmGraphJson;
  onLoadVersion: (version: BpmDefinitionVersion) => void;
}

const BpmVersionHistoryDrawer: React.FC<BpmVersionHistoryDrawerProps> = ({
  isOpen,
  onClose,
  definition,
  currentGraphJson,
  onLoadVersion
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(false);
  const [versions, setVersions] = useState<BpmDefinitionVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);

  const loadVersions = useCallback(async () => {
    if (!definition.id) return;
    try {
      setLoading(true);
      const res = await bpmApi.listVersions(definition.id);
      setVersions(res.data || []);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load versions';
      showNotification(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [definition.id, showNotification]);

  useEffect(() => {
    if (isOpen) {
      void loadVersions();
    }
  }, [isOpen, loadVersions]);

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleString();
  };

  const handleLoadVersion = (version: BpmDefinitionVersion) => {
    if (window.confirm(t('bpmDesigner.versions.loadConfirm') || 'Load this version? Unsaved changes will be replaced.')) {
      onLoadVersion(version);
    }
  };

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('bpmDesigner.versions.title') || 'Version History'}
      subtitle={`${definition.flow_key} - ${definition.name}`}
      widthClass="w-full md:max-w-[600px]"
      headerIcon={<History className="text-indigo-600" size={18} />}
      footerRightActions={[
        {
          id: 'close',
          label: t('common.close') || 'Close',
          onClick: onClose,
          variant: 'secondary'
        }
      ]}
    >
      {loading ? (
        <div className="flex items-center justify-center py-12 text-gray-500 gap-2">
          <Loader2 className="animate-spin" size={18} />
          <span>{t('common.loading') || 'Loading...'}</span>
        </div>
      ) : versions.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          <History size={40} className="mx-auto mb-2 opacity-30" />
          <p className="text-sm">{t('bpmDesigner.versions.empty') || 'No published versions yet'}</p>
          <p className="text-xs mt-1">{t('bpmDesigner.versions.emptyHint') || 'Save and publish your flow to create versions'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {versions.map((version) => (
            <div
              key={version.id}
              className={`p-4 rounded-lg border ${
                version.is_active 
                  ? 'border-green-300 bg-green-50' 
                  : selectedVersionId === version.id 
                    ? 'border-indigo-300 bg-indigo-50' 
                    : 'border-gray-200 bg-white hover:bg-gray-50'
              } cursor-pointer transition-colors`}
              onClick={() => setSelectedVersionId(selectedVersionId === version.id ? null : version.id)}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-gray-800">v{version.version}</span>
                    {version.is_active && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-green-200 text-green-800 rounded">
                        <CheckCircle2 size={12} />
                        {t('bpmDesigner.versions.active') || 'Active'}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 text-xs rounded ${
                      version.status === 'PUBLISHED' ? 'bg-blue-100 text-blue-700' :
                      version.status === 'DRAFT' ? 'bg-gray-100 text-gray-700' :
                      version.status === 'DEPRECATED' ? 'bg-amber-100 text-amber-700' :
                      'bg-gray-100 text-gray-500'
                    }`}>
                      {version.status}
                    </span>
                  </div>
                  <div className="text-sm text-gray-600 mt-1">
                    {version.published_by?.name 
                      ? `${t('bpmDesigner.versions.publishedBy') || 'Published by'} ${version.published_by.name}`
                      : (t('bpmDesigner.versions.created') || 'Created')
                    }
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {formatDate(version.published_at || version.created_at)}
                  </div>
                </div>
                
                {version.validation_result && !version.validation_result.valid && (
                  <span className="text-xs text-red-600 bg-red-50 px-2 py-1 rounded">
                    {version.validation_result.errors?.length || 0} errors
                  </span>
                )}
              </div>

              {/* Expanded actions */}
              {selectedVersionId === version.id && (
                <div className="mt-3 pt-3 border-t border-gray-200 flex gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleLoadVersion(version);
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm bg-indigo-600 text-white hover:bg-indigo-700 rounded"
                  >
                    <Download size={14} />
                    {t('bpmDesigner.versions.load') || 'Load'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </StandardDrawer>
  );
};

export default BpmVersionHistoryDrawer;
