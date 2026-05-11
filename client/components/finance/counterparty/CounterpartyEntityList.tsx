import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Users, Download, Upload, Building2 } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { api } from '../../../services/api';
import StandardCardList from '../../uicontrols/StandardCardList';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import CounterpartyEntityDrawer, { CounterpartyListRow } from './CounterpartyEntityDrawer';
import { entityTypeLabel } from './counterpartyLabels';
import { fillTemplate } from '../employeeLoan/employeeLoanLabels';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';

const CounterpartyEntityList: React.FC = () => {
    const { t } = useLanguage();
    const [rows, setRows] = useState<CounterpartyListRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [isNew, setIsNew] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [importing, setImporting] = useState(false);
    const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const fileRef = useRef<HTMLInputElement>(null);

    const loadRows = useCallback(async () => {
        setLoading(true);
        try {
            const data = await api.getCounterpartyEntities();
            setRows(Array.isArray(data) ? data : []);
        } catch (e) {
            console.error(e);
            setRows([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadRows();
    }, [loadRows]);

    const openNew = () => {
        setIsNew(true);
        setEditingId(null);
        setDrawerOpen(true);
    };

    const openEdit = (id: number) => {
        setIsNew(false);
        setEditingId(id);
        setDrawerOpen(true);
    };

    const handleExport = async () => {
        setBanner(null);
        setExporting(true);
        try {
            await api.exportCounterpartyEntitiesToFile();
            setBanner({ type: 'ok', text: t('counterparty.import.exportDone') });
        } catch (e: unknown) {
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : t('counterparty.list.saveFailed');
            setBanner({ type: 'err', text: msg });
        } finally {
            setExporting(false);
        }
    };

    const handleImportFile = async (file: File | null) => {
        if (!file) return;
        setBanner(null);
        setImporting(true);
        try {
            const text = await file.text();
            const parsed = JSON.parse(text) as unknown;
            const result = await api.importCounterpartyEntities(parsed);
            const errCount = Array.isArray(result?.errors) ? result.errors.length : 0;
            const parts = [
                fillTemplate(t, 'counterparty.import.resultLine', {
                    entities: String(result?.entitiesCreated ?? 0),
                    accounts: String(result?.accountsCreated ?? 0)
                })
            ];
            if (errCount > 0) {
                parts.push(
                    fillTemplate(t, 'counterparty.import.errorsLine', { n: String(errCount) })
                );
            }
            setBanner({
                type: errCount > 0 ? 'err' : 'ok',
                text: parts.join(' ')
            });
            void loadRows();
        } catch (e: unknown) {
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : t('counterparty.import.parseFailed');
            setBanner({ type: 'err', text: msg });
        } finally {
            setImporting(false);
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const filteredRows = rows.filter((r) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
            r.name.toLowerCase().includes(q) ||
            r.remark?.toLowerCase().includes(q) ||
            entityTypeLabel(t, r.entityType).toLowerCase().includes(q)
        );
    });

    const headerActions = (
        <div className="flex items-center gap-2">
            <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
            />
            <CardListActionButton
                variant="secondary"
                icon={<Download size={16} />}
                label={t('counterparty.list.export')}
                onClick={() => void handleExport()}
                disabled={exporting || importing}
            />
            <CardListActionButton
                variant="secondary"
                icon={<Upload size={16} />}
                label={t('counterparty.list.import')}
                onClick={() => fileRef.current?.click()}
                disabled={exporting || importing}
            />
            <CardListActionButton
                variant="primary"
                icon={<Plus size={18} />}
                label={t('counterparty.list.new')}
                onClick={openNew}
                disabled={importing}
            />
        </div>
    );

    const typeBadgeClass = (entityType: string) => {
        switch (entityType) {
            case 'CUSTOMER':
                return 'bg-blue-50 text-blue-700 border-blue-200';
            case 'SUPPLIER':
                return 'bg-violet-50 text-violet-700 border-violet-200';
            default:
                return 'bg-green-50 text-green-700 border-green-200';
        }
    };

    return (
        <>
            <StandardCardList
                title={t('counterparty.list.title')}
                subtitle={t('counterparty.list.subtitle')}
                titleIcon={<Users className="text-blue-600" size={24} />}
                searchPlaceholder={t('counterparty.list.col.name')}
                searchValue={searchQuery}
                onSearchChange={setSearchQuery}
                onSearchClear={() => setSearchQuery('')}
                headerActions={headerActions}
            >
                {banner ? (
                    <div className={`mx-5 mt-4 rounded-lg border px-4 py-3 text-sm ${
                        banner.type === 'ok'
                            ? 'border-green-200 bg-green-50 text-green-800'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}>
                        {banner.text}
                    </div>
                ) : null}

                {loading ? (
                    <div className="p-10 text-center text-gray-500">{t('expense.common.loading')}</div>
                ) : filteredRows.length === 0 ? (
                    <div className="p-10 text-center text-gray-400">
                        <Users size={40} className="mx-auto mb-2 opacity-40" />
                        <p className="text-sm">{rows.length === 0 ? t('counterparty.list.empty') : t('counterparty.list.noMatch') || 'No matching counterparties.'}</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto flex-1">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                    <th className="px-6 py-4 font-medium">{t('counterparty.list.col.name')}</th>
                                    <th className="px-6 py-4 font-medium">{t('counterparty.list.col.description') || t('counterparty.list.col.remark')}</th>
                                    <th className="px-6 py-4 font-medium">{t('counterparty.list.col.type')}</th>
                                    <th className="px-6 py-4 font-medium w-[364px]">{t('counterparty.list.col.bankAccount')}</th>
                                    <th className="px-6 py-4 font-medium">{t('counterparty.list.col.createdBy')}</th>
                                    <th className="px-6 py-4 font-medium w-[140px]" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredRows.map((r) => (
                                    <tr
                                        key={r.id}
                                        className="hover:bg-indigo-50/30 transition-colors cursor-pointer group"
                                        onClick={() => openEdit(r.id)}
                                    >
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="inline-flex w-8 h-8 items-center justify-center rounded-full bg-blue-50 text-blue-600 shrink-0">
                                                    <Building2 size={16} />
                                                </span>
                                                <span className="font-medium text-gray-900 whitespace-normal break-all" title={r.name}>
                                                    {r.name}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700">
                                            <span className="block truncate" title={r.remark || '-'}>
                                                {r.remark || '-'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-sm">
                                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${typeBadgeClass(r.entityType)}`}>
                                                {entityTypeLabel(t, r.entityType)}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700">
                                            <span className="block truncate" title={r.bankAccountDisplay || '-'}>
                                                {r.bankAccountDisplay || '-'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700">
                                            <UserNameAvatar
                                                name={r.createdByUserName}
                                                avatarUrl={r.createdByUserAvatarUrl}
                                                textClassName="text-sm text-gray-700"
                                                avatarSize={24}
                                            />
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="opacity-0 group-hover:opacity-100 transition-opacity" />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </StandardCardList>

            <CounterpartyEntityDrawer
                open={drawerOpen}
                entityId={editingId}
                isNew={isNew}
                onClose={() => {
                    setDrawerOpen(false);
                    setEditingId(null);
                    setIsNew(false);
                }}
                onSaved={() => void loadRows()}
            />
        </>
    );
};

export default CounterpartyEntityList;
