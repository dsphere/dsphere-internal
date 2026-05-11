 
import {
  Ticket,
  TicketComment,
  TicketAttachment,
  TicketEvent,
  TicketListQuery,
  TicketDashboardStats,
  PagedResult,
  RDTask
} from '../../../../types';
export function mixinTicketsFeishuWatchers<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Tickets
    async getTickets(): Promise<Ticket[]> {
      return this.request('/tickets');
    }

    async getOpenTicketCount(): Promise<number> {
      const result = await this.request('/tickets/count/open');
      return Number(result?.count || 0);
    }

    async getStarredTicketIds(): Promise<string[]> {
      const result = await this.request('/tickets/starred');
      const rows = Array.isArray(result?.ticketIds) ? result.ticketIds : [];
      return rows.map((id) => String(id || '').trim()).filter(Boolean);
    }

    async setTicketStarred(id: string, starred: boolean): Promise<{ ticketId: string; starred: boolean }> {
      return this.request(`/tickets/${id}/star`, {
        method: 'PUT',
        body: JSON.stringify({ starred })
      });
    }

    async getTicketsByCustomer(customerId: string): Promise<Ticket[]> {
      return this.request(`/tickets/customer/${customerId}`);
    }

    async getTicketById(id: string): Promise<Ticket> {
      return this.request(`/tickets/${id}`);
    }

    async getTicketsV2(query: TicketListQuery = {}): Promise<PagedResult<Ticket>> {
      const params = new URLSearchParams();
      if (query.customerId) params.set('customerId', query.customerId);
      if (query.customerIds?.length) params.set('customerIds', query.customerIds.join(','));
      if (query.projectId) params.set('projectId', query.projectId);
      if (query.ids?.length) params.set('ids', query.ids.join(','));
      if (query.q) params.set('q', query.q);
      if (query.page) params.set('page', String(query.page));
      if (query.pageSize) params.set('pageSize', String(query.pageSize));
      if (query.sortBy) params.set('sortBy', query.sortBy);
      if (query.sortDir) params.set('sortDir', query.sortDir);
      if (query.statuses?.length) params.set('statuses', query.statuses.join(','));
      if (query.priorities?.length) params.set('priorities', query.priorities.join(','));
      if (query.assigneeIds?.length) params.set('assigneeIds', query.assigneeIds.join(','));
      if (query.createdByIds?.length) params.set('createdByIds', query.createdByIds.join(','));
      const qs = params.toString();
      return this.request(`/tickets/v2${qs ? `?${qs}` : ''}`);
    }

    async getTicketsDashboardStats(query: TicketListQuery = {}): Promise<TicketDashboardStats> {
      const params = new URLSearchParams();
      if (query.customerId) params.set('customerId', query.customerId);
      if (query.customerIds?.length) params.set('customerIds', query.customerIds.join(','));
      if (query.projectId) params.set('projectId', query.projectId);
      if (query.ids?.length) params.set('ids', query.ids.join(','));
      if (query.q) params.set('q', query.q);
      if (query.statuses?.length) params.set('statuses', query.statuses.join(','));
      if (query.priorities?.length) params.set('priorities', query.priorities.join(','));
      if (query.assigneeIds?.length) params.set('assigneeIds', query.assigneeIds.join(','));
      if (query.createdByIds?.length) params.set('createdByIds', query.createdByIds.join(','));
      const qs = params.toString();
      return this.request(`/tickets/v2/dashboard-stats${qs ? `?${qs}` : ''}`);
    }

    async getTicketDashboardLinkedRdTasks(query: TicketListQuery = {}): Promise<RDTask[]> {
      const params = new URLSearchParams();
      if (query.customerId) params.set('customerId', query.customerId);
      if (query.customerIds?.length) params.set('customerIds', query.customerIds.join(','));
      if (query.projectId) params.set('projectId', query.projectId);
      if (query.ids?.length) params.set('ids', query.ids.join(','));
      if (query.q) params.set('q', query.q);
      if (query.statuses?.length) params.set('statuses', query.statuses.join(','));
      if (query.priorities?.length) params.set('priorities', query.priorities.join(','));
      if (query.assigneeIds?.length) params.set('assigneeIds', query.assigneeIds.join(','));
      if (query.createdByIds?.length) params.set('createdByIds', query.createdByIds.join(','));
      const qs = params.toString();
      return this.request(`/tickets/v2/dashboard-linked-rd-tasks${qs ? `?${qs}` : ''}`);
    }

    async createTicket(ticket: Partial<Ticket>): Promise<Ticket> {
      return this.request('/tickets', { method: 'POST', body: JSON.stringify(ticket) });
    }

    async updateTicket(ticket: Partial<Ticket> & { id: string }): Promise<Ticket> {
      return this.request(`/tickets/${ticket.id}`, { method: 'PUT', body: JSON.stringify(ticket) });
    }

    async deleteTicket(id: string): Promise<void> {
      return this.request(`/tickets/${id}`, { method: 'DELETE' });
    }

    // Feishu Group Integration
    async createFeishuGroup(ticketId: string, memberIds: string[]): Promise<any> {
      return this.request(`/feishu/tickets/${ticketId}/group`, {
        method: 'POST',
        body: JSON.stringify({ memberIds })
      });
    }

    async getFeishuGroup(ticketId: string): Promise<any> {
      return this.request(`/feishu/tickets/${ticketId}/group`);
    }

    async inviteFeishuGroupMembers(ticketId: string, memberIds: string[]): Promise<any> {
      return this.request(`/feishu/tickets/${ticketId}/group/members`, {
        method: 'POST',
        body: JSON.stringify({ memberIds })
      });
    }

    async deleteFeishuGroup(ticketId: string): Promise<void> {
      return this.request(`/feishu/tickets/${ticketId}/group`, { method: 'DELETE' });
    }

    async sendFeishuCard(ticketId: string): Promise<any> {
      return this.request(`/feishu/tickets/${ticketId}/send-card`, {
        method: 'POST'
      });
    }

    async getTicketEvents(ticketId: string): Promise<TicketEvent[]> {
      return this.request(`/tickets/${ticketId}/events`);
    }

    async updateTicketStatus(
      id: string,
      payload: { toStatus: Ticket['status']; reason?: string; expectedVersion?: number }
    ): Promise<Ticket> {
      return this.request(`/tickets/${id}/status`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async updateTicketAssignment(
      id: string,
      payload: { assignedTo: string | null; reason?: string; expectedVersion?: number }
    ): Promise<Ticket> {
      return this.request(`/tickets/${id}/assignment`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async updateTicketTriage(
      id: string,
      payload: Partial<Pick<Ticket, 'impact' | 'urgency' | 'environment' | 'productModule' | 'category' | 'priority'>>
    ): Promise<Ticket> {
      return this.request(`/tickets/${id}/triage`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async updateTicketResolution(
      id: string,
      payload: { rootCause?: string; resolutionSummary?: string; close?: boolean; expectedVersion?: number }
    ): Promise<Ticket> {
      return this.request(`/tickets/${id}/resolution`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async reopenTicket(id: string, reopenReason: string): Promise<Ticket> {
      return this.request(`/tickets/${id}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reopenReason })
      });
    }

    // Ticket Comments
    async getTicketComments(ticketId: string): Promise<TicketComment[]> {
      return this.request(`/ticket-comments/ticket/${ticketId}`);
    }

    async createTicketComment(comment: Partial<TicketComment>): Promise<TicketComment> {
      return this.request('/ticket-comments', { method: 'POST', body: JSON.stringify(comment) });
    }

    async addTicketComment(ticketId: string, userId: string, content: string): Promise<TicketComment> {
      return this.createTicketComment({ ticketId, userId, content });
    }

    async updateTicketComment(id: string, content: string, createdAt?: string): Promise<TicketComment> {
      const body: any = { content };
      if (createdAt) body.createdAt = createdAt;
      return this.request(`/ticket-comments/${id}`, { method: 'PUT', body: JSON.stringify(body) });
    }

    async deleteTicketComment(id: string): Promise<void> {
      return this.request(`/ticket-comments/${id}`, { method: 'DELETE' });
    }

    // Ticket Attachments
    async getTicketAttachments(ticketId: string): Promise<TicketAttachment[]> {
      return this.request(`/ticket-attachments/ticket/${ticketId}`);
    }

    async createTicketAttachment(attachment: Partial<TicketAttachment>): Promise<TicketAttachment> {
      return this.request('/ticket-attachments', { method: 'POST', body: JSON.stringify(attachment) });
    }

    async deleteTicketAttachment(id: string | number): Promise<void> {
      return this.request(`/ticket-attachments/${id}`, { method: 'DELETE' });
    }




    // Ticket Linked Tasks
    async getTicketLinkedTasks(ticketId: string): Promise<RDTask[]> {
      return this.request(`/tickets/${ticketId}/linked-tasks`);
    }

    // Ticket Watchers
    async getTicketWatchers(ticketId: string): Promise<any[]> {
      return this.request(`/tickets/${ticketId}/watchers`);
    }

    async addTicketWatcher(ticketId: string, userId: string): Promise<any> {
      return this.request(`/tickets/${ticketId}/watchers`, {
        method: 'POST',
        body: JSON.stringify({ userId })
      });
    }

    async removeTicketWatcher(ticketId: string, userId: string): Promise<void> {
      return this.request(`/tickets/${ticketId}/watchers/${userId}`, { method: 'DELETE' });
    }
  };
}
