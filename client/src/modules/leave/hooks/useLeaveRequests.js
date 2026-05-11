import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as api from '../api';

export function useMyLeaveRequests(params) {
  return useQuery({
    queryKey: ['leave', 'myRequests', params],
    queryFn: () => api.getMyLeaveRequests(params),
  });
}

export function usePendingApprovals(params) {
  return useQuery({
    queryKey: ['leave', 'pendingApprovals', params],
    queryFn: () => api.listPendingApprovals(params),
  });
}

export function useCreateLeaveRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createLeaveRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'myRequests'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'pendingApprovals'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myBalances'] });
    },
  });
}

export function useCancelLeaveRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => api.cancelLeaveRequest(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'myRequests'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'pendingApprovals'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myBalances'] });
    },
  });
}

export function useApproveLeaveRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comments }) => api.approveLeaveRequest(id, comments),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'pendingApprovals'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myRequests'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myBalances'] });
    },
  });
}

export function useRejectLeaveRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comments }) => api.rejectLeaveRequest(id, comments),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leave', 'pendingApprovals'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myRequests'] });
      queryClient.invalidateQueries({ queryKey: ['leave', 'myBalances'] });
    },
  });
}

export function useLeaveRequestDetail(id) {
  return useQuery({
    queryKey: ['leave', 'requestDetail', id],
    queryFn: () => api.getLeaveRequestDetail(id),
    enabled: !!id,
  });
}

export function useCalculateDuration() {
  return useMutation({
    mutationFn: api.calculateLeaveDuration,
  });
}
