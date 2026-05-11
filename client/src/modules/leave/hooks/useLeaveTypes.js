import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as api from '../api';

export function useLeaveTypes() {
  return useQuery({
    queryKey: ['leave', 'types'],
    queryFn: () => api.getLeaveTypes(),
  });
}

export function useCreateLeaveType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createLeaveType,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'types'] });
    },
  });
}

export function useUpdateLeaveType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => api.updateLeaveType(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'types'] });
    },
  });
}

export function useUpdateLeaveTypeStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) => api.updateLeaveTypeStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'types'] });
    },
  });
}

export function useDeleteLeaveType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.deleteLeaveType(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'types'] });
    },
  });
}

export function useBootstrapDefaultTypes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.bootstrapDefaultLeaveTypes,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'types'] });
    },
  });
}

export function useUpdateSortOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.updateLeaveTypesSortOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'types'] });
    },
  });
}
