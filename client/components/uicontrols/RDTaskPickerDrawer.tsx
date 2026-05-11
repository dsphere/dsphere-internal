import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, Loader2, Search } from 'lucide-react';
import { api } from '../../services/api';
import { MemberSimpleDirectoryMember, RDTask, RDTaskFollowUp } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from './StandardDrawer';
import UserNameAvatar from './UserNameAvatar';

interface RDTaskPickerDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    tasks: RDTask[];
    selectedTaskIds: string[];
    onApply: (selectedIds: string[]) => void;
    title?: string;
    onSearch?: (query: string) => Promise<void>;
    isSearching?: boolean;
}

const RDTaskPickerDrawer: React.FC<RDTaskPickerDrawerProps> = ({
    isOpen,
    onClose,
    tasks,
    selectedTaskIds,
    onApply,
    title = 'R&D Task Picker',
    onSearch,
    isSearching = false,
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string, fallback?: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        return fallback || key;
    };

    const [search, setSearch] = useState('');
    const [productLineFilter, setProductLineFilter] = useState('');
    const [ownerFilter, setOwnerFilter] = useState('');
    const [localSelectedIds, setLocalSelectedIds] = useState<string[]>([]);
    const [baselineSelectedIds, setBaselineSelectedIds] = useState<string[]>([]);
    const [memberDirectory, setMemberDirectory] = useState<MemberSimpleDirectoryMember[]>([]);
    const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const handleSearchChange = useCallback((value: string) => {
        setSearch(value);
        if (onSearch) {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
            searchTimeoutRef.current = setTimeout(() => {
                void onSearch(value);
            }, 300);
        }
    }, [onSearch]);

    useEffect(() => {
        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
        };
    }, []);

    const [previewTask, setPreviewTask] = useState<RDTask | null>(null);
    const [isPreviewDrawerOpen, setIsPreviewDrawerOpen] = useState(false);
    const [previewTab, setPreviewTab] = useState<'DETAIL' | 'FOLLOWUP'>('DETAIL');
    const [previewFollowUps, setPreviewFollowUps] = useState<RDTaskFollowUp[]>([]);
    const [previewFollowUpsLoading, setPreviewFollowUpsLoading] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setSearch('');
        setProductLineFilter('');
        setOwnerFilter('');
        setLocalSelectedIds(selectedTaskIds);
        setBaselineSelectedIds(selectedTaskIds);
        setPreviewTask(null);
        setIsPreviewDrawerOpen(false);
        setPreviewTab('DETAIL');
        setPreviewFollowUps([]);
    }, [isOpen, selectedTaskIds]);

    useEffect(() => {
        let active = true;
        if (!isOpen) return;
        void api.getMemberSimpleDirectory()
            .then((rows) => {
                if (!active) return;
                setMemberDirectory(Array.isArray(rows) ? rows : []);
            })
            .catch(() => {
                if (!active) return;
                setMemberDirectory([]);
            });
        return () => { active = false; };
    }, [isOpen]);

    const memberById = useMemo(() => {
        const map = new Map<string, MemberSimpleDirectoryMember>();
        memberDirectory.forEach((m) => {
            const key = String(m?.id || '').trim();
            if (key) map.set(key, m);
        });
        return map;
    }, [memberDirectory]);

    const resolveOwnerView = (task: RDTask) => {
        const ownerId = String(task.assignedTo || '').trim();
        const member = ownerId ? memberById.get(ownerId) : undefined;
        const name = String(task.assignedToName || member?.name || '').trim() || '-';
        const avatarUrl = String(member?.avatarUrl || '').trim() || null;
        return { name, avatarUrl };
    };

    const productLineOptions = useMemo(() => {
        const set = new Set<string>();
        (tasks || []).forEach((task) => {
            const value = String(task.productLineName || '').trim();
            if (value) set.add(value);
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [tasks]);

    const ownerOptions = useMemo(() => {
        const set = new Set<string>();
        (tasks || []).forEach((task) => {
            const view = resolveOwnerView(task);
            if (view.name && view.name !== '-') set.add(view.name);
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [tasks, memberById]);

    const filteredTasks = useMemo(() => {
        const keyword = search.trim().toLowerCase();
        return (tasks || []).filter((task) => {
            const ownerView = resolveOwnerView(task);
            const productLineName = String(task.productLineName || '').trim();
            if (!keyword) return true;
            const keywordMatched = (
                String(task.title || '').toLowerCase().includes(keyword) ||
                String(task.id || '').toLowerCase().includes(keyword) ||
                String(ownerView.name || '').toLowerCase().includes(keyword) ||
                String(productLineName || '').toLowerCase().includes(keyword)
            );
            if (!keywordMatched) return false;
            return true;
        });
    }, [tasks, search, memberById]);

    const filteredTasksByColumns = useMemo(() => {
        return filteredTasks.filter((task) => {
            const ownerView = resolveOwnerView(task);
            const productLineName = String(task.productLineName || '').trim();
            if (productLineFilter && productLineName !== productLineFilter) return false;
            if (ownerFilter && ownerView.name !== ownerFilter) return false;
            return true;
        });
    }, [filteredTasks, productLineFilter, ownerFilter, memberById]);

    const pendingAddCount = useMemo(() => {
        const baseline = new Set(baselineSelectedIds);
        return localSelectedIds.filter((id) => !baseline.has(id)).length;
    }, [localSelectedIds, baselineSelectedIds]);

    const openTaskPreview = (task: RDTask) => {
        setPreviewTask(task);
        setPreviewTab('DETAIL');
        setIsPreviewDrawerOpen(true);
    };

    useEffect(() => {
        let mounted = true;
        const loadPreviewFollowUps = async () => {
            if (!previewTask?.id || !isPreviewDrawerOpen) {
                setPreviewFollowUps([]);
                return;
            }
            try {
                setPreviewFollowUpsLoading(true);
                const list = await api.getRDTaskFollowUps(previewTask.id);
                if (!mounted) return;
                setPreviewFollowUps(Array.isArray(list) ? list : []);
            } catch (error) {
                if (mounted) setPreviewFollowUps([]);
            } finally {
                if (mounted) setPreviewFollowUpsLoading(false);
            }
        };

        loadPreviewFollowUps();
        return () => {
            mounted = false;
        };
    }, [previewTask?.id, isPreviewDrawerOpen]);

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={title}
                subtitle={`${t('roadmap.release.rdTaskPicker.alreadyLinked', 'Already linked')}: ${baselineSelectedIds.length} | ${t('roadmap.release.rdTaskPicker.pendingAdd', 'Pending add')}: ${pendingAddCount}`}
                widthClass="WideDrawerWidth"
                headerIcon={<History size={20} />}
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel', 'Cancel'),
                        onClick: onClose,
                        variant: 'secondary',
                    },
                    {
                        id: 'add',
                        label: t('common.add', 'Add'),
                        onClick: () => {
                            onApply(localSelectedIds);
                            onClose();
                        },
                        variant: 'primary',
                    },
                ]}
            >
                <div className="-mx-6 -mt-6 flex flex-col min-h-0">
                    <div className="px-6 py-3 bg-white border-b border-gray-200 shrink-0">
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="relative w-full md:w-80">
                                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => handleSearchChange(e.target.value)}
                                    placeholder={t('roadmap.release.rdTaskPicker.searchPlaceholder', 'Search by title, owner, or ID')}
                                    className="w-full pl-9 pr-3 py-2 border border-gray-200 bg-white rounded-lg text-sm text-gray-800 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                                />
                                {isSearching && (
                                    <Loader2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />
                                )}
                            </div>
                            <select
                                value={productLineFilter}
                                onChange={(e) => setProductLineFilter(e.target.value)}
                                className="h-9 min-w-[180px] px-3 border border-gray-200 rounded-lg text-sm text-gray-700 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                            >
                                <option value="">{t('roadmap.release.rdTaskPicker.productLine', 'Product Line')} ({t('common.all', 'All')})</option>
                                {productLineOptions.map((name) => (
                                    <option key={name} value={name}>{name}</option>
                                ))}
                            </select>
                            <select
                                value={ownerFilter}
                                onChange={(e) => setOwnerFilter(e.target.value)}
                                className="h-9 min-w-[180px] px-3 border border-gray-200 rounded-lg text-sm text-gray-700 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                            >
                                <option value="">{t('roadmap.release.rdTaskPicker.owner', 'Owner')} ({t('common.all', 'All')})</option>
                                {ownerOptions.map((name) => (
                                    <option key={name} value={name}>{name}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="overflow-auto bg-white flex-1">
                        <table className="w-full text-left border-collapse table-fixed">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                                    <th className="px-6 py-4 font-medium">{t('roadmap.release.rdTaskPicker.link', 'Link')}</th>
                                    <th className="px-6 py-4 font-medium w-[22%]">{t('roadmap.release.rdTaskPicker.title', 'Title')}</th>
                                    <th className="px-6 py-4 font-medium">{t('roadmap.release.rdTaskPicker.productLine', 'Product Line')}</th>
                                    <th className="px-6 py-4 font-medium">{t('roadmap.release.rdTaskPicker.owner', 'Owner')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredTasksByColumns.map((task) => {
                                    const checked = localSelectedIds.includes(task.id);
                                    const ownerView = resolveOwnerView(task);
                                    return (
                                        <tr
                                            key={task.id}
                                            className="hover:bg-blue-50/30 cursor-pointer"
                                            onClick={() => openTaskPreview(task)}
                                        >
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => {
                                                        setLocalSelectedIds((prev) =>
                                                            checked ? prev.filter((id) => id !== task.id) : [...prev, task.id]
                                                        );
                                                    }}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                                />
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700 w-[22%]">
                                                <div className="font-medium text-gray-800 truncate max-w-[220px]" title={task.title}>
                                                    {task.title}
                                                </div>
                                                <div className="text-xs text-gray-500">{task.id}</div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                <span className="inline-flex items-center gap-2 min-w-0">
                                                    {task.productLineLogoUrl ? (
                                                        <img
                                                            src={task.productLineLogoUrl}
                                                            alt={task.productLineName || 'Product Line'}
                                                            className="w-5 h-5 rounded object-contain border border-gray-200 bg-white shrink-0"
                                                        />
                                                    ) : null}
                                                    <span className="truncate">{task.productLineName || '-'}</span>
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                <UserNameAvatar
                                                    name={ownerView.name}
                                                    avatarUrl={ownerView.avatarUrl || undefined}
                                                    avatarSize={20}
                                                    textClassName="text-sm text-gray-700"
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                                {filteredTasksByColumns.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-14 text-center text-sm text-gray-400">
                                            {t('roadmap.release.rdTaskPicker.noTasks', 'No RD tasks found.')}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </StandardDrawer>

            {previewTask && (
                <StandardDrawer
                    isOpen={isPreviewDrawerOpen}
                    onClose={() => setIsPreviewDrawerOpen(false)}
                    title={t('roadmap.release.rdTaskPicker.rdTask', 'RD Task')}
                    subtitle={previewTask.id}
                    widthClass="md:w-[460px]"
                    zIndexClass="z-[60]"
                    headerTabItems={[
                        {
                            id: 'DETAIL',
                            label: t('common.detail', 'Detail'),
                            isActive: previewTab === 'DETAIL',
                            onClick: () => setPreviewTab('DETAIL'),
                        },
                        {
                            id: 'FOLLOWUP',
                            label: t('roadmap.release.rdTaskPicker.followUp', 'Follow Up'),
                            isActive: previewTab === 'FOLLOWUP',
                            onClick: () => setPreviewTab('FOLLOWUP'),
                        },
                    ]}
                >
                    {previewTab === 'DETAIL' && (
                        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
                            <div>
                                <div className="text-xs uppercase tracking-wider text-gray-500 font-semibold">{t('roadmap.release.rdTaskPicker.title', 'Title')}</div>
                                <div className="mt-1 text-sm text-gray-900">{previewTask.title || '-'}</div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-gray-500 font-semibold">{t('roadmap.release.rdTaskPicker.status', 'Status')}</div>
                                    <div className="mt-1 text-sm text-gray-900">{previewTask.status || '-'}</div>
                                </div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-gray-500 font-semibold">{t('roadmap.release.rdTaskPicker.priority', 'Priority')}</div>
                                    <div className="mt-1 text-sm text-gray-900">{previewTask.priority || '-'}</div>
                                </div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-gray-500 font-semibold">{t('roadmap.release.rdTaskPicker.owner', 'Owner')}</div>
                                    <div className="mt-1 text-sm text-gray-900">{previewTask.assignedToName || '-'}</div>
                                </div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-gray-500 font-semibold">{t('roadmap.release.rdTaskPicker.productLine', 'Product Line')}</div>
                                    <div className="mt-1 text-sm text-gray-900">{previewTask.productLineName || '-'}</div>
                                </div>
                            </div>
                            <div>
                                <div className="text-xs uppercase tracking-wider text-gray-500 font-semibold">{t('roadmap.release.rdTaskPicker.description', 'Description')}</div>
                                <div
                                    className="mt-1 text-sm text-gray-900 leading-6"
                                    dangerouslySetInnerHTML={{ __html: previewTask.description || '<span class="text-gray-400">-</span>' }}
                                />
                            </div>
                        </div>
                    )}
                    {previewTab === 'FOLLOWUP' && (
                        <div className="bg-white border border-gray-200 rounded-xl p-4">
                            {previewFollowUpsLoading ? (
                                <div className="py-8 text-center text-sm text-gray-500">{t('roadmap.release.rdTaskPicker.loadingFollowUps', 'Loading follow ups...')}</div>
                            ) : previewFollowUps.length === 0 ? (
                                <div className="py-8 text-center text-sm text-gray-400">{t('roadmap.release.rdTaskPicker.noFollowUps', 'No follow ups.')}</div>
                            ) : (
                                <div className="space-y-3">
                                    {previewFollowUps.map((item) => (
                                        <div key={item.id} className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                                            <div className="text-xs text-gray-500 mb-1">
                                                {item.userName || '-'} • {item.createdAt ? new Date(item.createdAt).toLocaleString() : '-'}
                                            </div>
                                            <div
                                                className="text-sm text-gray-800 leading-6"
                                                dangerouslySetInnerHTML={{ __html: item.content || '<span class="text-gray-400">-</span>' }}
                                            />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </StandardDrawer>
            )}
        </>
    );
};

export default RDTaskPickerDrawer;
