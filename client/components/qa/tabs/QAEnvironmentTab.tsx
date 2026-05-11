import React, { useEffect, useState } from 'react';
import { Plus, Search, Server, ShieldUser } from 'lucide-react';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import { QAEnvironment, QAEnvironmentAccount } from '../../../types';

type PaginationState = { page: number; limit: number; total: number; totalPages: number };

interface QAEnvironmentTabProps {
    envListTab: 'environment' | 'accounts';
    setParam: (key: string, value?: string | null) => void;
    envSearchCommitted: string;
    onCommitEnvSearch: (query: string) => void;
    t: (key: string) => string;
    openCreateEnvironmentDrawer: () => void;
    openCreateAccountDrawer: () => void;
    environmentItems: QAEnvironment[];
    environmentAccounts: QAEnvironmentAccount[];
    environmentTotal: number;
    accountTotal: number;
    environmentPagination: PaginationState;
    accountPagination: PaginationState;
    onEnvironmentPageChange: (page: number) => void;
    onEnvironmentPageSizeChange: (limit: number) => void;
    onAccountPageChange: (page: number) => void;
    onAccountPageSizeChange: (limit: number) => void;
    openEditEnvironmentDrawer: (item: QAEnvironment) => void;
    openEditAccountDrawer: (item: QAEnvironmentAccount) => void;
    renderCreatedBy: (userId?: string | null, userName?: string | null, avatarUrl?: string | null) => React.ReactNode;
    stripHtml: (value?: string) => string;
}

