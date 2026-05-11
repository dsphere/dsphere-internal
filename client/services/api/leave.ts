import { ApiServiceBase } from './base';

export class LeaveApi {
  constructor(private base: ApiServiceBase) { }

  async getLeaveTypes(): Promise<any> {
    return this.base.request('/admin/leave/types');
  }

  async getMyLeaveTypes(): Promise<any> {
    return this.base.request('/leave/types');
  }

  async bootstrapDefaultLeaveTypes(): Promise<any> {
    return this.base.request('/admin/leave/types/bootstrap', { method: 'POST' });
  }

  async getLeaveTypeById(id: string): Promise<any> {
    return this.base.request(`/admin/leave/types/${id}`);
  }

  async updateLeaveType(id: string, data: any): Promise<any> {
    return this.base.request(`/admin/leave/types/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  }

  async updateLeaveTypeStatus(id: string, status: string): Promise<any> {
    return this.base.request(`/admin/leave/types/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
  }

  async getLeaveBalances(params?: { userId?: number; leaveTypeId?: string; page?: number; limit?: number }): Promise<any> {
    const query = new URLSearchParams();
    if (params?.userId != null) query.set('userId', String(params.userId));
    if (params?.leaveTypeId) query.set('leaveTypeId', params.leaveTypeId);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    return this.base.request(`/admin/leave/balances${query.toString() ? `?${query.toString()}` : ''}`);
  }

  async getLeaveRequestHistory(params?: { page?: number; limit?: number }): Promise<any> {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    return this.base.request(`/admin/leave/requests/history${query.toString() ? `?${query.toString()}` : ''}`);
  }

  async adjustLeaveBalance(payload: {
    userId: number;
    leaveTypeId: string;
    amount: number;
    validFrom?: string;
    validTo?: string | null;
    reason?: string;
  }): Promise<any> {
    return this.base.request('/admin/leave/balances/adjust', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async importLeaveBalances(
    rows: Array<{
      userId: number;
      leaveTypeId: string;
      amount: number;
      validFrom?: string;
      validTo?: string | null;
      reason?: string;
    }>
  ): Promise<any> {
    return this.base.request('/admin/leave/balances/import', {
      method: 'POST',
      body: JSON.stringify({ rows })
    });
  }

  async generateLeaveBalances(payload?: { year?: number }): Promise<any> {
    return this.base.request('/admin/leave/balances/generate', {
      method: 'POST',
      body: JSON.stringify(payload || {})
    });
  }

  async getApprovalFlowApproverDirectory(): Promise<
    Array<{ id: number; name: string; email?: string | null; avatarUrl?: string | null }>
  > {
    const rows = await this.base.request('/members/simple-directory');
    if (!Array.isArray(rows)) return [];
    return rows
      .map((row) => {
        const idNum = Number((row as { id?: unknown }).id);
        const name = String((row as { name?: unknown }).name || '').trim();
        if (!Number.isFinite(idNum) || idNum <= 0 || !name) return null;
        return {
          id: Math.floor(idNum),
          name,
          avatarUrl: (row as { avatarUrl?: string | null }).avatarUrl ?? null
        };
      })
      .filter((item): item is { id: number; name: string; avatarUrl?: string | null } => Boolean(item));
  }

  async getMyLeaveRequests(params: { page?: number; limit?: number }): Promise<any> {
    const qs = new URLSearchParams();
    if (params.page) qs.append('page', String(params.page));
    if (params.limit) qs.append('limit', String(params.limit));
    return this.base.request(`/leave/my-requests?${qs.toString()}`);
  }

  async createLeaveRequest(payload: { leaveTypeId: string; startTime: string; endTime: string; reason?: string; attachments?: string[] }): Promise<any> {
    return this.base.request('/leave/requests', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async cancelMyLeaveRequest(id: string, payload: { reason?: string }): Promise<any> {
    return this.base.request(`/leave/requests/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async getMyLeaveBalances(): Promise<any> {
    return this.base.request('/leave/my-balances');
  }

  async calculateLeaveDuration(payload: { leaveTypeId: string; startTime: string; endTime: string }): Promise<any> {
    return this.base.request('/leave/calculate-duration', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async getLeaveRequestById(requestId: string): Promise<any> {
    return this.base.request(`/leave/requests/${requestId}`);
  }

  async approveLeaveRequest(requestId: string, comments?: string): Promise<any> {
    return this.base.request(`/leave/requests/${requestId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ comments })
    });
  }

  async rejectLeaveRequest(requestId: string, comments?: string): Promise<any> {
    return this.base.request(`/leave/requests/${requestId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ comments })
    });
  }

  async listLeaveRequestsForApproval(params?: { page?: number; limit?: number }): Promise<any> {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    return this.base.request(`/leave/requests/pending-approval${query.toString() ? `?${query.toString()}` : ''}`);
  }

  // --- Calendar API ---
  async getWorkdaysInRange(region: string, from: string, to: string): Promise<any> {
    const query = new URLSearchParams();
    query.set('region', region);
    query.set('from', from);
    query.set('to', to);
    return this.base.request(`/calendar/workdays?${query.toString()}`);
  }

  async bulkUpsertWorkdays(items: Array<{ region: string; date: string; type: string; name?: string }>): Promise<any> {
    return this.base.request('/calendar/workdays', {
      method: 'POST',
      body: JSON.stringify({ items })
    });
  }

  async deleteWorkday(region: string, date: string): Promise<any> {
    const query = new URLSearchParams();
    query.set('region', region);
    query.set('date', date);
    return this.base.request(`/calendar/workdays?${query.toString()}`, {
      method: 'DELETE'
    });
  }
}
