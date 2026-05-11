import React, { useState, useEffect, useMemo } from 'react';
import { Trash2, FileJson, CircleCheck, Zap } from 'lucide-react';
import ProductStructureImportModal from './ProductStructureImportModal';
import ProductStructureDetail from './ProductStructureDetail';
import { getAuthHeaders } from '../../../utils/auth';
import { useLanguage } from '../../../contexts/useLanguage';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import { useDialog } from '../../../hooks/useDialog';
import { api } from '../../../services/api';
import { getPrivateAvatarProxyUrl } from '../../../utils/avatar';
import { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';

interface ResourceVersion {
  id: string;
  version: string;
  description: string;
  created_by: string;
  created_at: string;
  status?: string;
  synced_to_baseline?: boolean;
  is_active?: boolean;
}

interface ProductStructureVersionListProps {
  onViewDetail?: (id: string) => void;
  /** After a version is deleted (e.g. parent clears inline detail selection). */
  onVersionDeleted?: (id: string) => void;
  /** After a version is activated (e.g. parent may refresh related state). */
  onVersionActivated?: (id: string) => void;
  /** Hide row hover delete (e.g. QA modules read-only list). */
  hideDeleteAction?: boolean;
  reloadToken?: number;
  importTriggerToken?: number;
  productLineId?: string;
  iterationId?: string;
}

const ProductStructureVersionList: React.FC<ProductStructureVersionListProps> = ({
  onViewDetail,
  onVersionDeleted,
  onVersionActivated,
  hideDeleteAction = false,
  reloadToken,
  importTriggerToken,
  productLineId,
  iterationId,
}) => {
  const { t } = useLanguage();
  const { dialogConfig, showDialog, closeDialog, showSuccess, showApiError } = useDialog();
  const [showImportModal, setShowImportModal] = useState(false);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [versions, setVersions] = useState<ResourceVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [creatorLookup, setCreatorLookup] = useState<Record<string, { avatarUrl?: string | null }>>({});

  const showActivateAction = Boolean(productLineId) && !hideDeleteAction;

  const fetchVersions = async () => {
    setLoading(true);
    try {
      if (productLineId) {
        const data = await api.getProductLineResourceVersions(productLineId, { iterationId });
        setVersions(data || []);
      } else {
        const response = await fetch('/api/license/resource/list', {
          headers: getAuthHeaders(),
        });
        if (response.ok) {
          const data = await response.json();
          setVersions(data);
        }
      }
    } catch (error) {
      console.error('Failed to fetch versions:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVersions();
  }, [reloadToken, productLineId, iterationId]);

  useEffect(() => {
    if (!importTriggerToken) return;
    setShowImportModal(true);
  }, [importTriggerToken]);

  const creatorsKey = useMemo(
    () =>
      [...new Set(versions.map((v) => (v.created_by || '').trim()).filter(Boolean))]
        .sort()
        .join('\u0001'),
    [versions],
  );

  useEffect(() => {
    if (!creatorsKey) {
      setCreatorLookup({});
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const members = await api.getCustomerDirectoryMembers();
        if (cancelled) return;
        const next: Record<string, { avatarUrl?: string | null }> = {};
        for (const m of members || []) {
          const k = String(m.name || '').trim().toLowerCase();
          if (k && next[k] == null) {
            next[k] = { avatarUrl: m.avatarUrl ?? undefined };
          }
        }
        setCreatorLookup(next);
      } catch {
        if (!cancelled) setCreatorLookup({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [creatorsKey]);

  const doDelete = async (id: string) => {
    try {
      await fetch(`/api/license/resource/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      onVersionDeleted?.(id);
      fetchVersions();
    } catch (error) {
      console.error('Failed to delete version:', error);
    }
  };

  const handleDelete = (id: string) => {
    showDialog(
      t('license.resourceList.deleteTitle') || t('common.delete') || 'Delete resource version',
      t('license.resourceList.confirmDelete'),
      'danger',
      () => doDelete(id),
      t('common.delete') || 'Delete',
    );
  };

  const doActivate = async (id: string) => {
    if (!productLineId) return;
    try {
      await api.activateProductLineResourceVersion(productLineId, id);
      showSuccess(
        t('license.resourceList.activateSuccess'),
        t('license.resourceList.activateTitle'),
      );
      onVersionActivated?.(id);
      fetchVersions();
    } catch (err) {
      showApiError(err, 'Failed to activate version');
    }
  };

  const handleActivate = (id: string) => {
    showDialog(
      t('license.resourceList.activateTitle'),
      t('license.resourceList.activateConfirm'),
      'warning',
      () => doActivate(id),
      t('license.resourceList.action.activate'),
    );
  };

  const openDetail = (id: string) => {
    if (onViewDetail) onViewDetail(id);
    else setSelectedVersionId(id);
  };

  return (
    <div className="h-full min-h-[400px] flex flex-col">
      <div className={`${STANDARD_CARD_LIST_STYLES.listWrapper} flex-1 min-h-0`}>
        {loading ? (
          <div className={`${STANDARD_CARD_LIST_STYLES.listCell} py-10 text-center text-gray-500`}>
            {t('license.resourceList.loading')}
          </div>
        ) : versions.length === 0 ? (
          <div className={`${STANDARD_CARD_LIST_STYLES.listCell} py-12 text-center text-gray-500`}>
            {t('license.resourceList.empty')}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('license.resourceList.header.version')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('license.resourceList.header.description')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('license.resourceList.header.importTime')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('license.resourceList.header.importBy')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('license.resourceList.header.active')}</th>
                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('license.resourceList.header.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {versions.map((version) => {
                const byLabel = (version.created_by || '').trim();
                const byKey = byLabel.toLowerCase();
                const avatarUrl = byKey ? creatorLookup[byKey]?.avatarUrl : undefined;
                return (
                  <tr
                    key={version.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openDetail(version.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openDetail(version.id);
                      }
                    }}
                    className={`${STANDARD_CARD_LIST_STYLES.listRow} hover:bg-indigo-50/30 transition-colors group relative cursor-pointer`}
                  >
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap`}>
                      <div className="flex items-center gap-2">
                        <FileJson size={18} className="text-indigo-500 shrink-0" aria-hidden />
                        {version.synced_to_baseline === false && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200">
                            未回流
                          </span>
                        )}
                        <span className="font-medium text-gray-900">{version.version}</span>
                      </div>
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600`}>{version.description}</td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-600`}>
                      {new Date(version.created_at).toLocaleString()}
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                      <div className="flex items-center gap-2 min-w-0 max-w-[220px]">
                        <div className="h-7 w-7 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center overflow-hidden shrink-0 text-[10px] font-semibold text-gray-500">
                          {avatarUrl ? (
                            <img
                              src={getPrivateAvatarProxyUrl(avatarUrl) || avatarUrl}
                              alt=""
                              className="h-full w-full object-cover"
                              loading="lazy"
                              decoding="async"
                            />
                          ) : (
                            <span>{byLabel ? byLabel.charAt(0).toUpperCase() : '?'}</span>
                          )}
                        </div>
                        <span className="truncate">{byLabel || '-'}</span>
                      </div>
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700`}>
                      {version.is_active ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                          <CircleCheck size={14} className="shrink-0" aria-hidden />
                          {t('license.resourceList.status.activeVersion')}
                        </span>
                      ) : (
                        <span className="text-gray-400 text-sm">{t('license.resourceList.status.inactiveDash')}</span>
                      )}
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} whitespace-nowrap text-sm text-gray-700 relative`}>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                        {t('license.resourceList.status.available')}
                      </span>
                      {!hideDeleteAction && (
                        <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-white via-white to-transparent pl-12">
                          {showActivateAction && !version.is_active && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleActivate(version.id);
                              }}
                              className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-blue-600 bg-blue-50 border border-blue-200 hover:bg-blue-100 shadow-sm`}
                              title={t('license.resourceList.action.activate')}
                              aria-label={t('license.resourceList.action.activate')}
                            >
                              <Zap size={14} className="shrink-0" aria-hidden />
                              {t('license.resourceList.action.activate')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(version.id);
                            }}
                            className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-red-600 bg-red-50 border border-red-200 hover:bg-red-100 shadow-sm`}
                            title={t('common.delete') || 'Delete'}
                          >
                            <Trash2 size={14} className="shrink-0" aria-hidden />
                            {t('common.delete') || 'Delete'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {showImportModal && (
        <ProductStructureImportModal
          productLineId={productLineId}
          iterationId={iterationId}
          onClose={() => {
            setShowImportModal(false);
            fetchVersions();
          }}
        />
      )}

      {selectedVersionId && !onViewDetail && (
        <ProductStructureDetail versionId={selectedVersionId} onClose={() => setSelectedVersionId(null)} />
      )}
      <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
    </div>
  );
};

export default ProductStructureVersionList;