const QAEnvironmentTab: React.FC<QAEnvironmentTabProps> = ({
    envListTab,
    setParam,
    envSearchCommitted,
    onCommitEnvSearch,
    t,
    openCreateEnvironmentDrawer,
    openCreateAccountDrawer,
    environmentItems,
    environmentAccounts,
    environmentTotal,
    accountTotal,
    environmentPagination,
    accountPagination,
    onEnvironmentPageChange,
    onEnvironmentPageSizeChange,
    onAccountPageChange,
    onAccountPageSizeChange,
    openEditEnvironmentDrawer,
    openEditAccountDrawer,
    renderCreatedBy,
    stripHtml
}) => {
    const [localSearch, setLocalSearch] = useState(envSearchCommitted);
    const toCellText = (value: unknown, fallback = '-'): string => {
        if (value == null) return fallback;
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            const normalized = String(value).trim();
            return normalized || fallback;
        }
        return fallback;
    };

    useEffect(() => {
        setLocalSearch(envSearchCommitted);
    }, [envSearchCommitted]);

    useEffect(() => {
        const handle = window.setTimeout(() => {
            if (localSearch.trim() === envSearchCommitted.trim()) return;
            onCommitEnvSearch(localSearch.trim());
        }, 400);
        return () => window.clearTimeout(handle);
    }, [localSearch, envSearchCommitted, onCommitEnvSearch]);

    return (
        <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col animate-fade-in">
            <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                    <div>
                        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                            <Server className="text-indigo-600" size={22} />
                            {t('qa.environment.title')}
                        </h2>
                        <p className="text-sm text-gray-600 mt-1">{t('qa.environment.subtitle')}</p>
                    </div>
                    <div className="flex items-center gap-3 w-full md:w-auto">
                        <div className="relative w-full md:w-80">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                            <input
                                type="text"
                                value={localSearch}
                                onChange={(e) => setLocalSearch(e.target.value)}
                                placeholder={t('qa.environment.search')}
                                className="w-full pl-10 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={envListTab === 'environment' ? openCreateEnvironmentDrawer : openCreateAccountDrawer}
                            className={`flex items-center gap-2 px-4 py-2 text-white rounded-lg transition-colors font-medium whitespace-nowrap ${envListTab === 'environment' ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-purple-600 hover:bg-purple-700'}`}
                        >
                            <Plus size={16} />
                            {envListTab === 'environment' ? t('qa.environment.addEnvironment') : t('qa.environment.addAccount')}
                        </button>
                    </div>
                </div>
            </div>

            <div className="border-b border-gray-200 bg-white px-5">
                <div className="flex gap-6">
                    <button
                        type="button"
                        onClick={() => {
                            setParam('envTab', 'environment');
                        }}
                        className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${envListTab === 'environment'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                            }`}
                    >
                        <div className="flex items-center gap-2">
                            <Server size={16} />
                            {t('qa.environment.tab.environment')}
                            <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 text-xs rounded-full">
                                {environmentTotal}
                            </span>
                        </div>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setParam('envTab', 'accounts');
                        }}
                        className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${envListTab === 'accounts'
                            ? 'border-purple-600 text-purple-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                            }`}
                    >
                        <div className="flex items-center gap-2">
                            <ShieldUser size={16} />
                            {t('qa.environment.tab.accounts')}
                            <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 text-xs rounded-full">
                                {accountTotal}
                            </span>
                        </div>
                    </button>
                </div>
            </div>

            {envListTab === 'environment' ? (
                <>
                    <div className="overflow-x-auto flex-1">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.table.name')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.table.type')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.table.status')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.table.address')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.table.createdBy')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.table.updatedAt')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {environmentItems.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="px-6 py-14 text-center text-gray-500">{t('qa.environment.emptyEnvironment')}</td>
                                    </tr>
                                ) : environmentItems.map((item) => (
                                    <tr
                                        key={item.id}
                                        onClick={() => openEditEnvironmentDrawer(item)}
                                        className="hover:bg-indigo-50/30 transition-colors cursor-pointer"
                                    >
                                        <td className="px-6 py-4 text-sm font-medium text-gray-900">{toCellText(item.name)}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{toCellText(item.type)}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{toCellText(item.status)}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{toCellText(item.address)}</td>
                                        <td className="px-6 py-4 min-w-[180px]">{renderCreatedBy(item.createdBy || null, item.createdByName || null, item.createdByAvatarUrl || null)}</td>
                                        <td className="px-6 py-4 text-sm text-gray-500">{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : '-'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <CardListFooterPager
                        className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex flex-wrap justify-between items-center gap-4"
                        totalItems={environmentPagination.total}
                        currentPage={environmentPagination.page}
                        pageSize={environmentPagination.limit || 20}
                        leftSummary={
                            <span className="flex flex-wrap items-center gap-4">
                                <span>{t('qa.environment.showing').replace('{count}', String(environmentItems.length))}</span>
                                <span>{t('qa.environment.total').replace('{count}', String(environmentPagination.total))}</span>
                            </span>
                        }
                        onPageChange={onEnvironmentPageChange}
                        onPageSizeChange={onEnvironmentPageSizeChange}
                        labels={{
                            showing: t('common.showing'),
                            to: t('common.to'),
                            of: t('common.of'),
                            results: t('common.results'),
                            page: t('common.page'),
                            go: t('customerList.pagination.go'),
                        }}
                    />
                </>
            ) : envListTab === 'accounts' ? (
                <>
                    <div className="overflow-x-auto flex-1">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.accountTable.environment')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.accountTable.account')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.accountTable.password')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.accountTable.description')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.table.createdBy')}</th>
                                    <th className="px-6 py-4 font-medium">{t('qa.environment.accountTable.updatedAt')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {environmentAccounts.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="px-6 py-14 text-center text-gray-500">{t('qa.environment.emptyAccounts')}</td>
                                    </tr>
                                ) : environmentAccounts.map((item) => (
                                    <tr
                                        key={item.id}
                                        onClick={() => openEditAccountDrawer(item)}
                                        className="hover:bg-purple-50/30 transition-colors cursor-pointer"
                                    >
                                        <td className="px-6 py-4 text-sm text-gray-800">{toCellText(item.environmentName)}</td>
                                        <td className="px-6 py-4 text-sm font-medium text-gray-900">{toCellText(item.accountName)}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{item.accountPassword ? '********' : '-'}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">
                                            {toCellText(stripHtml(item.description || ''))}
                                        </td>
                                        <td className="px-6 py-4 min-w-[180px]">{renderCreatedBy(item.createdBy || null, item.createdByName || null, item.createdByAvatarUrl || null)}</td>
                                        <td className="px-6 py-4 text-sm text-gray-500">{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : '-'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <CardListFooterPager
                        className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex flex-wrap justify-between items-center gap-4"
                        totalItems={accountPagination.total}
                        currentPage={accountPagination.page}
                        pageSize={accountPagination.limit || 20}
                        leftSummary={
                            <span className="flex flex-wrap items-center gap-4">
                                <span>{t('qa.environment.showing').replace('{count}', String(environmentAccounts.length))}</span>
                                <span>{t('qa.environment.total').replace('{count}', String(accountPagination.total))}</span>
                            </span>
                        }
                        onPageChange={onAccountPageChange}
                        onPageSizeChange={onAccountPageSizeChange}
                        labels={{
                            showing: t('common.showing'),
                            to: t('common.to'),
                            of: t('common.of'),
                            results: t('common.results'),
                            page: t('common.page'),
                            go: t('customerList.pagination.go'),
                        }}
                    />
                </>
            ) : (
                <></>
            )}
        </div>
    );
};

export default QAEnvironmentTab;
