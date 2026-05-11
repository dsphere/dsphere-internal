import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../../contexts/useLanguage';
import { api } from '../../../services/api';
import { ProductLine, ReleaseHistory } from '../../../types';
import { Plus, Loader2, Package, Link as LinkIcon, History, Calendar } from 'lucide-react';
import { useNotification } from '../../../contexts/useNotification';
import ProductLineDetail from './ProductLineDetail';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';

interface ProductLineSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const ProductLineSettingsModal: React.FC<ProductLineSettingsModalProps> = ({ isOpen, onClose }) => {
  const { t: rawT } = useLanguage();
  const t = (key: string) => {
    const value = rawT(key);
    if (value && value !== key) return value;
    const tail = key.split('.').pop() || key;
    return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
  };
    const { showNotification } = useNotification();
    const [searchParams, setSearchParams] = useSearchParams();
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [releases, setReleases] = useState<ReleaseHistory[]>([]);
    const [loading, setLoading] = useState(false);
    const [detailLineSnapshot, setDetailLineSnapshot] = useState<ProductLine | null>(null);
    const [detailLineFull, setDetailLineFull] = useState<ProductLine | null>(null);
    const [detailLineLoading, setDetailLineLoading] = useState(false);
    const productLinesRef = useRef<ProductLine[]>([]);
    productLinesRef.current = productLines;

    // View State
    const view = (searchParams.get('settingsView') as 'LIST' | 'DETAIL') || 'LIST';
    const editingLineId = searchParams.get('productLineId');
    const settingsTab: 'PRODUCT_LINES' = 'PRODUCT_LINES';

    const editingLine = useMemo(() => {
        return productLines.find(p => p.id === editingLineId) || null;
    }, [productLines, editingLineId]);

    useEffect(() => {
        if (view !== 'DETAIL') {
            setDetailLineSnapshot(null);
            return;
        }
        if (editingLine) {
            setDetailLineSnapshot(editingLine);
        }
    }, [view, editingLine]);

    useEffect(() => {
        if (!isOpen || view !== 'DETAIL') {
            setDetailLineFull(null);
            setDetailLineLoading(false);
            return;
        }
        const plId = String(editingLineId || '').trim();
        if (!plId) {
            setDetailLineFull(null);
            setDetailLineLoading(false);
            return;
        }
        let cancelled = false;
        setDetailLineLoading(true);
        setDetailLineFull(null);
        (async () => {
            try {
                const full = await api.getProductLineById(plId);
                if (!cancelled) {
                    setDetailLineFull(full);
                }
            } catch (error) {
                console.error('Failed to load product line detail', error);
                if (!cancelled) {
                    showNotification(t('roadmap.settings.loadError'), 'error');
                    const fallback = productLinesRef.current.find((p) => p.id === plId) || null;
                    setDetailLineFull(fallback);
                }
            } finally {
                if (!cancelled) {
                    setDetailLineLoading(false);
                }
            }
        })();
        return () => {
            cancelled = true;
        };
        // Only re-fetch when modal/detail identity changes — not `productLines` (list refresh) or
        // unstable context callbacks (`showNotification`, `t`), which caused infinite reload loops.
    }, [isOpen, view, editingLineId]);

    useEffect(() => {
        if (isOpen) {
            loadListData();
        }
    }, [isOpen]);

    const loadListData = async (options?: { silent?: boolean }) => {
        if (!options?.silent) {
            setLoading(true);
        }
        try {
            const [lines, releaseRows] = await Promise.all([
                api.getProductLines(),
                api.getReleaseHistory()
            ]);
            setProductLines(lines);
            setReleases(releaseRows || []);
        } catch (error) {
            console.error('Failed to load product lines', error);
            showNotification(t('roadmap.settings.loadError'), 'error');
        } finally {
            if (!options?.silent) {
                setLoading(false);
            }
        }
    };

