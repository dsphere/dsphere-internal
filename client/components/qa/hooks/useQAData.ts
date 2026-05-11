import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../../services/api';
import { ProductLine, ProductRequirement, QADashboard, QAEnvironment, QAEnvironmentAccount, QAInventory, QATestCase, RDTask, SalesMember } from '../../../types';
import { LOGGED_IN_USER_ROLE_NAME } from '../../../constants/permissions';

interface UseQADataParams {
    pageTab: 'inventory' | 'testcases' | 'dashboard' | 'environment' | 'modules' | 'defects';
    querySearch: string;
    statusFilter: string;
    caseProductLineId: string;
    caseModuleDomain: string;
    caseModuleNodeUid: string;
    caseModuleNodePath: string;
    searchParamsKey: string;
    casePage: number;
    caseLimit: number;
    isCreateDrawerOpen: boolean;
    isInventoryDrawerOpen: boolean;
    envListTab: 'environment' | 'accounts';
    environmentSearch: string;
    inventoryPage: number;
    inventoryLimit: number;
    inventorySearch: string;
    environmentPage: number;
    environmentLimit: number;
    accountPage: number;
    accountLimit: number;
}

const emptyPagination = (page: number, limit: number) => ({
    page,
    limit,
    total: 0,
    totalPages: 1
});

