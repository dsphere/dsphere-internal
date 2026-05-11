import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Customer, CustomerStatus, RDTask, Ticket, ProductRequirement, Project } from '../../types';

export const customerQueryKeys = {
    all: ['customers'] as const,
    list: (
        params: {
            page: number;
            limit: number;
            search: string;
            status: string;
            sortBy: string;
            sortDir: 'asc' | 'desc';
            /** Server list scope: `all` vs `own` (following sales). */
            listScope?: 'all' | 'own';
        }
    ) => [...customerQueryKeys.all, 'list', params] as const,
    detail: (id: string) => [...customerQueryKeys.all, 'detail', id] as const,
    tickets: (customerId: string) => [...customerQueryKeys.all, customerId, 'tickets'] as const,
    projects: (customerId: string) => [...customerQueryKeys.all, customerId, 'projects'] as const,
    rdTasks: (customerId: string) => [...customerQueryKeys.all, customerId, 'rdTasks'] as const,
    requirements: (customerId: string) => [...customerQueryKeys.all, customerId, 'requirements'] as const
};

export const useCustomerListQuery = (params: {
    page: number;
    limit: number;
    search: string;
    status: string;
    sortBy: string;
    sortDir: 'asc' | 'desc';
    /** Align React Query cache with server-side customer list scope. */
    listScope?: 'all' | 'own';
    enabled?: boolean;
}) => {
  const { enabled = true, listScope = 'all', ...rest } = params;
  return useQuery({
    queryKey: customerQueryKeys.list({ ...rest, listScope }),
    queryFn: async () => {
        const result = await api.getCustomers({
            page: rest.page,
            limit: rest.limit,
            search: rest.search || '',
            status: rest.status,
            sortBy: rest.sortBy,
            sortDir: rest.sortDir
        });
        if (Array.isArray(result)) {
            return {
                data: result,
                pagination: {
                    total: result.length,
                    page: rest.page,
                    limit: rest.limit,
                    totalPages: Math.max(1, Math.ceil(result.length / rest.limit))
                }
            };
        }
        return {
            data: result?.data || [],
            pagination: result?.pagination || { total: 0, page: 1, limit: rest.limit, totalPages: 1 }
        };
    },
    enabled,
  });
};

export const useCustomerDetailQuery = (id: string, enabled = true) => useQuery({
    queryKey: customerQueryKeys.detail(id),
    queryFn: () => api.getCustomerById(id),
    enabled: enabled && Boolean(id)
});

export const useCustomerTicketsQuery = (customerId: string, enabled = true) => useQuery<Ticket[]>({
    queryKey: customerQueryKeys.tickets(customerId),
    queryFn: () => api.getTicketsByCustomer(customerId),
    enabled: enabled && Boolean(customerId)
});

export const useCustomerProjectsQuery = (customerId: string, enabled = true) => useQuery<Project[]>({
    queryKey: customerQueryKeys.projects(customerId),
    queryFn: async () => {
        const allProjects = await api.getProjects();
        return allProjects.filter(project => String(project.customerId) === String(customerId));
    },
    enabled: enabled && Boolean(customerId)
});

export const useCustomerRDTasksQuery = (customerId: string, enabled = true) => useQuery<RDTask[]>({
    queryKey: customerQueryKeys.rdTasks(customerId),
    queryFn: async () => {
        const targetCustomerId = String(customerId);
        const allTasks: RDTask[] = [];
        const limit = 200;
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
            const response = await api.getCustomerRDTasks(targetCustomerId, page, limit);
            const rows = response?.data || [];
            totalPages = Number(response?.pagination?.totalPages || 1) || 1;
            allTasks.push(...rows);
            if (rows.length < limit) break;
            page += 1;
        }
        return allTasks;
    },
    enabled: enabled && Boolean(customerId)
});

export const useCustomerRequirementsQuery = (customerId: string, enabled = true) => useQuery<ProductRequirement[]>({
    queryKey: customerQueryKeys.requirements(customerId),
    queryFn: async () => {
        const allRequirements = await api.getProductRequirements();
        return allRequirements.filter(req => req.customerIds && req.customerIds.includes(customerId));
    },
    enabled: enabled && Boolean(customerId)
});

export const useUpdateCustomerMutation = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ customerId, patch }: { customerId: string; patch: Partial<Customer> }) =>
            api.updateCustomer({ id: customerId, ...patch } as Customer),
        onMutate: async ({ customerId, patch }) => {
            await queryClient.cancelQueries({ queryKey: customerQueryKeys.all });
            const snapshots = queryClient.getQueriesData({ queryKey: customerQueryKeys.all });
            snapshots.forEach(([key, value]: [any, any]) => {
                if (value?.data && Array.isArray(value.data)) {
                    const updated = value.data.map((customer: Customer) =>
                        String(customer.id) === String(customerId) ? { ...customer, ...patch } : customer
                    );
                    queryClient.setQueryData(key, { ...value, data: updated });
                }
            });
            return { snapshots };
        },
        onError: (_error, _variables, context) => {
            context?.snapshots?.forEach(([key, value]: [any, any]) => {
                queryClient.setQueryData(key, value);
            });
        },
        onSuccess: (updated) => {
            if (updated?.id) {
                queryClient.setQueryData(customerQueryKeys.detail(updated.id), (prev: any) => ({ ...(prev || {}), ...updated }));
            }
            queryClient.invalidateQueries({ queryKey: customerQueryKeys.all });
        }
    });
};

export const applyCustomerView = (
    customers: Customer[],
    view: string
): Customer[] => {
    switch (view) {
        case 'new':
            return customers.filter(c => c.status === CustomerStatus.New);
        case 'active':
            return customers.filter(c => c.status === CustomerStatus.Active);
        case 'prospect':
            return customers.filter(c => c.status === CustomerStatus.Prospect);
        case 'churned':
            return customers.filter(c => c.status === CustomerStatus.Churned);
        default:
            return customers;
    }
};

/**
 * Column-level status filter.
 * Empty selection = no filtering.
 * Non-empty selection = include only the selected statuses.
 */
export const applyStatusColumnFilter = (
    customers: Customer[],
    selectedStatuses: string[]
): Customer[] => {
    if (selectedStatuses.length === 0) {
        return customers;
    }
    return customers.filter(c => selectedStatuses.includes(c.status));
};
