import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Banknote } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useAuth } from '../../../contexts/useAuth';
import { useNotification } from '../../../contexts/useNotification';
import { api } from '../../../services/api';
import StandardCardList from '../../uicontrols/StandardCardList';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import EmployeeLoanDrawer, { EmployeeLoanAdvanceRow } from './EmployeeLoanDrawer';
import EmployeeLoanAdvancesTable from './components/EmployeeLoanAdvancesTable';
import { employeeLoanStatusBadgeClass, employeeLoanStatusIcon } from './employeeLoanStatusUi';

const EmployeeLoanList: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const { id: advanceRouteId } = useParams<{ id?: string }>();
    const [searchParams, setSearchParams] = useSearchParams();

    const [rows, setRows] = useState<EmployeeLoanAdvanceRow[]>([]);
    const [counterpartyNameByEntityId, setCounterpartyNameByEntityId] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);

    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editing, setEditing] = useState<EmployeeLoanAdvanceRow | null>(null);
    const [isNew, setIsNew] = useState(false);
    const [downloadingAdvanceId, setDownloadingAdvanceId] = useState<string | null>(null);

    const pendingAdvanceRouteIdRef = useRef<string | null>(null);

    const currentQuery = useMemo(() => {
        const next = new URLSearchParams(searchParams);
        next.delete('panel');
        return next.toString();
    }, [searchParams]);
    const currentSearch = currentQuery ? `?${currentQuery}` : '';

    useEffect(() => {
        if (searchParams.get('tab') === 'approval') {
            navigate('/approval-center?tab=tasks', { replace: true });
        }
    }, [searchParams, navigate]);

    const loadRows = useCallback(async () => {
        try {
            setLoading(true);
            const data = await api.getEmployeeLoanAdvances();
            setRows(Array.isArray(data) ? data : []);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadRows();
    }, [loadRows]);

    useEffect(() => {
        if (advanceRouteId === 'new') {
            setIsNew(true);
            setEditing(null);
            setDrawerOpen(true);
        } else if (advanceRouteId) {
            setIsNew(false);
            const hit = rows.find((r) => String(r.id) === String(advanceRouteId));
            if (hit) {
                if (pendingAdvanceRouteIdRef.current === String(advanceRouteId)) {
                    pendingAdvanceRouteIdRef.current = null;
                }
                setEditing(hit);
                setDrawerOpen(true);
            } else if (pendingAdvanceRouteIdRef.current === String(advanceRouteId)) {
                setDrawerOpen(true);
            } else if (rows.length > 0) {
                setDrawerOpen(false);
            }
        } else if (!advanceRouteId) {
            setDrawerOpen(false);
            setEditing(null);
            setIsNew(false);
        }
    }, [advanceRouteId, rows]);

    useEffect(() => {
        if (!searchParams.has('panel')) return;
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.delete('panel');
                return next;
            },
            { replace: true }
        );
    }, [searchParams, setSearchParams]);

    const myRows = useMemo(
        () => rows.filter((r) => String(r.userId) === String(user?.id)),
        [rows, user?.id]
    );

    useEffect(() => {
        const rowsNeedingFallbackName = myRows.filter((row) => {
            const hasSnapshotName = Boolean(
                String(row.payeeSnapshot?.displayPayee || '').trim() ||
                String(row.payeeSnapshot?.entityName || '').trim()
            );
            return !hasSnapshotName && row.counterpartyEntityId != null;
        });

        const entityIds = Array.from(
            new Set(
                rowsNeedingFallbackName
                    .map((row) => String(row.counterpartyEntityId || '').trim())
                    .filter(Boolean)
                    .filter((id) => !counterpartyNameByEntityId[id])
            )
        );

        if (entityIds.length === 0) return;

        let cancelled = false;
        void Promise.all(
            entityIds.map(async (id) => {
                try {
                    const detail = await api.getCounterpartyEntityById(id);
                    const name = String(detail?.name || '').trim();
                    return [id, name] as const;
                } catch (error) {
                    console.error('Failed to load counterparty name for list row', error);
                    return [id, ''] as const;
                }
            })
        ).then((entries) => {
            if (cancelled) return;
            setCounterpartyNameByEntityId((prev) => {
                const next = { ...prev };
                for (const [id, name] of entries) {
                    if (name) next[id] = name;
                }
                return next;
            });
        });

        return () => {
            cancelled = true;
        };
    }, [myRows, counterpartyNameByEntityId]);

    const closeAdvanceDrawer = () => {
        pendingAdvanceRouteIdRef.current = null;
        setDrawerOpen(false);
        setEditing(null);
        setIsNew(false);
        navigate(`/expense/employee-loans${currentSearch}`);
    };

    const handleAdvanceCreated = useCallback(
        (row: EmployeeLoanAdvanceRow) => {
            pendingAdvanceRouteIdRef.current = String(row.id);
            setIsNew(false);
            setEditing(row);
            navigate(`/expense/employee-loans/${row.id}${currentSearch}`, { replace: true });
        },
        [navigate, currentSearch]
    );

    const handleDownloadAdvancePdf = useCallback(
        async (id: string) => {
            setDownloadingAdvanceId(id);
            try {
                await api.downloadEmployeeLoanAdvancePdf(id, 'zh');
                showNotification(t('expense.notification.downloadSuccess') || '下载成功', 'success');
            } catch (error) {
                console.error('Failed to download employee loan advance PDF', error);
                showNotification(t('expense.notification.downloadFailed') || '下载失败', 'error');
            } finally {
                setDownloadingAdvanceId(null);
            }
        },
        [showNotification, t]
    );

    const headerActions = (
        <CardListActionButton
            variant="primary"
            icon={<Plus size={18} />}
            label={t('employeeLoan.addAdvance')}
            onClick={() => {
                setIsNew(true);
                setEditing(null);
                setDrawerOpen(true);
                navigate(`new${currentSearch}`);
            }}
            className="whitespace-nowrap"
        />
    );

    const isListLoading = loading;
    const activeRows = myRows;

    return (
        <>
            <StandardCardList
                title={t('expense.tab.employeeLoans')}
                subtitle={t('employeeLoan.subtitle')}
                titleIcon={<Banknote className="text-blue-600" size={24} />}
                headerActions={headerActions}
            >
                {isListLoading ? (
                    <div className="p-10 text-center text-gray-500">{t('expense.common.loading')}</div>
                ) : activeRows.length === 0 ? (
                    <div className="p-10 text-center text-gray-400">
                        <div className="mb-2">
                            <Banknote size={40} className="mx-auto opacity-40" />
                        </div>
                        <p className="text-sm">{t('employeeLoan.empty')}</p>
                    </div>
                ) : (
                    <EmployeeLoanAdvancesTable
                        rows={myRows}
                        t={t}
                        onRowClick={(r) => {
                            setIsNew(false);
                            setEditing(r);
                            setDrawerOpen(true);
                            navigate(`${r.id}${currentSearch}`);
                        }}
                        statusBadge={employeeLoanStatusBadgeClass}
                        statusIcon={employeeLoanStatusIcon}
                        counterpartyNameByEntityId={counterpartyNameByEntityId}
                        onDownloadPdf={handleDownloadAdvancePdf}
                        downloadingId={downloadingAdvanceId}
                    />
                )}
            </StandardCardList>

            <EmployeeLoanDrawer
                open={drawerOpen}
                advance={editing}
                isNew={isNew}
                onClose={closeAdvanceDrawer}
                onSaved={() => void loadRows()}
                onAdvanceCreated={handleAdvanceCreated}
            />
        </>
    );
};

export default EmployeeLoanList;