export const useQAData = ({
    pageTab,
    querySearch,
    statusFilter,
    caseProductLineId,
    caseModuleDomain,
    caseModuleNodeUid,
    caseModuleNodePath,
    searchParamsKey,
    casePage,
    caseLimit,
    isCreateDrawerOpen,
    isInventoryDrawerOpen,
    envListTab,
    environmentSearch,
    inventoryPage,
    inventoryLimit,
    inventorySearch,
    environmentPage,
    environmentLimit,
    accountPage,
    accountLimit
}: UseQADataParams) => {
    type CacheableTab = 'inventory' | 'testcases' | 'dashboard' | 'environment' | 'modules' | 'defects';
    type TabLoadState = Record<CacheableTab, boolean>;
    type TabKeyState = Record<CacheableTab, string>;

    const [loading, setLoading] = useState(true);
    const [testCases, setTestCases] = useState<QATestCase[]>([]);
    const [inventories, setInventories] = useState<QAInventory[]>([]);
    const [dashboard, setDashboard] = useState<QADashboard>({ total: 0, byStatus: [], byPriority: [] });
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [rdTasks, setRdTasks] = useState<RDTask[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [requirements, setRequirements] = useState<ProductRequirement[]>([]);
    const [environmentItems, setEnvironmentItems] = useState<QAEnvironment[]>([]);
    const [environmentAccounts, setEnvironmentAccounts] = useState<QAEnvironmentAccount[]>([]);
    const [projectIterationNames, setProjectIterationNames] = useState<string[]>([]);
    const [testCasePagination, setTestCasePagination] = useState<{ page: number; limit: number; total: number; totalPages: number }>({
        page: 1,
        limit: caseLimit,
        total: 0,
        totalPages: 1
    });
    const [inventoryPagination, setInventoryPagination] = useState<{ page: number; limit: number; total: number; totalPages: number }>(() =>
        emptyPagination(inventoryPage, inventoryLimit)
    );
    const [environmentPagination, setEnvironmentPagination] = useState<{ page: number; limit: number; total: number; totalPages: number }>(() =>
        emptyPagination(environmentPage, environmentLimit)
    );
    const [accountPagination, setAccountPagination] = useState<{ page: number; limit: number; total: number; totalPages: number }>(() =>
        emptyPagination(accountPage, accountLimit)
    );
    const [loadedTabs, setLoadedTabs] = useState<TabLoadState>({
        inventory: false,
        testcases: false,
        dashboard: false,
        environment: false,
        modules: false,
        defects: false
    });
    const [loadedTabKeys, setLoadedTabKeys] = useState<TabKeyState>({
        inventory: '',
        testcases: '',
        dashboard: '',
        environment: '',
        modules: '',
        defects: ''
    });

    const activeRequestKey = useMemo(() => {
        if (pageTab === 'testcases') {
            return JSON.stringify({
                tab: pageTab,
                querySearch,
                statusFilter,
                caseProductLineId,
                caseModuleDomain,
                caseModuleNodeUid,
                caseModuleNodePath,
                casePage,
                caseLimit
            });
        }
        if (pageTab === 'inventory') {
            return JSON.stringify({
                tab: pageTab,
                inventorySearch,
                inventoryPage,
                inventoryLimit
            });
        }
        if (pageTab === 'environment') {
            return JSON.stringify({
                tab: pageTab,
                envListTab,
                environmentSearch,
                environmentPage,
                environmentLimit,
                accountPage,
                accountLimit
            });
        }
        return JSON.stringify({ tab: pageTab });
    }, [
        pageTab,
        querySearch,
        statusFilter,
        caseProductLineId,
        caseModuleDomain,
        caseModuleNodeUid,
        caseModuleNodePath,
        casePage,
        caseLimit,
        inventorySearch,
        inventoryPage,
        inventoryLimit,
        envListTab,
        environmentSearch,
        environmentPage,
        environmentLimit,
        accountPage,
        accountLimit
    ]);

    const toDirectoryMembers = (rows: any[]): SalesMember[] =>
        (Array.isArray(rows) ? rows : []).map((member) => ({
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

    const collectMemberIdsFromCases = (cases: QATestCase[]) => {
        const memberIds = new Set<string>();
        cases.forEach((row: any) => {
            if (row?.assignedTo) memberIds.add(String(row.assignedTo));
            if (row?.createdBy) memberIds.add(String(row.createdBy));
        });
        return memberIds;
    };

    const collectMemberIdsFromInventories = (rows: QAInventory[]) => {
        const memberIds = new Set<string>();
        rows.forEach((row: any) => {
            if (row?.assignedTo) memberIds.add(String(row.assignedTo));
            (Array.isArray(row?.involvedMemberIds) ? row.involvedMemberIds : []).forEach((id: any) => memberIds.add(String(id)));
        });
        return memberIds;
    };

    const applyDirectoryMembers = async (memberIds: Set<string>) => {
        if (memberIds.size > 0) {
            const fetchedMembers = await api.getCustomerDirectoryMembers(Array.from(memberIds));
            setMembers(toDirectoryMembers(fetchedMembers));
        } else {
            setMembers([]);
        }
    };

    const loadData = useCallback(async (options?: { preferCache?: boolean }) => {
        try {
            const shouldUseCache = Boolean(options?.preferCache && loadedTabKeys[pageTab] === activeRequestKey);
            if (shouldUseCache) {
                setLoading(false);
                return;
            }
            setLoading(!loadedTabs[pageTab]);

            if (pageTab === 'defects') {
                setMembers([]);
                setLoadedTabs((prev) => ({ ...prev, defects: true }));
                setLoadedTabKeys((prev) => ({ ...prev, defects: activeRequestKey }));
                return;
            }

            if (pageTab === 'modules') {
                const lines = await api.getProductLines().catch(() => []);
                setProductLines(Array.isArray(lines) ? lines : []);
                setMembers([]);
                setLoadedTabs((prev) => ({ ...prev, modules: true }));
                setLoadedTabKeys((prev) => ({ ...prev, modules: activeRequestKey }));
                return;
            }

            if (pageTab === 'dashboard') {
                const dash = await api.getQADashboard();
                setDashboard(dash || { total: 0, byStatus: [], byPriority: [] });
                setMembers([]);
                setLoadedTabs((prev) => ({ ...prev, dashboard: true }));
                setLoadedTabKeys((prev) => ({ ...prev, dashboard: activeRequestKey }));
                return;
            }

            if (pageTab === 'testcases') {
                const casesPaged = await api.getQATestCasesPaged({
                    search: querySearch || undefined,
                    status: statusFilter || undefined,
                    productLineId: caseProductLineId || undefined,
                    moduleDomain: caseModuleDomain || undefined,
                    moduleNodeUid: caseModuleNodeUid || undefined,
                    moduleNodePath: caseModuleNodePath || undefined,
                    page: casePage,
                    limit: caseLimit
                });
                const cases = Array.isArray(casesPaged?.data) ? casesPaged.data : [];
                setTestCases(cases);
                setTestCasePagination({
                    page: Number(casesPaged?.pagination?.page || casePage || 1),
                    limit: Number(casesPaged?.pagination?.limit || caseLimit || 20),
                    total: Number(casesPaged?.pagination?.total || 0),
                    totalPages: Number(casesPaged?.pagination?.totalPages || 1)
                });
                await applyDirectoryMembers(collectMemberIdsFromCases(cases));
                setLoadedTabs((prev) => ({ ...prev, testcases: true }));
                setLoadedTabKeys((prev) => ({ ...prev, testcases: activeRequestKey }));
                return;
            }

            if (pageTab === 'inventory') {
                const invRes = await api.getQAInventories({
                    search: inventorySearch || undefined,
                    page: inventoryPage,
                    limit: inventoryLimit
                });
                if (Array.isArray(invRes)) {
                    setInventories(invRes);
                    setInventoryPagination(emptyPagination(inventoryPage, inventoryLimit));
                } else {
                    setInventories(Array.isArray(invRes.data) ? invRes.data : []);
                    setInventoryPagination({
                        page: Number(invRes.pagination?.page || inventoryPage),
                        limit: Number(invRes.pagination?.limit || inventoryLimit),
                        total: Number(invRes.pagination?.total || 0),
                        totalPages: Number(invRes.pagination?.totalPages || 1)
                    });
                }
                await applyDirectoryMembers(collectMemberIdsFromInventories(Array.isArray(invRes) ? invRes : invRes.data || []));
                setLoadedTabs((prev) => ({ ...prev, inventory: true }));
                setLoadedTabKeys((prev) => ({ ...prev, inventory: activeRequestKey }));
                return;
            }

            if (pageTab === 'environment') {
                const search = environmentSearch.trim() || undefined;
                if (envListTab === 'environment') {
                    const [envRes, accMeta] = await Promise.all([
                        api.getQAEnvironments({
                            search,
                            page: environmentPage,
                            limit: environmentLimit
                        }),
                        api.getQAEnvironmentAccounts({ search, page: 1, limit: 1 })
                    ]);
                    if (Array.isArray(envRes)) {
                        setEnvironmentItems(envRes);
                        setEnvironmentPagination(emptyPagination(environmentPage, environmentLimit));
                    } else {
                        setEnvironmentItems(Array.isArray(envRes.data) ? envRes.data : []);
                        setEnvironmentPagination({
                            page: Number(envRes.pagination?.page || environmentPage),
                            limit: Number(envRes.pagination?.limit || environmentLimit),
                            total: Number(envRes.pagination?.total || 0),
                            totalPages: Number(envRes.pagination?.totalPages || 1)
                        });
                    }
                    if (Array.isArray(accMeta)) {
                        setAccountPagination((p) => ({ ...p, total: accMeta.length, totalPages: 1 }));
                    } else {
                        setAccountPagination({
                            page: 1,
                            limit: accountLimit,
                            total: Number(accMeta.pagination?.total || 0),
                            totalPages: Number(accMeta.pagination?.totalPages || 1)
                        });
                    }
                    setEnvironmentAccounts([]);
                } else {
                    const [accRes, envMeta] = await Promise.all([
                        api.getQAEnvironmentAccounts({
                            search,
                            page: accountPage,
                            limit: accountLimit
                        }),
                        api.getQAEnvironments({ search, page: 1, limit: 1 })
                    ]);
                    if (Array.isArray(accRes)) {
                        setEnvironmentAccounts(accRes);
                        setAccountPagination(emptyPagination(accountPage, accountLimit));
                    } else {
                        setEnvironmentAccounts(Array.isArray(accRes.data) ? accRes.data : []);
                        setAccountPagination({
                            page: Number(accRes.pagination?.page || accountPage),
                            limit: Number(accRes.pagination?.limit || accountLimit),
                            total: Number(accRes.pagination?.total || 0),
                            totalPages: Number(accRes.pagination?.totalPages || 1)
                        });
                    }
                    if (Array.isArray(envMeta)) {
                        setEnvironmentPagination((p) => ({ ...p, total: envMeta.length, totalPages: 1 }));
                    } else {
                        setEnvironmentPagination({
                            page: 1,
                            limit: environmentLimit,
                            total: Number(envMeta.pagination?.total || 0),
                            totalPages: Number(envMeta.pagination?.totalPages || 1)
                        });
                    }
                    setEnvironmentItems([]);
                }
                setMembers([]);
                setLoadedTabs((prev) => ({ ...prev, environment: true }));
                setLoadedTabKeys((prev) => ({ ...prev, environment: activeRequestKey }));
                return;
            }
        } catch (error) {
            console.error('Failed to load QA data:', error);
        } finally {
            setLoading(false);
        }
    }, [
        pageTab,
        querySearch,
        statusFilter,
        caseProductLineId,
        caseModuleDomain,
        caseModuleNodeUid,
        caseModuleNodePath,
        casePage,
        caseLimit,
        loadedTabs,
        loadedTabKeys,
        activeRequestKey,
        envListTab,
        environmentSearch,
        inventoryPage,
        inventoryLimit,
        inventorySearch,
        environmentPage,
        environmentLimit,
        accountPage,
        accountLimit
    ]);

    useEffect(() => {
        void loadData({ preferCache: true });
    }, [searchParamsKey, loadData]);

    useEffect(() => {
        if (!isCreateDrawerOpen && !isInventoryDrawerOpen) return;
        (async () => {
            try {
                const [membersResult, linesResult, reqsResult, iterationsResult] = await Promise.allSettled([
                    api.getCustomerDirectoryMembers(),
                    api.getProductLines(),
                    api.getProductRequirements(),
                    api.getAllIterations()
                ]);
                const fetchedMembers = membersResult.status === 'fulfilled' ? membersResult.value : [];
                const fetchedLines = linesResult.status === 'fulfilled' ? linesResult.value : [];
                const fetchedReqs = reqsResult.status === 'fulfilled' ? reqsResult.value : [];
                const iterations = iterationsResult.status === 'fulfilled' ? iterationsResult.value : [];
                setMembers(toDirectoryMembers(fetchedMembers));
                setProductLines(Array.isArray(fetchedLines) ? fetchedLines : []);
                setRequirements(Array.isArray(fetchedReqs) ? fetchedReqs : []);
                const iterRows = Array.isArray(iterations) ? iterations : [];
                const iterationNames = Array.from(new Set(
                    iterRows
                        .map((iteration: { name?: string }) => String(iteration?.name || '').trim())
                        .filter(Boolean)
                )).sort((a, b) => a.localeCompare(b));
                setProjectIterationNames(iterationNames);
            } catch (error) {
                console.error('Failed to load create-drawer reference data:', error);
            }
        })();
    }, [isCreateDrawerOpen, isInventoryDrawerOpen]);

    useEffect(() => {
        const needsRdTasks = isInventoryDrawerOpen;
        const needsProductLines =
            pageTab === 'testcases' || pageTab === 'inventory' || needsRdTasks;
        if (!needsRdTasks && !needsProductLines) return;
        (async () => {
            try {
                const [fetchedRdTasks, fetchedLines] = await Promise.all([
                    needsRdTasks ? api.getRDTasks().catch(() => []) : Promise.resolve(undefined),
                    needsProductLines ? api.getProductLines().catch(() => []) : Promise.resolve(undefined)
                ]);
                if (fetchedRdTasks !== undefined) setRdTasks(Array.isArray(fetchedRdTasks) ? fetchedRdTasks : []);
                if (fetchedLines !== undefined) setProductLines(Array.isArray(fetchedLines) ? fetchedLines : []);
            } catch (error) {
                console.error('Failed to load reference data:', error);
            }
        })();
    }, [pageTab, isInventoryDrawerOpen]);

    return {
        loading,
        testCases,
        testCasePagination,
        inventories,
        inventoryPagination,
        environmentPagination,
        accountPagination,
        dashboard,
        members,
        rdTasks,
        productLines,
        requirements,
        projectIterationNames,
        environmentItems,
        environmentAccounts,
        hasLoadedCurrentTab: loadedTabs[pageTab],
        loadData
    };
};
