import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { api } from '../../../services/api';
import { ReleaseHistory, SalesMember, ProductIteration } from '../../../types';
import { Calendar, History, Eye, Pencil } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import ReleaseHistoryDrawer from './ReleaseHistoryDrawer';
import { LOGGED_IN_USER_ROLE_NAME } from '../../../constants/permissions';

interface ReleaseHistoryListProps {
    externalSearchTerm?: string;
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
    planned: { label: 'roadmap.release.status.planned', bg: 'bg-gray-100', text: 'text-gray-600' },
    in_progress: { label: 'roadmap.release.status.in_progress', bg: 'bg-blue-100', text: 'text-blue-700' },
    released: { label: 'roadmap.release.status.released', bg: 'bg-green-100', text: 'text-green-700' },
    rollback: { label: 'roadmap.release.status.rollback', bg: 'bg-red-100', text: 'text-red-700' },
};

const ENV_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
    dev: { label: 'roadmap.release.environment.dev', bg: 'bg-gray-100', text: 'text-gray-600' },
    test: { label: 'roadmap.release.environment.test', bg: 'bg-amber-100', text: 'text-amber-700' },
    uat: { label: 'roadmap.release.environment.uat', bg: 'bg-orange-100', text: 'text-orange-700' },
    prod: { label: 'roadmap.release.environment.prod', bg: 'bg-green-100', text: 'text-green-700' },
};

