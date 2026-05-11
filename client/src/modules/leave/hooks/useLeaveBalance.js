import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as api from '../api';

export function useMyLeaveBalances() {
  return useQuery({
    queryKey: ['leave', 'myBalances'],
    queryFn: () => api.getMyLeaveBalances(),
  });
}

export function useAdminLeaveBalances(params) {
  return useQuery({
    queryKey: ['leave', 'adminBalances', params],
    queryFn: () => api.getLeaveBalances(params),
  });
}

export function useAdjustLeaveBalance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.adjustLeaveBalance,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'adminBalances'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myBalances'] });
    },
  });
}

export function useGenerateLeaveBalances() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.generateLeaveBalances,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'adminBalances'] });
    },
  });
}

export function useImportLeaveBalances() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.importLeaveBalances,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'adminBalances'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myBalances'] });
    },
  });
}
