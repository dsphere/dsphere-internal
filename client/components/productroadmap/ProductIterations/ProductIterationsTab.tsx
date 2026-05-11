import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ProductIteration, Customer, CustomerStatus } from '../../../types';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { useAuth } from '../../../contexts/useAuth';
import { Search, Plus, Target, Calendar, Users, Pencil, Trash2, Rocket, Mail, Check, Loader2 } from 'lucide-react';
import IterationDrawer from '../../rdproject/IterationDrawer';
import DeployDialog from '../Deployment/DeployDialog';
import DeployProgressModal, { type DeploymentItem } from '../Deployment/DeployProgressModal';
import EmailVerificationDialog from '../../uicontrols/EmailVerificationDialog';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import StatusBadge from '../../uicontrols/StatusBadge';
import FilterChipBar, { type FilterChipItem } from '../../uicontrols/FilterChipBar';
import { normalizeIterationStatus } from '../../../utils/iterationStatus';
import { displayLabelForIterationCustomerId, getMergedIterationCustomersLabel } from '../../../utils/iterationCustomerLabel';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';

const ALL_ITER_STATUSES = ['NotStarted', 'InProgress', 'Paused', 'PendingRelease', 'Deploying', 'Published', 'Released', 'Closed'] as const;
/** 未完成：不含已发布、已部署、已关闭 */
const INCOMPLETE_ITER_STATUSES = ALL_ITER_STATUSES.filter(
    (s) => s !== 'Published' && s !== 'Released' && s !== 'Closed'
);

