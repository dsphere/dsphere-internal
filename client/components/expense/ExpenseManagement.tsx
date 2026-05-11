import React, { useCallback, useEffect, useMemo } from 'react';
import { Banknote, FileText, Receipt, Users } from 'lucide-react';
import { Routes, Route, useNavigate, useLocation, Navigate, useParams } from 'react-router-dom';
import ExpenseClaimList from './ExpenseClaimList';
import EmployeeLoanList from '../finance/employeeLoan/EmployeeLoanList';
import CounterpartyEntityList from '../finance/counterparty/CounterpartyEntityList';
import InvoiceList from './InvoiceList';
import ExpenseSettingsPage from './ExpenseSettingsPage';
import TabSelector from '../uicontrols/TabSelector';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { canViewPageTab } from '../../utils/accessControl';
import { EXPENSE_TAB_KEY, type ExpenseTabId } from '../../constants/permissions';

const EXPENSE_TAB_PATH: Record<ExpenseTabId, string> = {
    INVOICES: '/expense/invoices',
    CLAIMS: '/expense/claims',
    EMPLOYEE_LOANS: '/expense/employee-loans',
    COUNTERPARTY: '/expense/counterparty-entities'
};

const ExpenseManagement: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const allowedExpenseTabs = useMemo(() => {
        const all: ExpenseTabId[] = ['INVOICES', 'CLAIMS', 'EMPLOYEE_LOANS', 'COUNTERPARTY'];
        return all.filter((id) => canViewPageTab(user, EXPENSE_TAB_KEY, id));
    }, [user]);
    const navigate = useNavigate();
    const location = useLocation();

    // Determine active tab based on path
    const getActiveTab = () => {
        const path = location.pathname;
        if (path.includes('/settings')) return 'SETTINGS';
        if (path.includes('/invoices')) return 'INVOICES';
        if (path.includes('/claims')) return 'CLAIMS';
        if (path.includes('/reports')) return 'CLAIMS';
        if (path.includes('/employee-loans')) return 'EMPLOYEE_LOANS';
        if (path.includes('/counterparty-entities')) return 'COUNTERPARTY';
        return 'INVOICES'; // Default
    };

    const activeTab = getActiveTab();

    useEffect(() => {
        if (allowedExpenseTabs.length === 0) return;
        if (activeTab === 'SETTINGS') return;
        const mainIds: ExpenseTabId[] = ['INVOICES', 'CLAIMS', 'EMPLOYEE_LOANS', 'COUNTERPARTY'];
        if (mainIds.includes(activeTab as ExpenseTabId) && !allowedExpenseTabs.includes(activeTab as ExpenseTabId)) {
            navigate(EXPENSE_TAB_PATH[allowedExpenseTabs[0]], { replace: true });
        }
    }, [activeTab, allowedExpenseTabs, navigate]);

    const handleExpenseTabChange = useCallback(
        (id: string) => {
            const path = EXPENSE_TAB_PATH[id as ExpenseTabId];
            if (path) navigate(path);
        },
        [navigate]
    );

    const expenseTabSelectorTabs = useMemo(
        () =>
            [
                { id: 'INVOICES' as ExpenseTabId, label: t('expense.tab.invoices'), icon: <FileText size={18} /> },
                { id: 'CLAIMS' as ExpenseTabId, label: t('expense.tab.claims'), icon: <Banknote size={18} /> },
                { id: 'EMPLOYEE_LOANS' as ExpenseTabId, label: t('expense.tab.employeeLoans'), icon: <Banknote size={18} /> },
                { id: 'COUNTERPARTY' as ExpenseTabId, label: t('expense.tab.counterpartyEntities'), icon: <Users size={18} /> },
            ].filter((tab) => allowedExpenseTabs.includes(tab.id)),
        [allowedExpenseTabs, t]
    );

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Header & Tabs */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                        <Receipt className="text-indigo-600" size={24} />
                        {t('expense.title')}
                    </h1>
                    <p className="text-gray-500 text-sm mt-1">{t('expense.description')}</p>
                </div>

                {allowedExpenseTabs.length > 1 ? (
                    <TabSelector
                        tabs={expenseTabSelectorTabs}
                        activeTab={activeTab === 'SETTINGS' ? '' : activeTab}
                        onTabChange={handleExpenseTabChange}
                    />
                ) : null}
            </div>

            {/* Content */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <Routes>
                    <Route index element={<Navigate to="/expense/invoices" replace />} />
                    <Route path="invoices" element={<InvoiceList />} />
                    <Route path="claims" element={<ExpenseClaimList />} />
                <Route path="claims/:id" element={<ExpenseClaimList />} />
                <Route path="reports" element={<Navigate to="/expense/claims?claimView=myReports&tab=my" replace />} />
                <Route path="reports/:id" element={<LegacyExpenseReportRedirect />} />
                <Route path="purchase-requests" element={<Navigate to="/expense/employee-loans" replace />} />
                <Route path="purchase-requests/:id" element={<Navigate to="/expense/employee-loans" replace />} />
                <Route path="counterparty-entities" element={<CounterpartyEntityList />} />
                <Route path="employee-loans/writeoff/:writeoffId" element={<Navigate to="/expense/employee-loans" replace />} />
                <Route path="employee-loans/:id" element={<EmployeeLoanList />} />
                <Route path="employee-loans" element={<EmployeeLoanList />} />
                <Route path="settings" element={<ExpenseSettingsPage />} />
                </Routes>
            </div>
        </div>
    );
};

const LegacyExpenseReportRedirect: React.FC = () => {
    const { id } = useParams();
    const next = new URLSearchParams({
        claimView: 'myReports',
        tab: 'my'
    });
    if (id) next.set('reportId', id);
    return <Navigate to={`/expense/claims?${next.toString()}`} replace />;
};

export default ExpenseManagement;
