import axios from '../../../shared/utils/axios';

export async function getLeaveTypes() {
  const res = await axios.get('/api/admin/leave/types');
  return res.data;
}

export async function bootstrapDefaultLeaveTypes() {
  const res = await axios.post('/api/admin/leave/types/bootstrap');
  return res.data;
}

export async function createLeaveType(data) {
  const res = await axios.post('/api/admin/leave/types', data);
  return res.data;
}

export async function updateLeaveType(id, data) {
  const res = await axios.put(`/api/admin/leave/types/${id}`, data);
  return res.data;
}

export async function updateLeaveTypeStatus(id, status) {
  const res = await axios.put(`/api/admin/leave/types/${id}/status`, { status });
  return res.data;
}

export async function deleteLeaveType(id) {
  const res = await axios.delete(`/api/admin/leave/types/${id}`);
  return res.data;
}

export async function updateLeaveTypesSortOrder(items) {
  const res = await axios.put('/api/admin/leave/types/sort', { items });
  return res.data;
}

export async function getLeaveBalances(params) {
  const res = await axios.get('/api/admin/leave/balances', { params });
  return res.data;
}

export async function adjustLeaveBalance(data) {
  const res = await axios.post('/api/admin/leave/balances/adjust', data);
  return res.data;
}

export async function importLeaveBalances(data) {
  const res = await axios.post('/api/admin/leave/balances/import', data);
  return res.data;
}

export async function generateLeaveBalances(year) {
  const res = await axios.post('/api/admin/leave/balances/generate', { year });
  return res.data;
}

export async function calculateLeaveDuration(data) {
  const res = await axios.post('/api/leave/calculate-duration', data);
  return res.data;
}

export async function createLeaveRequest(data) {
  const res = await axios.post('/api/leave/requests', data);
  return res.data;
}

export async function getMyLeaveRequests(params) {
  const res = await axios.get('/api/leave/my-requests', { params });
  return res.data;
}

export async function getMyLeaveBalances() {
  const res = await axios.get('/api/leave/my-balances');
  return res.data;
}

export async function cancelLeaveRequest(id, reason) {
  const res = await axios.post(`/api/leave/requests/${id}/cancel`, { reason });
  return res.data;
}

export async function getLeaveRequestDetail(id) {
  const res = await axios.get(`/api/leave/requests/${id}`);
  return res.data;
}

export async function approveLeaveRequest(id, comments) {
  const res = await axios.post(`/api/leave/requests/${id}/approve`, { comments });
  return res.data;
}

export async function rejectLeaveRequest(id, comments) {
  const res = await axios.post(`/api/leave/requests/${id}/reject`, { comments });
  return res.data;
}

export async function listPendingApprovals(params) {
  const res = await axios.get('/api/leave/requests/pending-approval', { params });
  return res.data;
}

export async function getLeaveTypeDetail(id) {
  const res = await axios.get(`/api/admin/leave/types/${id}`);
  return res.data;
}
