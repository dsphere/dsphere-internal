import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
export function mixinEmailNotificationsAi<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Email
    async getEmailConfig(): Promise<any> {
      return this.request('/email/config');
    }

    async saveEmailConfig(config: any, options?: { scope?: 'invoice' | 'general' }): Promise<any> {
      const headers: Record<string, string> = {};
      if (options?.scope === 'invoice') {
        headers['x-email-config-scope'] = 'invoice';
      }
      return this.request('/email/config', {
        method: 'POST',
        headers: Object.keys(headers).length ? headers : undefined,
        body: JSON.stringify(config)
      });
    }

    async disconnectEmailConfig(): Promise<{ success: boolean; removedConfig: boolean; clearedMailboxData: boolean }> {
      return this.request('/email/config', {
        method: 'DELETE'
      });
    }

    async getEmailConfigs(): Promise<{ configs: any[] }> {
      return this.request('/email/configs');
    }

    async createEmailConfig(config: any, options?: { scope?: 'invoice' | 'general' }): Promise<any> {
      const headers: Record<string, string> = {};
      if (options?.scope === 'invoice') {
        headers['x-email-config-scope'] = 'invoice';
      }
      return this.request('/email/configs', {
        method: 'POST',
        headers: Object.keys(headers).length ? headers : undefined,
        body: JSON.stringify(config)
      });
    }

    async updateEmailConfig(configId: number, config: any, options?: { scope?: 'invoice' | 'general' }): Promise<any> {
      const headers: Record<string, string> = {};
      if (options?.scope === 'invoice') {
        headers['x-email-config-scope'] = 'invoice';
      }
      return this.request(`/email/configs/${configId}`, {
        method: 'PUT',
        headers: Object.keys(headers).length ? headers : undefined,
        body: JSON.stringify(config)
      });
    }

    async switchEmailConfig(configId: number): Promise<{ success: boolean; activeConfigId: number }> {
      return this.request(`/email/configs/${configId}/switch`, {
        method: 'POST'
      });
    }

    async deleteEmailConfig(configId: number): Promise<{ success: boolean; deleted: boolean; switchedToConfigId: number | null }> {
      return this.request(`/email/configs/${configId}`, {
        method: 'DELETE'
      });
    }

    async testEmailConnection(config: any): Promise<any> {
      return this.request('/email/test-connection', { method: 'POST', body: JSON.stringify(config) });
    }

    // Notifications
    async getNotifications(unreadOnly: boolean = false): Promise<any[]> {
      const url = unreadOnly ? '/notifications?unreadOnly=true' : '/notifications';
      return this.request(url);
    }

    /** Lightweight poll: count + single newest unread (avoids GET /notifications?unreadOnly=true). */
    async getUnreadNotificationSummary(): Promise<{
      count: number;
      latestUnread: { id: number; title: string; message: string } | null;
    }> {
      const data = await this.request('/notifications/unread-count');
      const raw = data.latest_unread ?? data.latestUnread;
      let latestUnread: { id: number; title: string; message: string } | null = null;
      if (raw && typeof raw === 'object' && typeof raw.id === 'number') {
        latestUnread = {
          id: raw.id,
          title: String(raw.title ?? ''),
          message: String(raw.message ?? '')
        };
      }
      return {
        count: Number(data.count ?? 0),
        latestUnread
      };
    }

    async getUnreadNotificationCount(): Promise<number> {
      const s = await this.getUnreadNotificationSummary();
      return s.count;
    }

    async markNotificationAsRead(id: number): Promise<void> {
      return this.request(`/notifications/${id}/read`, { method: 'PUT' });
    }

    async markAllNotificationsAsRead(): Promise<void> {
      return this.request('/notifications/read-all', { method: 'PUT' });
    }

    async deleteNotification(id: number): Promise<void> {
      return this.request(`/notifications/${id}`, { method: 'DELETE' });
    }

    async deleteAllNotifications(): Promise<void> {
      return this.request('/notifications', { method: 'DELETE' });
    }

    // Email API
    async getInboxEmails(limit: number = 50, forceRefresh: boolean = false): Promise<any[]> {
      const refreshParam = forceRefresh ? '&refresh=true' : '';
      return this.request(`/email/inbox?limit=${limit}${refreshParam}`);
    }

    async sendEmail(emailData: {
      to: string | string[];
      cc?: string | string[];
      bcc?: string | string[];
      subject: string;
      body: string;
      isHtml?: boolean;
      attachments?: Array<{ filename: string; content: string; contentType: string; encoding?: string }>;
    }): Promise<{ success: boolean; messageId: string }> {
      return this.request('/email/send', {
        method: 'POST',
        body: JSON.stringify(emailData)
      });
    }

    // AI Chat API
    async chatWithAI(messages: Array<{ role: string; content: string }>): Promise<{ content: string }> {
      // First, get the active AI model
      const activeModel = await this.request('/ai/active');

      if (!activeModel || !activeModel.provider) {
        throw new Error('No active AI model configured. Please activate a model in Settings.');
      }

      // Call the provider-specific chat endpoint
      const response = await this.request(`/ai/${activeModel.provider}/chat`, {
        method: 'POST',
        body: JSON.stringify({ messages })
      });

      return response;
    }

    async optimizeRdtaskPrompt(prompt: string): Promise<{ optimizedPrompt: string; provider: string; modelName: string }> {
      return this.request('/ai/optimize-rdtask-prompt', {
        method: 'POST',
        body: JSON.stringify({ prompt })
      });
    }

    async optimizeRdtaskTaskFields(payload: { title?: string; description?: string }): Promise<{ optimizedTitle: string; optimizedDescription: string; provider: string; modelName: string }> {
      return this.request('/ai/optimize-rdtask-task-fields', {
        method: 'POST',
        body: JSON.stringify({
          title: payload?.title || '',
          description: payload?.description || ''
        })
      });
    }

    async executeSkill<TData = any>(name: string, args: Record<string, any> = {}, context: { source?: string; traceId?: string } = {}): Promise<{ meta: any; data: TData; error: { code: string; message: string; details?: any } | null }> {
      return this.request('/skills/execute', {
        method: 'POST',
        body: JSON.stringify({
          name,
          args,
          context: {
            source: context?.source || 'email_page',
            ...(context?.traceId ? { traceId: context.traceId } : {})
          }
        })
      });
    }

    async searchMailboxContentBySkill(payload: { query: string; folderPath?: string; page?: number; pageSize?: number }): Promise<{ emails: any[]; pagination: any }> {
      const result = await this.executeSkill<{ emails: any[] }>('email.search_mailbox_content', payload, { source: 'email_page' });
      if (result?.error) {
        const fallback = await this.getMailboxEmails({
          q: String(payload?.query || '').trim(),
          folderPath: payload?.folderPath,
          page: payload?.page || 1,
          pageSize: payload?.pageSize || 10
        });
        return {
          emails: Array.isArray(fallback?.emails) ? fallback.emails : [],
          pagination: fallback?.pagination || null
        };
      }
      return {
        emails: Array.isArray(result?.data?.emails) ? result.data.emails : [],
        pagination: result?.meta?.pagination || null
      };
    }

    async buildMailDraftBySkill(payload: {
      intent: string;
      recipientName?: string;
      recipientEmail?: string;
      tone?: string;
      language?: string;
      keyPoints?: string[];
    }): Promise<{ draft: { to?: string; subject: string; bodyHtml: string; bodyText: string } }> {
      const result = await this.executeSkill<{ draft: { to?: string; subject: string; bodyHtml: string; bodyText: string } }>(
        'email.compose_mail_draft',
        payload,
        { source: 'email_page' }
      );
      if (result?.error) {
        const intent = String(payload?.intent || '').trim();
        const recipient = String(payload?.recipientName || payload?.recipientEmail || 'there').trim();
        return {
          draft: {
            to: String(payload?.recipientEmail || '').trim(),
            subject: `Regarding ${intent}`,
            bodyHtml: `<p>Hi ${recipient},</p><p>I am writing regarding ${intent}.</p><p>Best regards,</p>`,
            bodyText: `Hi ${recipient},\n\nI am writing regarding ${intent}.\n\nBest regards,`
          }
        };
      }
      return {
        draft: result?.data?.draft || { subject: '', bodyHtml: '', bodyText: '' }
      };
    }

    // Email Folders API
    async syncEmailFolders(): Promise<{ success: boolean; folders: any[] }> {
      return this.request('/email/sync-folders', {
        method: 'POST'
      });
    }

    async getEmailFolders(): Promise<any[]> {
      return this.request('/email/folders');
    }

    async getFolderEmails(
      folderPath: string,
      optionsOrLimit: number | { page?: number; pageSize?: number; limit?: number; q?: string } = 50
    ): Promise<{
      emails: any[];
      pagination: { page: number; pageSize: number; total: number; totalPages: number };
    }> {
      const params = new URLSearchParams();
      if (typeof optionsOrLimit === 'number') {
        params.set('page', '1');
        params.set('pageSize', String(optionsOrLimit));
      } else {
        if (optionsOrLimit.page) params.set('page', String(optionsOrLimit.page));
        if (optionsOrLimit.pageSize) params.set('pageSize', String(optionsOrLimit.pageSize));
        if (!optionsOrLimit.pageSize && optionsOrLimit.limit) params.set('pageSize', String(optionsOrLimit.limit));
        if (optionsOrLimit.q && optionsOrLimit.q.trim()) params.set('q', optionsOrLimit.q.trim());
      }
      if (!params.has('page')) params.set('page', '1');
      if (!params.has('pageSize')) params.set('pageSize', '50');

      const response = await this.request(`/email/folders/${encodeURIComponent(folderPath)}/emails?${params.toString()}`);
      if (Array.isArray(response)) {
        return {
          emails: response,
          pagination: {
            page: Number(params.get('page')) || 1,
            pageSize: Number(params.get('pageSize')) || response.length || 1,
            total: response.length,
            totalPages: 1
          }
        };
      }
      return response;
    }

    async getMailboxEmails(options: {
      page?: number;
      pageSize?: number;
      limit?: number;
      q?: string;
      folderPath?: string;
      categoryKey?: string;
      labelId?: number;
      threadId?: number;
    } = {}): Promise<{
      emails: any[];
      pagination: { page: number; pageSize: number; total: number; totalPages: number };
    }> {
      const params = new URLSearchParams();
      if (options.page) params.set('page', String(options.page));
      if (options.pageSize) params.set('pageSize', String(options.pageSize));
      if (!options.pageSize && options.limit) params.set('pageSize', String(options.limit));
      if (options.q && options.q.trim()) params.set('q', options.q.trim());
      if (options.folderPath && options.folderPath.trim()) params.set('folderPath', options.folderPath.trim());
      if (options.categoryKey && options.categoryKey.trim()) params.set('categoryKey', options.categoryKey.trim());
      if (options.labelId && Number(options.labelId) > 0) params.set('labelId', String(options.labelId));
      if (options.threadId && Number(options.threadId) > 0) params.set('threadId', String(options.threadId));
      if (!params.has('page')) params.set('page', '1');
      if (!params.has('pageSize')) params.set('pageSize', '50');
      return this.request(`/email/emails?${params.toString()}`);
    }

    async getEmailLabels(options: { categoryKey?: string; visibleOnly?: boolean } = {}): Promise<any[]> {
      const params = new URLSearchParams();
      if (options.categoryKey && options.categoryKey.trim()) params.set('categoryKey', options.categoryKey.trim());
      if (options.visibleOnly) params.set('visibleOnly', 'true');
      const query = params.toString();
      return this.request(`/email/labels${query ? `?${query}` : ''}`);
    }

    async setEmailLabels(emailId: number | string, labelIds: Array<number | string>): Promise<{ success: boolean; id: number; labelIds: number[]; categoryKey: string }> {
      const normalizedLabelIds = Array.from(new Set((Array.isArray(labelIds) ? labelIds : [])
        .map((labelId) => Number(labelId))
        .filter((labelId) => Number.isFinite(labelId) && labelId > 0)));
      return this.request(`/email/emails/${encodeURIComponent(String(emailId))}/labels`, {
        method: 'PATCH',
        body: JSON.stringify({ labelIds: normalizedLabelIds })
      });
    }

    async getThreadEmails(threadId: number | string, options: { page?: number; pageSize?: number; limit?: number; q?: string } = {}): Promise<{
      emails: any[];
      pagination: { page: number; pageSize: number; total: number; totalPages: number };
    }> {
      const params = new URLSearchParams();
      if (options.page) params.set('page', String(options.page));
      if (options.pageSize) params.set('pageSize', String(options.pageSize));
      if (!options.pageSize && options.limit) params.set('pageSize', String(options.limit));
      if (options.q && options.q.trim()) params.set('q', options.q.trim());
      if (!params.has('page')) params.set('page', '1');
      if (!params.has('pageSize')) params.set('pageSize', '50');
      return this.request(`/email/threads/${encodeURIComponent(String(threadId))}/emails?${params.toString()}`);
    }

    async getCategoryEmails(categoryKey: string, options: {
      page?: number;
      pageSize?: number;
      limit?: number;
      q?: string;
      folderPath?: string;
      labelId?: number;
    } = {}): Promise<{
      emails: any[];
      pagination: { page: number; pageSize: number; total: number; totalPages: number };
    }> {
      const params = new URLSearchParams();
      if (options.page) params.set('page', String(options.page));
      if (options.pageSize) params.set('pageSize', String(options.pageSize));
      if (!options.pageSize && options.limit) params.set('pageSize', String(options.limit));
      if (options.q && options.q.trim()) params.set('q', options.q.trim());
      if (options.folderPath && options.folderPath.trim()) params.set('folderPath', options.folderPath.trim());
      if (options.labelId && Number(options.labelId) > 0) params.set('labelId', String(options.labelId));
      if (!params.has('page')) params.set('page', '1');
      if (!params.has('pageSize')) params.set('pageSize', '50');
      return this.request(`/email/categories/${encodeURIComponent(String(categoryKey))}/emails?${params.toString()}`);
    }

    async runBatchEmailAction(payload: {
      action: 'mark_read' | 'mark_unread' | 'star' | 'unstar' | 'archive' | 'trash' | 'move';
      emailIds: Array<number | string>;
      targetFolderPath?: string;
    }): Promise<{ success: boolean; action: string; total: number; succeeded: number; failed: number; results: any[] }> {
      return this.request('/email/emails/batch', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          emailIds: Array.from(new Set((payload?.emailIds || [])
            .map((emailId) => Number(emailId))
            .filter((emailId) => Number.isFinite(emailId) && emailId > 0)))
        })
      });
    }

    async syncEmailProviderMetadata(limit: number = 500): Promise<{ success: boolean; scanned: number; updated: number }> {
      return this.request('/email/metadata/sync', {
        method: 'POST',
        body: JSON.stringify({ limit })
      });
    }

    async setEmailReadStatus(emailId: number | string, isRead: boolean): Promise<{ success: boolean; id: number; isRead: boolean; flags: string[] }> {
      return this.request(`/email/emails/${encodeURIComponent(String(emailId))}/read-status`, {
        method: 'PATCH',
        body: JSON.stringify({ isRead })
      });
    }

    async setEmailStarStatus(emailId: number | string, starred: boolean): Promise<{ success: boolean; id: number; starred: boolean; flags: string[] }> {
      return this.request(`/email/emails/${encodeURIComponent(String(emailId))}/star-status`, {
        method: 'PATCH',
        body: JSON.stringify({ starred })
      });
    }

    async moveEmailToFolder(emailId: number | string, targetFolderPath: string): Promise<{ success: boolean; id: number; folderPath: string }> {
      return this.request(`/email/emails/${encodeURIComponent(String(emailId))}/move`, {
        method: 'POST',
        body: JSON.stringify({ targetFolderPath })
      });
    }

    async moveEmailToTrash(emailId: number | string): Promise<{ success: boolean; id: number; folderPath: string }> {
      return this.request(`/email/emails/${encodeURIComponent(String(emailId))}/trash`, {
        method: 'POST'
      });
    }

    async syncFolder(folderPath: string, limit: number = 50): Promise<{ success: boolean; count: number; emails: any[] }> {
      return this.request(`/email/folders/${encodeURIComponent(folderPath)}/sync`, {
        method: 'POST',
        body: JSON.stringify({ limit })
      });
    }

    async syncAllFolders(): Promise<{ success: boolean; results: any[] }> {
      return this.request('/email/sync-all', {
        method: 'POST'
      });
    }

    async getEmailSyncStatus(): Promise<any[]> {
      return this.request('/email/sync-status');
    }

    async runInvoiceMonitor(limit: number = 30): Promise<any> {
      return this.request('/email/invoice-monitor/run', {
        method: 'POST',
        body: JSON.stringify({ limit })
      });
    }
  };
}