const ProductIterationsTab: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    const [iterations, setIterations] = useState<(ProductIteration & { projectName?: string })[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingIterations, setLoadingIterations] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatuses, setFilterStatuses] = useState<string[]>([]);

    const [isIterationDrawerOpen, setIsIterationDrawerOpen] = useState(false);
    const [editingIteration, setEditingIteration] = useState<ProductIteration | null>(null);
    const [isEmailVerificationOpen, setIsEmailVerificationOpen] = useState(false);
    const [iterationToDelete, setIterationToDelete] = useState<string | null>(null);
    const [deployDialogIteration, setDeployDialogIteration] = useState<ProductIteration | null>(null);
    const [progressModalData, setProgressModalData] = useState<{ deployments: DeploymentItem[]; monitorUrl: string; iterationId: string } | null>(null);

    const [notifyConfirmTarget, setNotifyConfirmTarget] = useState<ProductIteration | null>(null);
    const [sendingNotification, setSendingNotification] = useState(false);

    const loadIterationsData = async () => {
        try {
            setLoading(true);
            setLoadingIterations(true);
            const [fetchedCustomers, allIterationsRaw, lines] = await Promise.all([
                api.getCustomerDirectory(),
                api.getAllIterations().catch(() => []),
                api.getProductLinesDirectory().catch(() => [])
            ]);
            const lineMap = new Map(
                (Array.isArray(lines) ? lines : []).map((l) => [String(l.id), String(l.name || '').trim()])
            );
            const iterRows = Array.isArray(allIterationsRaw) ? allIterationsRaw : [];
            const allIterations = iterRows.map((iteration: ProductIteration) => {
                const firstPl =
                    Array.isArray(iteration.productLineIds) && iteration.productLineIds.length > 0
                        ? String(iteration.productLineIds[0])
                        : '';
                const label = firstPl && lineMap.has(firstPl) ? String(lineMap.get(firstPl)) : '';
                return {
                    ...iteration,
                    projectName: label || t('iteration.project.unknown')
                };
            });

            setCustomers(
                Array.isArray(fetchedCustomers)
                    ? fetchedCustomers.map((c) => ({
                        id: String(c.id || ''),
                        companyName: String(c.companyName || ''),
                        shortName: c.shortName || '',
                        logo: c.logo || '',
                        industry: '',
                        status: CustomerStatus.New,
                        addresses: [],
                        website: '',
                        contacts: [],
                        interactions: [],
                        tags: []
                    }))
                    : []
            );
            setIterations(allIterations);
        } catch (err) {
            console.error('Failed to load iterations data', err);
            showNotification(t('iteration.message.loadFailed'), 'error');
        } finally {
            setLoading(false);
            setLoadingIterations(false);
        }
    };

    useEffect(() => {
        void loadIterationsData();
    }, []);

    useEffect(() => {
        const iterationId = searchParams.get('iterationId');
        if (!iterationId || iterations.length === 0) return;
        const target = iterations.find((iteration) => iteration.id === iterationId);
        if (!target) return;
        setEditingIteration(target);
        setIsIterationDrawerOpen(true);
    }, [iterations, searchParams]);

    const iterationStatusQuickChips: FilterChipItem[] = useMemo(
        () => [
            { id: 'all', label: t('common.all') },
            { id: 'open', label: t('iteration.quickFilter.open') },
            ...ALL_ITER_STATUSES.map((s) => ({
                id: s,
                label: t(`iteration.status.${s.charAt(0).toLowerCase() + s.slice(1)}`)
            }))
        ],
        [t]
    );

    const activeIterationQuickChip = useMemo(() => {
        const fs = filterStatuses;
        if (fs.length === 0) return 'all';
        const sa = [...INCOMPLETE_ITER_STATUSES].sort().join('\0');
        const sf = [...fs].sort().join('\0');
        if (sa === sf) return 'open';
        if (fs.length === 1) return fs[0];
        return '__custom__';
    }, [filterStatuses]);

    const handleIterationStatusQuickChange = (chipId: string) => {
        if (chipId === 'all') setFilterStatuses([]);
        else if (chipId === 'open') setFilterStatuses([...INCOMPLETE_ITER_STATUSES]);
        else setFilterStatuses([chipId]);
    };

    const filteredIterations = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return iterations.filter((iteration) => {
            if (filterStatuses.length > 0 && !filterStatuses.includes(normalizeIterationStatus(iteration.status))) return false;
            if (!q) return true;
            const plainGoal = String(iteration.goalDescription || '').replace(/<[^>]*>/g, ' ').toLowerCase();
            const ownerPlain = String(iteration.ownerName || '').toLowerCase();
            return (
                String(iteration.name || '').toLowerCase().includes(q) ||
                String(iteration.projectName || '').toLowerCase().includes(q) ||
                plainGoal.includes(q) ||
                ownerPlain.includes(q)
            );
        });
    }, [iterations, searchTerm, filterStatuses]);

    const handleAddIteration = () => {
        setEditingIteration(null);
        setIsIterationDrawerOpen(true);
    };

    const handleEditIteration = (iteration: ProductIteration) => {
        setEditingIteration(iteration);
        setIsIterationDrawerOpen(true);
    };

    const handleCloseIterationDrawer = () => {
        setIsIterationDrawerOpen(false);
        setEditingIteration(null);
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.delete('iterationId');
            return next;
        }, { replace: true });
    };

    const handleSaveIteration = async (data: Partial<ProductIteration>) => {
        try {
            if (editingIteration) {
                await api.updateIteration({ ...data, id: editingIteration.id });
                showNotification(t('iteration.message.updated'), 'success');
            } else {
                await api.createIteration(data);
                showNotification(t('iteration.message.created'), 'success');
            }
            await loadIterationsData();
            setIsIterationDrawerOpen(false);
            setEditingIteration(null);
        } catch (e) {
            console.error('Failed to save iteration', e);
            showNotification(t('iteration.message.saveFailed'), 'error');
            throw e;
        }
    };

    const handleDeleteIteration = (id: string) => {
        setIterationToDelete(id);
        setIsEmailVerificationOpen(true);
    };

    const handleDeleteIterationFromDrawer = async (id: string) => {
        await api.deleteIteration(id);
        setIterations(prev => prev.filter(i => i.id !== id));
        showNotification(t('iteration.message.deleted'), 'success');
        handleCloseIterationDrawer();
    };

    const handleSendVerificationCode = async () => {
        if (!user?.email) throw new Error(t('rdproject.message.userEmailNotFound'));
        await api.sendLoginCode(user.email, 'ACTION_VERIFICATION', '删除迭代');
    };

    const handleConfirmDeleteIteration = async (code: string) => {
        if (!iterationToDelete || !user?.email) return;
        await api.verifyActionCode(user.email, code);
        await api.deleteIteration(iterationToDelete);
        setIterations(prev => prev.filter(i => i.id !== iterationToDelete));
        showNotification(t('iteration.message.deleted'), 'success');
        setIsEmailVerificationOpen(false);
        setIterationToDelete(null);
    };

    const handleSendNotification = async () => {
        if (!notifyConfirmTarget || sendingNotification) return;
        const targetId = notifyConfirmTarget.id;
        setNotifyConfirmTarget(null);
        try {
            setSendingNotification(true);
            await api.sendIterationNotification(targetId);
            setIterations(prev => prev.map(it =>
                it.id === targetId ? { ...it, notificationSentAt: new Date().toISOString() } : it
            ));
            showNotification(t('roadmap.release.notificationSuccess') || '通知邮件已发送', 'success');
        } catch (err: any) {
            if (err?.status === 409) {
                setIterations(prev => prev.map(it =>
                    it.id === targetId ? { ...it, notificationSentAt: new Date().toISOString() } : it
                ));
            }
            showNotification(t('roadmap.release.notificationError') || '发送通知邮件失败，请稍后重试', 'error');
        } finally {
            setSendingNotification(false);
        }
    };

    return (
        <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col relative">
            <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                    <Target className="text-purple-600" size={20} />
                    {t('rdproject.tab.iterations')}
                </h2>
                <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">
                    <div className="relative flex-1 md:w-64 w-full">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                        <input
                            type="text"
                            placeholder={t('rdproject.search')}
                            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <button
                        onClick={handleAddIteration}
                        className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors shadow-sm whitespace-nowrap"
                    >
                        <Plus size={18} />
                        <span className="hidden sm:inline">{t('iteration.action.new')}</span>
                    </button>
                </div>
            </div>

            <div className="px-5 py-3 border-b border-gray-200 bg-white">
                <FilterChipBar
                    chips={iterationStatusQuickChips}
                    activeChip={activeIterationQuickChip === '__custom__' ? '__custom__' : activeIterationQuickChip}
                    onChange={handleIterationStatusQuickChange}
                />
            </div>

            <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                            <th className="px-6 py-4 font-medium w-[416px]">{t('iteration.table.name')}</th>
                            <th className="px-6 py-4 font-medium w-48">{t('iteration.table.project')}</th>
                            <th className="px-6 py-4 font-medium w-32">{t('iteration.table.status')}</th>
                            <th className="px-6 py-4 font-medium w-28">{t('iteration.table.owner')}</th>
                            <th className="px-6 py-4 font-medium w-56">{t('iteration.table.timeline')}</th>
                            <th className="px-6 py-4 font-medium">{t('iteration.table.customers')}</th>
                            <th className="px-6 py-4 font-medium text-right w-44">{t('iteration.table.teamMembers')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {filteredIterations.map((iteration) => {
                            const rowCustomerIds = iteration.customerIds || [];
                            const mergedCustomersFallback =
                                rowCustomerIds.length === 0
                                    ? getMergedIterationCustomersLabel(iteration, customers, []).trim()
                                    : '';
                            return (
                            <tr
                                key={iteration.id}
                                onClick={() => handleEditIteration(iteration)}
                                className="hover:bg-blue-50/30 transition-colors group cursor-pointer"
                            >
                                <td className="px-6 py-4 max-w-[416px] cursor-pointer">
                                    <div className="font-medium text-gray-900 truncate">{iteration.name}</div>
                                    {iteration.goalDescription && (
                                        <div className="text-xs text-gray-500 mt-1 line-clamp-1 truncate" dangerouslySetInnerHTML={{ __html: iteration.goalDescription }} />
                                    )}
                                </td>
                                <td className="px-6 py-4"><span className="text-sm text-gray-700">{iteration.projectName}</span></td>
                                <td className="px-6 py-4">
                                    <StatusBadge status={normalizeIterationStatus(iteration.status)} size="xs" />
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-600">
                                    <UserNameAvatar name={iteration.ownerName || '—'} avatarSize={22} />
                                </td>
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-1.5 text-sm text-gray-600">
                                        <Calendar size={14} className="text-gray-400" />
                                        <span>{iteration.startDate ? new Date(iteration.startDate).toLocaleDateString() : 'N/A'} - {iteration.endDate ? new Date(iteration.endDate).toLocaleDateString() : 'N/A'}</span>
                                    </div>
                                </td>
                                <td className="px-6 py-4">
                                    <div className="flex flex-wrap gap-1.5">
                                        {rowCustomerIds.length > 0 ? (
                                            rowCustomerIds.map((customerId) => {
                                                const label = displayLabelForIterationCustomerId(iteration, customers, customerId);
                                                if (!label) return null;
                                                return (
                                                    <div
                                                        key={String(customerId)}
                                                        className="inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-50 text-indigo-700 rounded-md text-xs font-medium border border-indigo-100"
                                                    >
                                                        <span className="truncate max-w-[120px]" title={label}>
                                                            {label}
                                                        </span>
                                                    </div>
                                                );
                                            })
                                        ) : mergedCustomersFallback ? (
                                            <span className="text-sm text-gray-700 line-clamp-2" title={mergedCustomersFallback}>
                                                {mergedCustomersFallback}
                                            </span>
                                        ) : (
                                            <span className="text-gray-400 text-sm">{t('common.none')}</span>
                                        )}
                                    </div>
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-600 text-right relative whitespace-nowrap">
                                    <div className="flex items-center justify-end gap-1.5">
                                        <Users size={14} className="text-gray-400 shrink-0" />
                                        <span>{iteration.memberNames?.length || 0}</span>
                                    </div>
                                    <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-white via-white to-transparent pl-12">
                                        {normalizeIterationStatus(iteration.status) === 'PendingRelease' && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setDeployDialogIteration(iteration); }}
                                                className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-600 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 transition-colors shadow-sm whitespace-nowrap"
                                            >
                                                <Rocket size={14} /> {t('iteration.deploy.button')}
                                            </button>
                                        )}
                                        {normalizeIterationStatus(iteration.status) === 'Deploying' && (
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    try {
                                                        const data = await api.getIterationDeployments(iteration.id);
                                                        setProgressModalData({
                                                            deployments: (data.deployments || []).map((d) => ({
                                                                id: d.id,
                                                                application: d.application,
                                                                status: d.status || 'deploying',
                                                                externalJobId: d.externalJobId,
                                                            })),
                                                            monitorUrl: data.monitorUrl || '',
                                                            iterationId: iteration.id,
                                                        });
                                                    } catch (e) {
                                                        console.error('Failed to load deployment progress:', e);
                                                    }
                                                }}
                                                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors whitespace-nowrap"
                                            >
                                                <Loader2 size={14} className="animate-spin" /> {t('iteration.deploy.viewProgress')}
                                            </button>
                                        )}
                                        {normalizeIterationStatus(iteration.status) === 'Published' && (
                                            iteration.notificationSentAt ? (
                                                <span className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-gray-400 whitespace-nowrap"><Check size={14} /> {t('roadmap.release.actions.notificationSent') || '已通知'}</span>
                                            ) : (
                                                <button onClick={(e) => { e.stopPropagation(); setNotifyConfirmTarget(iteration); }} className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-green-600 bg-green-50 border border-green-200 rounded hover:bg-green-100 transition-colors shadow-sm whitespace-nowrap"><Mail size={14} /> {t('roadmap.release.actions.sendNotification') || '发送通知'}</button>
                                            )
                                        )}
                                        <button onClick={(e) => { e.stopPropagation(); handleEditIteration(iteration); }} className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors shadow-sm whitespace-nowrap"><Pencil size={14} /> {t('common.edit')}</button>
                                        <button onClick={(e) => { e.stopPropagation(); handleDeleteIteration(iteration.id); }} className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors shadow-sm whitespace-nowrap"><Trash2 size={14} /> {t('common.delete')}</button>
                                    </div>
                                </td>
                            </tr>
                            );
                        })}
                        {!loadingIterations && filteredIterations.length === 0 && (
                            <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500">{t('iteration.empty.title')}</td></tr>
                        )}
                        {(loading || loadingIterations) && (
                            <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500">{t('iteration.loading')}</td></tr>
                        )}
                    </tbody>
                </table>
            </div>

            <IterationDrawer
                isOpen={isIterationDrawerOpen}
                onClose={handleCloseIterationDrawer}
                iteration={editingIteration}
                customers={customers}
                onSave={handleSaveIteration}
                onDelete={handleDeleteIterationFromDrawer}
            />

            <DeployDialog
                isOpen={!!deployDialogIteration}
                onClose={() => setDeployDialogIteration(null)}
                iterationId={deployDialogIteration?.id || ''}
                iterationName={deployDialogIteration?.name || ''}
                onDeployTriggered={(result: any) => {
                    const itId = deployDialogIteration?.id || '';
                    setDeployDialogIteration(null);
                    const deployments: DeploymentItem[] = (result.deployments || []).map((d: any) => ({
                        id: d.id,
                        application: d.application,
                        status: d.status || 'deploying',
                        externalJobId: d.externalJobId,
                    }));
                    if (deployments.length === 0) {
                        deployments.push({ id: result.id, application: result.application || '', status: result.status || 'deploying' });
                    }
                    setProgressModalData({
                        deployments,
                        monitorUrl: result.monitorUrl || '',
                        iterationId: itId,
                    });
                }}
            />

            {progressModalData && (
                <DeployProgressModal
                    isOpen={!!progressModalData}
                    onClose={() => setProgressModalData(null)}
                    deployments={progressModalData.deployments}
                    monitorUrl={progressModalData.monitorUrl}
                    iterationId={progressModalData.iterationId}
                    onCompleted={() => {
                        setProgressModalData(null);
                        void loadIterationsData();
                    }}
                />
            )}

            <EmailVerificationDialog
                isOpen={isEmailVerificationOpen}
                title={t('iteration.confirm.deleteTitle')}
                message={t('iteration.confirm.deleteMessage')}
                userEmail={user?.email || ''}
                onConfirm={handleConfirmDeleteIteration}
                onCancel={() => {
                    setIsEmailVerificationOpen(false);
                    setIterationToDelete(null);
                }}
                onSendCode={handleSendVerificationCode}
            />

            <ConfirmDialog
                isOpen={!!notifyConfirmTarget}
                title={t('roadmap.release.sendConfirmTitle') || '发送上线通知'}
                message={
                    notifyConfirmTarget
                        ? (t('roadmap.release.sendConfirmMessage') || '确定要向全员发送「{product} - {version}」的上线通知邮件吗？')
                            .replace('{product}', notifyConfirmTarget.name || '')
                            .replace('{version}', notifyConfirmTarget.version || '')
                        : ''
                }
                variant="info"
                confirmText={t('roadmap.release.sendConfirmBtn') || '确认发送'}
                onConfirm={handleSendNotification}
                onCancel={() => setNotifyConfirmTarget(null)}
            />
        </div>
    );
};

export default ProductIterationsTab;