const ReleaseHistoryList: React.FC<ReleaseHistoryListProps> = ({
    externalSearchTerm = ''
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();

    const [releases, setReleases] = useState<ReleaseHistory[]>([]);
    const [loading, setLoading] = useState(true);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [iterations, setIterations] = useState<ProductIteration[]>([]);
    const [productLines, setProductLines] = useState<Array<{ id: string; name: string; logo_url?: string }>>([]);

    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [editingRelease, setEditingRelease] = useState<ReleaseHistory | null>(null);

    const mapDirectoryMembersToSalesMembers = (rows: Array<{ id: string; name: string; avatarUrl?: string | null; title?: string | null; teamName?: string | null }>): SalesMember[] =>
        rows.map((member) => ({
            id: String(member.id),
            name: member.name || '-',
            email: '',
            role: LOGGED_IN_USER_ROLE_NAME,
            roles: [LOGGED_IN_USER_ROLE_NAME],
            activeClients: 0,
            totalRevenue: 0,
            avatarUrl: member.avatarUrl || undefined,
            roleTitle: member.title || undefined,
            teamName: member.teamName || undefined
        }));

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [fetchedReleases, fetchedIterations, fetchedProductLines] = await Promise.all([
                api.getReleaseHistory(),
                api.getAllIterations(),
                api.getProductLines()
            ]);

            const managerIds = Array.from(new Set(
                (fetchedReleases || [])
                    .map((release) => String(release.manager_id || '').trim())
                    .filter(Boolean)
            ));
            const fetchedMembers = managerIds.length > 0
                ? await api.getCustomerDirectoryMembers(managerIds)
                : [];
            setReleases(fetchedReleases);
            setMembers(mapDirectoryMembersToSalesMembers(fetchedMembers || []));
            setIterations(fetchedIterations || []);
            setProductLines((fetchedProductLines || []).map((pl: any) => ({ id: pl.id, name: pl.name, logo_url: pl.logo_url })));
        } catch (err) {
            console.error('Failed to load release history', err);
            showNotification(t('roadmap.release.loadError'), 'error');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleViewDetail = (release: ReleaseHistory) => {
        const tab = searchParams.get('tab') || 'ROADMAP';
        const view = searchParams.get('view') || 'RELEASE_HISTORY';
        navigate(`/product/release/${release.id}?tab=${encodeURIComponent(tab)}&view=${encodeURIComponent(view)}`);
    };

    const handleEdit = (release: ReleaseHistory) => {
        setEditingRelease(release);
        setIsDrawerOpen(true);
    };

    const handleDrawerClose = () => {
        setIsDrawerOpen(false);
        setEditingRelease(null);
    };

    const handleDrawerSave = async () => {
        handleDrawerClose();
        await loadData();
    };

    const handleDrawerDelete = async (id: string) => {
        try {
            await api.deleteReleaseHistory(id);
            showNotification(t('roadmap.release.deleteSuccess'), 'success');
            handleDrawerClose();
            await loadData();
        } catch (err) {
            showNotification(t('roadmap.release.deleteError'), 'error');
        }
    };

    const normalizedSearch = (externalSearchTerm || '').toLowerCase();
    const filteredReleases = releases.filter(r =>
        !normalizedSearch ||
        r.product_name.toLowerCase().includes(normalizedSearch) ||
        (r.module_name || '').toLowerCase().includes(normalizedSearch) ||
        r.version.toLowerCase().includes(normalizedSearch) ||
        (r.manager_name || '').toLowerCase().includes(normalizedSearch)
    );

    const getStatusBadge = (status?: string) => {
        const key = (status || 'planned').toLowerCase();
        const config = STATUS_CONFIG[key] || STATUS_CONFIG.planned;
        return (
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
                {t(config.label) || key}
            </span>
        );
    };

    const getEnvBadge = (env?: string) => {
        if (!env) return null;
        const key = env.toLowerCase();
        const config = ENV_CONFIG[key] || { label: '', bg: 'bg-gray-100', text: 'text-gray-600' };
        return (
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
                {t(config.label) || env}
            </span>
        );
    };

    const COL_COUNT = 6;

    return (
        <>
            <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col relative animate-fade-in">
                <div className="overflow-x-auto flex-1">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                <th className="px-6 py-4 font-medium">{t('roadmap.release.dateAndStatus') || '日期 / 状态'}</th>
                                <th className="px-6 py-4 font-medium">{t('roadmap.release.versionAndEnv') || '版本 / 环境'}</th>
                                <th className="px-6 py-4 font-medium">{t('roadmap.release.iterationName') || '迭代名称'}</th>
                                <th className="px-6 py-4 font-medium">{t('roadmap.release.productLine') || '产品线'}</th>
                                <th className="px-6 py-4 font-medium w-1/4">{t('roadmap.release.notes') || '发布说明'}</th>
                                <th className="px-6 py-4 font-medium text-center">{t('roadmap.release.actions') || '操作'}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {loading ? (
                                <tr>
                                    <td colSpan={COL_COUNT} className="px-6 py-12 text-center text-gray-500">
                                        <div className="flex justify-center items-center gap-2">
                                            <div className="w-5 h-5 border-2 border-purple-600 border-t-transparent rounded-full animate-spin"></div>
                                            <span>{t('roadmap.loading')}</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : filteredReleases.map(release => {
                                const iterationMatch = release.iteration_id
                                    ? iterations.find(it => it.id === release.iteration_id)
                                    : null;
                                const plMatch = release.product_line_id
                                    ? productLines.find(pl => pl.id === release.product_line_id)
                                    : null;
                                return (
                                <tr
                                    key={release.id}
                                    className="hover:bg-purple-50/30 transition-colors group cursor-pointer"
                                    onClick={() => handleViewDetail(release)}
                                >
                                    {/* Date + Status */}
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col gap-1.5">
                                            <div className="flex items-center gap-2 text-sm text-gray-700">
                                                <Calendar size={14} className="text-gray-400 shrink-0" />
                                                <span>{new Date(release.release_date).toLocaleDateString()}</span>
                                            </div>
                                            {getStatusBadge(release.release_status)}
                                        </div>
                                    </td>
                                    {/* Version + Environment */}
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col gap-1.5">
                                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700 w-fit">
                                                {release.version}
                                            </span>
                                            {getEnvBadge(release.release_environment)}
                                        </div>
                                    </td>
                                    {/* Iteration Name */}
                                    <td className="px-6 py-4">
                                        {iterationMatch ? (
                                            <span className="text-sm text-gray-800 font-medium">{iterationMatch.name}</span>
                                        ) : (
                                            <span className="text-gray-400 text-sm">—</span>
                                        )}
                                    </td>
                                    {/* Product Line */}
                                    <td className="px-6 py-4">
                                        {plMatch ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium border border-blue-100">
                                                {plMatch.logo_url && <img src={plMatch.logo_url} alt="" className="w-3 h-3 object-contain rounded" />}
                                                {plMatch.name}
                                            </span>
                                        ) : (
                                            <span className="text-gray-400 text-sm">—</span>
                                        )}
                                    </td>
                                    {/* Release Notes */}
                                    <td className="px-6 py-4 w-1/4">
                                        <p className="text-sm text-gray-600 line-clamp-2 max-w-[260px]" title={release.release_notes || ''}>
                                            {release.release_notes || <span className="text-gray-400">—</span>}
                                        </p>
                                    </td>
                                    {/* Actions */}
                                    <td className="px-6 py-4 text-center">
                                        <div className="inline-flex items-center gap-3">
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleViewDetail(release); }}
                                                className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 font-medium transition-colors"
                                            >
                                                <Eye size={14} />
                                                {t('roadmap.release.actions.detail') || '详情'}
                                            </button>
                                            <span className="text-gray-300">|</span>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleEdit(release); }}
                                                className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800 font-medium transition-colors"
                                            >
                                                <Pencil size={14} />
                                                {t('roadmap.release.actions.edit') || '编辑'}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                                );
                            })}
                            {!loading && filteredReleases.length === 0 && (
                                <tr>
                                    <td colSpan={COL_COUNT} className="px-6 py-12 text-center text-gray-500">
                                        <div className="flex flex-col items-center justify-center">
                                            <History size={48} className="text-gray-200 mb-3" />
                                            <p>{t('roadmap.release.noReleases')}</p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-400 flex justify-between items-center">
                    <span>{t('roadmap.release.showing')?.replace('{count}', String(filteredReleases.length)) || `显示 ${filteredReleases.length} 条记录`}</span>
                </div>
            </div>

            <ReleaseHistoryDrawer
                isOpen={isDrawerOpen}
                onClose={handleDrawerClose}
                release={editingRelease}
                onSave={handleDrawerSave}
                onDelete={handleDrawerDelete}
                members={members}
            />
        </>
    );
};

export default ReleaseHistoryList;