    const handleAddNew = () => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('settingsView', 'DETAIL');
            newParams.delete('productLineId');
            return newParams;
        }, { replace: true });
    };

    const handleEdit = (line: ProductLine) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('settingsView', 'DETAIL');
            newParams.set('productLineId', line.id);
            return newParams;
        }, { replace: true });
    };

    const handleBackToCheck = () => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('settingsView', 'LIST');
            newParams.delete('productLineId');
            return newParams;
        }, { replace: true });
        loadListData();
    };

    if (!isOpen) return null;

    if (view === 'DETAIL') {
        if (editingLineId && detailLineLoading && !detailLineFull) {
            return (
                <div className="flex flex-col items-center justify-center min-h-[320px] gap-3 text-gray-500">
                    <Loader2 className="w-10 h-10 animate-spin text-blue-600" />
                    <p className="text-sm">{t('roadmap.loading')}</p>
                </div>
            );
        }
        const resolvedDetailLine = editingLineId
            ? (detailLineFull ?? editingLine ?? detailLineSnapshot)
            : null;
        return (
            <ProductLineDetail
                productLine={resolvedDetailLine}
                onBack={handleBackToCheck}
                onSave={() => loadListData({ silent: true })}
            />
        );
    }

    return (
        <div className="h-full">
            <StandardCardList
                title={t('roadmap.settings.title')}
                titleIcon={<Package className="text-blue-600" size={24} />}
                headerActions={(
                    <button
                        onClick={handleAddNew}
                        className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                    >
                        <Plus size={18} />
                        <span className="hidden sm:inline">{t('roadmap.settings.addProductLine')}</span>
                    </button>
                )}
            >
                <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                    {settingsTab === 'PRODUCT_LINES' ? (
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.settings.tableName')}</th>
                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('roadmap.settings.tableSourceProjectName')}</th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.settings.tableWebsite')}</th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.settings.tableDesc')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-20 text-center text-gray-500">
                                            <div className="flex flex-col items-center justify-center">
                                                <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mb-3"></div>
                                                <p>{t('roadmap.loading')}</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : productLines.length === 0 ? (
                                    <tr className="animate-fade-in">
                                        <td colSpan={4} className="px-6 py-16 text-center text-gray-500">
                                            <div className="flex flex-col items-center gap-3">
                                                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-1">
                                                    <Package size={32} className="text-gray-300" />
                                                </div>
                                                <p className="font-medium text-lg">{t('roadmap.settings.noProductLines')}</p>
                                                <p className="text-sm text-gray-400">{t('roadmap.settings.getStarted')}</p>
                                                <button
                                                    onClick={handleAddNew}
                                                    className="mt-4 px-4 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium"
                                                >
                                                    {t('roadmap.settings.addProductLine')}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    productLines.map(line => (
                                        <tr key={line.id} className="hover:bg-blue-50/30 transition-colors group cursor-pointer relative" onClick={() => handleEdit(line)}>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    {line.logo_url ? (
                                                        <img
                                                            src={line.logo_url}
                                                            alt={`${line.name} logo`}
                                                            className="h-8 w-auto object-contain shrink-0"
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = 'none';
                                                            }}
                                                        />
                                                    ) : null}
                                                    <div className="font-semibold text-gray-800 whitespace-nowrap">{line.name}</div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">
                                                {line.git_repo || <span className="text-xs text-gray-400">-</span>}
                                            </td>
                                            <td className="px-6 py-4">
                                                {line.website ? (
                                                    <a
                                                        href={line.website}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="text-blue-600 hover:text-blue-800 hover:underline text-sm flex items-center gap-1 max-w-xs truncate"
                                                        title={line.website}
                                                    >
                                                        <LinkIcon size={14} />
                                                        {line.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                                                    </a>
                                                ) : (
                                                    <span className="text-xs text-gray-400">-</span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">
                                                <p className="text-sm text-gray-600 line-clamp-2 max-w-2xl">
                                                    {line.description?.replace(/<[^>]*>?/gm, '') || t('roadmap.common.emptyValue')}
                                                </p>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    ) : (
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.release.date')}</th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.release.version')}</th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.release.product')}</th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.release.manager')}</th>
                                    <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('roadmap.release.notes')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={5} className="px-6 py-20 text-center text-gray-500">
                                            <div className="flex flex-col items-center justify-center">
                                                <div className="w-8 h-8 border-4 border-purple-200 border-t-purple-600 rounded-full animate-spin mb-3"></div>
                                                <p>{t('roadmap.loading')}</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : releases.length === 0 ? (
                                    <tr className="animate-fade-in">
                                        <td colSpan={5} className="px-6 py-16 text-center text-gray-500">
                                            <div className="flex flex-col items-center gap-3">
                                                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-1">
                                                    <History size={32} className="text-gray-300" />
                                                </div>
                                                <p className="font-medium text-lg">{t('roadmap.release.noReleases')}</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    releases.map((release) => (
                                        <tr key={release.id} className="hover:bg-purple-50/30 transition-colors">
                                            <td className="px-6 py-4 text-sm text-gray-600 whitespace-nowrap">
                                                <div className="flex items-center gap-2">
                                                    <Calendar size={14} className="text-gray-400" />
                                                    {release.release_date ? new Date(release.release_date).toLocaleDateString() : '-'}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                                                    {release.version || '-'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                <span className="font-semibold">{release.product_name || '-'}</span>
                                                {release.module_name ? <span className="text-gray-500"> / {release.module_name}</span> : null}
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                <UserNameAvatar name={release.manager_name || '-'} avatarSize={22} />
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-600">
                                                <p className="line-clamp-2 max-w-2xl">{release.release_notes || '-'}</p>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    )}
                </div>

                <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-400 flex justify-between items-center">
                    <span>
                        {settingsTab === 'PRODUCT_LINES'
                            ? (t('roadmap.showing')?.replace('{count}', String(productLines.length)) || `Showing ${productLines.length} product lines`)
                            : (t('roadmap.release.showing')?.replace('{count}', String(releases.length)) || `Showing ${releases.length} releases`)}
                    </span>
                </div>
            </StandardCardList>

        </div>
    );
};

export default ProductLineSettingsModal;
