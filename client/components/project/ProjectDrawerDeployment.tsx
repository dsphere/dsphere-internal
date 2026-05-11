import React, { useState, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { Users, X, Server, Plus, Pencil, Trash2, ListChecks, Eye, Download } from 'lucide-react';
import { api, ProjectDeliveryFunctionList, DeliveryFunctionListPreview } from '../../services/api';
import { DeploymentHistory } from '../../types';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ProjectDrawerDeliveryFunctionList from './ProjectDrawerDeliveryFunctionList';

interface ProjectDrawerDeploymentProps {
    projectId: string;
}

/** Flatten menu tree to rows [level1, level2, level3, description]. */
function flattenMenuToRows(menus: Record<string, { name?: string; uid?: string; children?: any[] }> | null): [string, string, string, string][] {
    if (!menus || typeof menus !== 'object') return [];
    const rows: [string, string, string, string][] = [];
    function walk(items: any[], path: string[], pathDesc: string[]) {
        if (!items || items.length === 0) {
            if (path.length > 0) rows.push([path[0] ?? '', path[1] ?? '', path[2] ?? '', pathDesc[pathDesc.length - 1] ?? '']);
            return;
        }
        items.forEach((item) => {
            const name = item?.name ?? item?.uid ?? '';
            const desc = item?.description != null ? String(item.description) : '';
            const nextPath = path.length < 3 ? [...path.slice(0, path.length), name] : [...path.slice(0, 2), name];
            const nextDesc = pathDesc.length < 3 ? [...pathDesc.slice(0, pathDesc.length), desc] : [...pathDesc.slice(0, 2), desc];
            const children = Array.isArray(item?.children) ? item.children : [];
            if (children.length === 0) {
                rows.push([nextPath[0] ?? '', nextPath[1] ?? '', nextPath[2] ?? '', nextDesc[nextDesc.length - 1] ?? '']);
            } else {
                walk(children, nextPath, nextDesc);
            }
        });
    }
    Object.entries(menus).forEach(([, root]) => {
        const name = root?.name ?? root?.uid ?? '';
        const children = root?.children ?? [];
        if (children.length === 0) rows.push([name, '', '', '']);
        else walk(children, [name], ['']);
    });
    return rows;
}

/** Flatten strategy tree to rows [strategyType, strategyItemName, description]. */
function flattenStrategyToRows(strategies: Array<{ name?: string; code?: string; children?: any[] }> | null): [string, string, string][] {
    if (!strategies || !Array.isArray(strategies)) return [];
    const rows: [string, string, string][] = [];
    strategies.forEach((group) => {
        const name1 = group?.name ?? group?.code ?? '';
        const children = group?.children ?? [];
        if (children.length === 0) {
            rows.push([name1, '', '']);
        } else {
            children.forEach((c: any) => {
                const name2 = c?.name ?? c?.code ?? '';
                const desc = c?.description != null ? String(c.description) : '';
                rows.push([name1, name2, desc]);
            });
        }
    });
    return rows;
}

/** Compute rowSpan for col1 and col2: same consecutive values merge. Returns [{ col1Span, col2Span }]. */
function computeMergeSpans(rows: Array<[string, string, ...unknown[]]>): { col1Span: number; col2Span: number }[] {
    const n = rows.length;
    const result: { col1Span: number; col2Span: number }[] = [];
    for (let i = 0; i < n; i++) {
        let col1Span = 0;
        let col2Span = 0;
        if (i === 0 || rows[i][0] !== rows[i - 1][0]) {
            let j = i;
            while (j < n && rows[j][0] === rows[i][0]) j++;
            col1Span = j - i;
        }
        if (i === 0 || rows[i][1] !== rows[i - 1][1] || rows[i][0] !== rows[i - 1][0]) {
            let j = i;
            while (j < n && rows[j][1] === rows[i][1] && rows[j][0] === rows[i][0]) j++;
            col2Span = j - i;
        }
        result.push({ col1Span, col2Span });
    }
    return result;
}

/** Build Excel merge ranges for col0 and col1 from merge spans. rowOffset: first data row index. */
function spansToExcelMerges(
    spans: { col1Span: number; col2Span: number }[],
    rowOffset: number
): Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> {
    const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
    spans.forEach((sp, i) => {
        const r = rowOffset + i;
        if (sp.col1Span > 1) merges.push({ s: { r, c: 0 }, e: { r: r + sp.col1Span - 1, c: 0 } });
        if (sp.col2Span > 1) merges.push({ s: { r, c: 1 }, e: { r: r + sp.col2Span - 1, c: 1 } });
    });
    return merges;
}

const ProjectDrawerDeployment: React.FC<ProjectDrawerDeploymentProps> = ({ projectId }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [records, setRecords] = useState<DeploymentHistory[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedRecord, setSelectedRecord] = useState<DeploymentHistory | null>(null);
    const [deliveryFunctionLists, setDeliveryFunctionLists] = useState<ProjectDeliveryFunctionList[]>([]);
    const [loadingLists, setLoadingLists] = useState(false);
    const [deliveryListDrawerOpen, setDeliveryListDrawerOpen] = useState(false);
    const [editingDeliveryList, setEditingDeliveryList] = useState<ProjectDeliveryFunctionList | null>(null);
    const [deleteListId, setDeleteListId] = useState<number | null>(null);
    const [deletingListId, setDeletingListId] = useState<number | null>(null);
    const [previewList, setPreviewList] = useState<ProjectDeliveryFunctionList | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewData, setPreviewData] = useState<DeliveryFunctionListPreview | null>(null);

    const deploymentId = searchParams.get('deploymentId');

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) next.delete(key);
                else next.set(key, value);
            });
            return next;
        }, { replace: true });
    };

    useEffect(() => {
        loadRecords();
    }, [projectId]);

    useEffect(() => {
        if (!deploymentId) return;
        const found = records.find((item) => String(item.id) === String(deploymentId));
        if (found) setSelectedRecord(found);
    }, [deploymentId, records]);

    useEffect(() => {
        if (!selectedRecord) return;
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        const previousOverflow = document.body.style.overflow;
        const previousPaddingRight = document.body.style.paddingRight;

        document.body.style.overflow = 'hidden';
        if (scrollbarWidth > 0) {
            document.body.style.paddingRight = `${scrollbarWidth}px`;
        }

        return () => {
            document.body.style.overflow = previousOverflow;
            document.body.style.paddingRight = previousPaddingRight;
        };
    }, [selectedRecord]);

    const loadRecords = async () => {
        try {
            setLoading(true);
            const data = await api.getDeploymentHistories();
            const related = (data || []).filter((item) => item.salesProjectId === projectId);
            setRecords(related);
        } catch (error) {
            console.error('Failed to load deployment records:', error);
        } finally {
            setLoading(false);
        }
    };

    const loadDeliveryFunctionLists = useCallback(async () => {
        if (!projectId) return;
        try {
            setLoadingLists(true);
            const list = await api.getProjectDeliveryFunctionLists(projectId);
            setDeliveryFunctionLists(list || []);
        } catch (e) {
            console.error('Failed to load delivery function lists:', e);
            showNotification(t('project.deliveryFunctionList.loadListsError') || 'Failed to load lists', 'error');
        } finally {
            setLoadingLists(false);
        }
    }, [projectId, showNotification]);

    useEffect(() => {
        loadDeliveryFunctionLists();
    }, [loadDeliveryFunctionLists]);

    useEffect(() => {
        if (searchParams.get('deliveryListAction') !== 'new') return;
        setEditingDeliveryList(null);
        setDeliveryListDrawerOpen(true);
        updateParams({ deliveryListAction: null });
    }, [searchParams]);

    const handleAddDeliveryList = () => {
        setEditingDeliveryList(null);
        setDeliveryListDrawerOpen(true);
    };

    const handleEditDeliveryList = (list: ProjectDeliveryFunctionList) => {
        setEditingDeliveryList(list);
        setDeliveryListDrawerOpen(true);
    };

    const handleOpenPreview = async (list: ProjectDeliveryFunctionList) => {
        if (!projectId) return;
        setPreviewList(list);
        setPreviewLoading(true);
        setPreviewData(null);
        try {
            const data = await api.getProjectDeliveryFunctionListPreview(projectId, list.id);
            setPreviewData(data);
        } catch (e) {
            console.error('Preview delivery function list:', e);
            showNotification(t('project.deliveryFunctionList.previewError') || 'Failed to load preview', 'error');
        } finally {
            setPreviewLoading(false);
        }
    };

    const handleDeleteDeliveryListConfirm = async (id: number) => {
        try {
            setDeletingListId(id);
            await api.deleteProjectDeliveryFunctionList(projectId, id);
            showNotification(t('project.deliveryFunctionList.deleteSuccess') || 'Deleted. Email sent to you.', 'success');
            setDeleteListId(null);
            loadDeliveryFunctionLists();
        } catch (e: any) {
            const msg = e?.data?.error ?? e?.message;
            showNotification(msg || t('project.deliveryFunctionList.deleteError') || 'Delete failed', 'error');
        } finally {
            setDeletingListId(null);
        }
    };

    const envLabel = (env: string) => (env === 'Dsphere_Cloud' ? 'Dsphere Cloud' : 'Customer IDC');
    const statusLabel = (status?: string) => {
        if (status === 'Completed') return t('status.Completed') || 'Completed';
        if (status === 'Canceled') return t('status.Canceled') || 'Canceled';
        return t('status.InProgress') || 'In Progress';
    };
    const statusTagClass = (status?: string) => {
        if (status === 'Completed') return 'bg-green-100 text-green-700 border-green-200';
        if (status === 'Canceled') return 'bg-red-100 text-red-700 border-red-200';
        return 'bg-blue-100 text-blue-700 border-blue-200';
    };
    const getResourceCount = (record: DeploymentHistory) => record.resourceIds?.length || 0;

    return (
        <div className="space-y-6 animate-fade-in p-4">
            {/* 交付功能清单 */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-medium text-gray-800 flex items-center gap-2">
                        <ListChecks size={18} />
                        {t('project.deliveryFunctionList.sectionTitle') || '交付功能清单'}
                    </h3>
                </div>
                {loadingLists ? (
                    <div className="p-6 text-center text-gray-500 text-sm">{t('common.loading') || 'Loading...'}</div>
                ) : deliveryFunctionLists.length === 0 ? (
                    <div className="p-6 text-center text-gray-400 text-sm">
                        {t('project.deliveryFunctionList.empty') || '暂无交付功能清单，点击上方按钮添加'}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm border-collapse">
                            <thead>
                                <tr className="border-b border-gray-200 text-xs uppercase text-gray-500 bg-gray-50">
                                    <th className="px-4 py-3 font-medium">{t('quotation.functionList.deliveryMode') || '交付方式'}</th>
                                    <th className="px-4 py-3 font-medium">{t('project.deliveryFunctionList.listName') || '名称'}</th>
                                    <th className="px-4 py-3 font-medium">{t('quotation.functionList.resources') || '功能项数'}</th>
                                    <th className="px-4 py-3 font-medium w-36">{t('common.action') || '操作'}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {deliveryFunctionLists.map((list) => (
                                    <tr key={list.id} className="hover:bg-gray-50">
                                        <td className="px-4 py-3 text-gray-700">{list.delivery_mode_name ?? list.delivery_mode_id}</td>
                                        <td className="px-4 py-3 text-gray-700">{list.name || '-'}</td>
                                        <td className="px-4 py-3 text-gray-700">{list.function_item_ids?.length ?? 0}</td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenPreview(list)}
                                                    className="p-1.5 text-gray-500 hover:text-blue-600 rounded"
                                                    title={t('project.deliveryFunctionList.previewButton') || '预览'}
                                                >
                                                    <Eye size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleEditDeliveryList(list)}
                                                    className="p-1.5 text-gray-500 hover:text-amber-600 rounded"
                                                    title={t('common.edit') || 'Edit'}
                                                >
                                                    <Pencil size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setDeleteListId(list.id)}
                                                    disabled={deleteListId !== null}
                                                    className="p-1.5 text-gray-500 hover:text-red-600 rounded disabled:opacity-50"
                                                    title={t('common.delete') || 'Delete'}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                {loading ? (
                    <div className="p-8 text-center text-gray-500 text-sm">{t('common.loading') || 'Loading...'}</div>
                ) : records.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 text-sm">
                        {t('project.deployment.noRecordsYet') || 'No deployment records yet.'}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1180px] text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider">
                                    <th className="px-6 py-4 font-medium">{t('table.date') || 'Date'}</th>
                                    <th className="px-6 py-4 font-medium">{t('project.deployment.environment') || 'Environment'}</th>
                                    <th className="px-6 py-4 font-medium">{t('table.status') || 'Status'}</th>
                                    <th className="px-6 py-4 font-medium">{t('project.checklist.productLines') || 'Product Line'}</th>
                                    <th className="px-6 py-4 font-medium">{t('table.members') || 'Members'}</th>
                                    <th className="px-6 py-4 font-medium">{t('table.description') || 'Description'}</th>
                                    <th className="px-6 py-4 font-medium">{t('project.deployment.resources') || 'Resources'}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {records.map((record) => (
                                    <tr
                                        key={record.id}
                                        className="hover:bg-green-50/20 transition-colors cursor-pointer"
                                        onClick={() => {
                                            setSelectedRecord(record);
                                            updateParams({ deploymentId: String(record.id), calendarReadonly: null });
                                        }}
                                    >
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{record.date || '-'}</td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{envLabel(record.environment)}</td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium ${statusTagClass(record.status)}`}>
                                                {statusLabel(record.status)}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{record.productLineName || record.productLineId || '-'}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700 whitespace-normal min-w-[220px]">
                                            <div className="flex items-center gap-1">
                                                <Users size={14} className="text-gray-400" />
                                                <span>{record.memberNames?.join(', ') || '-'}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700 min-w-[320px] max-w-[460px]">
                                            <div className="truncate" dangerouslySetInnerHTML={{ __html: record.description || '-' }} />
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{getResourceCount(record)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {selectedRecord && ReactDOM.createPortal(
                <>
                    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[80]" onClick={() => {
                        setSelectedRecord(null);
                        updateParams({ deploymentId: null, calendarReadonly: null });
                    }} />
                    <div className="fixed top-0 right-0 h-screen w-full max-w-2xl bg-white shadow-2xl z-[90] flex flex-col animate-slide-in">
                        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-green-600 to-teal-700">
                            <div className="flex justify-between items-center">
                                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                                    <Server size={20} />
                                    {t('common.detail') || 'Detail'} Deployment
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedRecord(null);
                                        updateParams({ deploymentId: null, calendarReadonly: null });
                                    }}
                                    className="p-2 text-white hover:bg-white/20 rounded-full transition-colors"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-gray-50/40">
                            <div className="bg-white border border-gray-200 rounded-lg p-4 grid grid-cols-2 gap-4">
                                <div>
                                    <div className="text-xs text-gray-500 mb-1">{t('table.date') || 'Date'}</div>
                                    <div className="text-sm font-medium text-gray-800">{selectedRecord.date || '-'}</div>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500 mb-1">{t('project.deployment.environment') || 'Environment'}</div>
                                    <div className="text-sm font-medium text-gray-800">{envLabel(selectedRecord.environment)}</div>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500 mb-1">{t('table.status') || 'Status'}</div>
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium ${statusTagClass(selectedRecord.status)}`}>
                                        {statusLabel(selectedRecord.status)}
                                    </span>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500 mb-1">{t('project.checklist.productLines') || 'Product Line'}</div>
                                    <div className="text-sm font-medium text-gray-800">{selectedRecord.productLineName || selectedRecord.productLineId || '-'}</div>
                                </div>
                            </div>

                            <div className="bg-white border border-gray-200 rounded-lg p-4">
                                <div className="text-xs text-gray-500 mb-2">{t('table.members') || 'Members'}</div>
                                <div className="text-sm text-gray-800">{selectedRecord.memberNames?.join(', ') || '-'}</div>
                            </div>

                            <div className="bg-white border border-gray-200 rounded-lg p-4">
                                <div className="text-xs text-gray-500 mb-2">{t('table.description') || 'Description'}</div>
                                <div className="text-sm text-gray-800 break-words" dangerouslySetInnerHTML={{ __html: selectedRecord.description || '-' }} />
                            </div>

                            <div className="bg-white border border-gray-200 rounded-lg p-4">
                                <div className="text-xs text-gray-500 mb-2">{t('project.deployment.resources') || 'Resources'}</div>
                                <div className="text-sm text-gray-800">{getResourceCount(selectedRecord)}</div>
                                {(selectedRecord.linkWarnings || []).length > 0 && (
                                    <div className="mt-2">
                                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-rose-100 text-rose-700 border border-rose-200">
                                            {t('project.link.warningCount')}: {selectedRecord.linkWarnings?.length || 0}
                                        </span>
                                    </div>
                                )}
                            </div>

                            <div className="bg-white border border-gray-200 rounded-lg p-4">
                                <div className="text-xs text-gray-500 mb-2">{t('project.deployment.credentials') || 'Credentials'}</div>
                                <div className="text-sm text-gray-800 break-words whitespace-pre-wrap">{selectedRecord.credentials || '-'}</div>
                            </div>
                            <div className="flex justify-end">
                                <button
                                    type="button"
                                    onClick={() => navigate('/salesprojects')}
                                    className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 transition-colors"
                                >
                                    {t('project.link.openSalesProject')}
                                </button>
                            </div>
                        </div>
                    </div>
                </>,
                document.body
            )}

            <ConfirmDialog
                isOpen={deleteListId !== null}
                title={t('project.deliveryFunctionList.deleteConfirmTitle') || '确认删除'}
                message={t('project.deliveryFunctionList.deleteConfirmMessage') || '确定删除该交付功能清单？删除后将发送邮件通知至当前操作人。'}
                confirmText={t('common.confirm') || 'Confirm'}
                cancelText={t('common.cancel') || 'Cancel'}
                onConfirm={() => { if (deleteListId != null) handleDeleteDeliveryListConfirm(deleteListId); }}
                onCancel={() => setDeleteListId(null)}
                variant="danger"
            />

            {deliveryListDrawerOpen && (
                <ProjectDrawerDeliveryFunctionList
                    projectId={projectId}
                    isOpen={true}
                    onClose={() => { setDeliveryListDrawerOpen(false); setEditingDeliveryList(null); }}
                    onSaved={loadDeliveryFunctionLists}
                    initialList={editingDeliveryList}
                />
            )}

            {previewList !== null && ReactDOM.createPortal(
                <>
                    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[80]" onClick={() => { setPreviewList(null); setPreviewData(null); }} />
                    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
                        <div className="bg-white rounded-xl shadow-2xl max-w-[92vw] w-full max-h-[90vh] flex flex-col animate-fade-in">
                            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between gap-4">
                                <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2 shrink-0">
                                    <Eye size={20} />
                                    {t('project.deliveryFunctionList.previewTitle') || '交付功能清单预览'}
                                    {previewList && (
                                        <span className="text-sm font-normal text-gray-500">
                                            — {previewList.name || previewList.delivery_mode_name || `#${previewList.id}`}
                                        </span>
                                    )}
                                </h2>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        disabled={!previewData || ((!previewData.menus || Object.keys(previewData.menus).length === 0) && (!previewData.strategies || previewData.strategies.length === 0))}
                                        onClick={() => {
                                            if (!previewData) return;
                                            const menuRows = flattenMenuToRows(previewData.menus ?? null);
                                            const strategyRows = flattenStrategyToRows(previewData.strategies ?? null);
                                            const menuSpans = computeMergeSpans(menuRows);
                                            const strategySpans = computeMergeSpans(strategyRows);

                                            const menuHeader = [t('project.deliveryFunctionList.previewMenuModule') || '模块', t('project.deliveryFunctionList.previewMenuFunction') || '功能', t('project.deliveryFunctionList.previewMenuFunctionDescription') || '功能描述', t('project.deliveryFunctionList.previewDescription') || '描述'];
                                            const strategyHeader = [t('project.deliveryFunctionList.previewStrategyType') || '策略类型', t('project.deliveryFunctionList.previewStrategyItemName') || '策略项名称', t('project.deliveryFunctionList.previewStrategyItemDescription') || '策略项描述'];

                                            const aoa: (string | number)[][] = [];
                                            aoa.push([t('project.deliveryFunctionList.previewMenu') || '菜单', '', '', '']);
                                            aoa.push(menuHeader);
                                            menuRows.forEach((r) => aoa.push([r[0], r[1], r[2], r[3] ?? '']));
                                            aoa.push([]);
                                            aoa.push([t('project.deliveryFunctionList.previewStrategy') || '策略', '', '', '']);
                                            aoa.push(strategyHeader);
                                            strategyRows.forEach((r) => aoa.push([r[0], r[1], r[2] ?? '']));

                                            const ws = XLSX.utils.aoa_to_sheet(aoa);

                                            const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
                                            merges.push(...spansToExcelMerges(menuSpans, 2));
                                            merges.push(...spansToExcelMerges(strategySpans, menuRows.length + 5));
                                            if (merges.length > 0) ws['!merges'] = merges;

                                            ws['!cols'] = [{ wch: 20 }, { wch: 24 }, { wch: 28 }, { wch: 48 }];

                                            const wb = XLSX.utils.book_new();
                                            XLSX.utils.book_append_sheet(wb, ws, t('project.deliveryFunctionList.previewMenuStrategy') || '菜单与策略');
                                            XLSX.writeFile(wb, `delivery-list-menu-strategy-${previewList?.name || previewList?.id || 'export'}.xlsx`);
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Download size={14} />
                                        {t('project.deliveryFunctionList.exportExcelMenuStrategy') || '导出 Excel（菜单与策略）'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!previewData || !previewData.features?.length}
                                        onClick={() => {
                                            if (!previewData?.features?.length) return;
                                            const wb = XLSX.utils.book_new();
                                            const ws = XLSX.utils.aoa_to_sheet([
                                                [t('project.deliveryFunctionList.previewFeatureName') || '特性名称', t('project.deliveryFunctionList.previewFeatureCode') || '特性 code'],
                                                ...previewData.features.map((f) => [f.label, f.code ?? f.id ?? '']),
                                            ]);
                                            XLSX.utils.book_append_sheet(wb, ws, t('project.deliveryFunctionList.previewFeature') || '特性');
                                            XLSX.writeFile(wb, `delivery-list-features-${previewList?.name || previewList?.id || 'export'}.xlsx`);
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Download size={14} />
                                        {t('project.deliveryFunctionList.exportExcelFeatures') || '导出 Excel（特性）'}
                                    </button>
                                    <button type="button" onClick={() => { setPreviewList(null); setPreviewData(null); }} className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg shrink-0">
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>
                            <div className="flex-1 overflow-y-auto p-6 space-y-6">
                                {previewLoading ? (
                                    <div className="py-12 text-center text-gray-500 text-sm">{t('common.loading') || 'Loading...'}</div>
                                ) : previewData && (
                                    (previewData.menus && Object.keys(previewData.menus).length > 0) ||
                                    (previewData.strategies && previewData.strategies.length > 0) ||
                                    (previewData.features && previewData.features.length > 0)
                                ) ? (
                                    <>
                                        {/* 菜单 - 三列表格：一级 / 二级 / 三级菜单 */}
                                        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                                            <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
                                                <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider">{t('project.deliveryFunctionList.previewMenu') || '菜单'}</h3>
                                            </div>
                                            {(() => {
                                                const menuRows = flattenMenuToRows(previewData.menus ?? null);
                                                const menuSpans = computeMergeSpans(menuRows);
                                                return menuRows.length > 0 ? (
                                                    <table className="min-w-full divide-y divide-gray-200 border-collapse table-fixed">
                                                        <colgroup>
                                                            <col style={{ width: '14%' }} />
                                                            <col style={{ width: '18%' }} />
                                                            <col style={{ width: '20%' }} />
                                                            <col style={{ width: '48%' }} />
                                                        </colgroup>
                                                        <thead className="bg-gray-50">
                                                            <tr className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                                                                <th className="px-4 py-2 text-left">{t('project.deliveryFunctionList.previewMenuModule') || '模块'}</th>
                                                                <th className="px-4 py-2 text-left">{t('project.deliveryFunctionList.previewMenuFunction') || '功能'}</th>
                                                                <th className="px-4 py-2 text-left">{t('project.deliveryFunctionList.previewMenuFunctionDescription') || '功能描述'}</th>
                                                                <th className="px-4 py-2 text-left">{t('project.deliveryFunctionList.previewDescription') || '描述'}</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="bg-white divide-y divide-gray-200">
                                                            {menuRows.map((row, idx) => (
                                                                <tr key={idx} className="hover:bg-gray-50 transition-colors">
                                                                    {menuSpans[idx].col1Span > 0 && (
                                                                        <td rowSpan={menuSpans[idx].col1Span} className="px-4 py-3 text-sm font-medium text-gray-900 align-top border-b border-gray-100 truncate" title={row[0]}>{row[0]}</td>
                                                                    )}
                                                                    {menuSpans[idx].col2Span > 0 && (
                                                                        <td rowSpan={menuSpans[idx].col2Span} className="px-4 py-3 text-sm text-gray-800 align-top border-b border-gray-100 truncate" title={row[1]}>{row[1]}</td>
                                                                    )}
                                                                    <td className="px-4 py-3 text-sm text-gray-700 border-b border-gray-100 break-words min-w-0">{row[2]}</td>
                                                                    <td className="px-4 py-3 text-sm text-gray-600 border-b border-gray-100 break-words min-w-0">{row[3] || '—'}</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                ) : (
                                                    <div className="px-6 py-4 text-sm text-gray-500 text-center">{t('project.deliveryFunctionList.previewSectionEmpty') || '无'}</div>
                                                );
                                            })()}
                                        </div>
                                        {/* 策略 - 三列表格：一级 / 二级 / 三级策略 */}
                                        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                                            <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
                                                <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider">{t('project.deliveryFunctionList.previewStrategy') || '策略'}</h3>
                                            </div>
                                            {(() => {
                                                const strategyRows = flattenStrategyToRows(previewData.strategies ?? null);
                                                const strategySpans = computeMergeSpans(strategyRows);
                                                return strategyRows.length > 0 ? (
                                                    <table className="min-w-full divide-y divide-gray-200 border-collapse table-fixed">
                                                        <colgroup>
                                                            <col style={{ width: '20%' }} />
                                                            <col style={{ width: '28%' }} />
                                                            <col style={{ width: '52%' }} />
                                                        </colgroup>
                                                        <thead className="bg-gray-50">
                                                            <tr className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                                                                <th className="px-4 py-2 text-left">{t('project.deliveryFunctionList.previewStrategyType') || '策略类型'}</th>
                                                                <th className="px-4 py-2 text-left">{t('project.deliveryFunctionList.previewStrategyItemName') || '策略项名称'}</th>
                                                                <th className="px-4 py-2 text-left">{t('project.deliveryFunctionList.previewStrategyItemDescription') || '策略项描述'}</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="bg-white divide-y divide-gray-200">
                                                            {strategyRows.map((row, idx) => (
                                                                <tr key={idx} className="hover:bg-gray-50 transition-colors">
                                                                    {strategySpans[idx].col1Span > 0 && (
                                                                        <td rowSpan={strategySpans[idx].col1Span} className="px-4 py-3 text-sm font-medium text-gray-900 align-top border-b border-gray-100 truncate" title={row[0]}>{row[0]}</td>
                                                                    )}
                                                                    {strategySpans[idx].col2Span > 0 && (
                                                                        <td rowSpan={strategySpans[idx].col2Span} className="px-4 py-3 text-sm text-gray-800 align-top border-b border-gray-100 truncate" title={row[1]}>{row[1]}</td>
                                                                    )}
                                                                    <td className="px-4 py-3 text-sm text-gray-600 border-b border-gray-100 break-words min-w-0">{row[2] || '—'}</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                ) : (
                                                    <div className="px-6 py-4 text-sm text-gray-500 text-center">{t('project.deliveryFunctionList.previewSectionEmpty') || '无'}</div>
                                                );
                                            })()}
                                        </div>
                                        {/* 特性 - 平铺表格 */}
                                        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                                            <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
                                                <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider">{t('project.deliveryFunctionList.previewFeature') || '特性'}</h3>
                                            </div>
                                            {previewData.features && previewData.features.length > 0 ? (
                                                <table className="min-w-full divide-y divide-gray-200">
                                                    <thead className="bg-gray-50">
                                                        <tr>
                                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-1/3">{t('project.deliveryFunctionList.previewFeatureName') || '特性名称'}</th>
                                                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('project.deliveryFunctionList.previewFeatureCode') || '特性 code'}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="bg-white divide-y divide-gray-200">
                                                        {previewData.features.map((f) => (
                                                            <tr key={f.id} className="hover:bg-gray-50 transition-colors">
                                                                <td className="px-6 py-4 text-sm font-medium text-gray-900">{f.label}</td>
                                                                <td className="px-6 py-4 text-sm text-gray-500 font-mono break-all">{f.code ?? f.id}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            ) : (
                                                <div className="px-6 py-4 text-sm text-gray-500 text-center">{t('project.deliveryFunctionList.previewSectionEmpty') || '无'}</div>
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    <div className="py-12 text-center text-gray-500 text-sm bg-gray-50 rounded-lg border border-dashed border-gray-200">
                                        {t('project.deliveryFunctionList.previewEmpty') || '该清单中暂无菜单、策略或特性内容，请先勾选功能项。'}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </>,
                document.body
            )}
        </div>
    );
};

export default ProjectDrawerDeployment;
