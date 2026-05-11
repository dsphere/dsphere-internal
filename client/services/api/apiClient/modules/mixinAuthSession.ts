 
import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
export function mixinAuthSession<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Auth
    async sendActionCode(email: string, actionName: string): Promise<void> {
      return this.request('/auth/send-code', {
        method: 'POST',
        body: JSON.stringify({ email, type: 'ACTION_VERIFICATION', actionName })
      });
    }

    async sendLoginCode(email: string, type?: string, actionName?: string): Promise<void> {
      const body: any = { email };
      if (type) body.type = type;
      if (actionName) body.actionName = actionName;
      return this.request('/auth/send-code', { method: 'POST', body: JSON.stringify(body) });
    }

    async verifyLoginCode(email: string, code: string): Promise<any> {
      return this.request('/auth/verify-code', { method: 'POST', body: JSON.stringify({ email, code }) });
    }

    async verifyActionCode(email: string, code: string): Promise<any> {
      return this.request('/auth/verify-action', { method: 'POST', body: JSON.stringify({ email, code }) });
    }

    async loginWithPassword(email: string, password: string): Promise<any> {
      return this.request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    }

    /** DEBUG: bypass verification - skip email and code, directly login (only works in non-production) */
    async bypassVerify(email: string): Promise<any> {
      return this.request('/auth/bypass-verify', { method: 'POST', body: JSON.stringify({ email }) });
    }

    async updateProfile(data: any): Promise<any> {
      return this.request('/auth/profile', { method: 'PUT', body: JSON.stringify(data) });
    }

    async getMyBankAccountInfo(): Promise<{
      bankCardNumber?: string;
      bankName?: string;
    }> {
      return this.request('/auth/bank-account');
    }

    async updatePassword(id: string, password: string): Promise<any> {
      return this.request('/auth/password', { method: 'PUT', body: JSON.stringify({ id, password }) });
    }

    async getCurrentUser(): Promise<any> {
      return this.request('/auth/me', { cache: 'no-store' });
    }

    /**
     * Same as `getCurrentUser`, but treats 401 as signed-out state and returns null.
     * Useful for app bootstrap flows that should not spam console noise when unauthenticated.
     */
    async getCurrentUserOrNull(): Promise<any | null> {
      try {
        const res = await this.request('/auth/me?optional=1', { cache: 'no-store' });
        if (res && typeof res === 'object' && (res as { authenticated?: boolean }).authenticated === false) {
          return null;
        }
        return res;
      } catch (error: unknown) {
        const status = (error as { status?: number; response?: { status?: number } })?.status
          ?? (error as { response?: { status?: number } })?.response?.status;
        if (status === 401) {
          return null;
        }
        throw error;
      }
    }

    async logout(): Promise<any> {
      return this.request('/auth/logout', { method: 'POST' });
    }

    /** Public: whether Feishu QR tab should show (integration toggle + app credentials). */
    async getFeishuLoginOptions(): Promise<{ feishuQrLoginEnabled: boolean }> {
      return this.request('/feishu-auth/login-options', { method: 'GET', cache: 'no-store' });
    }

    /** Feishu web QR login: bootstrap URL for official QR SDK + OAuth (server has no qrcode REST on cn gateway). */
    async getFeishuQrBootstrap(): Promise<{
      appId: string;
      gotoUrl: string;
      state: string;
      redirectUri: string;
      sdkUrl: string;
    }> {
      return this.request('/feishu-auth/qr-bootstrap', { method: 'GET', cache: 'no-store' });
    }

    async updateUserLanguage(language: string): Promise<any> {
      return this.request('/auth/language', { method: 'PUT', body: JSON.stringify({ language }) });
    }

    async updateSignature(signature: string): Promise<any> {
      return this.request('/auth/signature', { method: 'PUT', body: JSON.stringify({ signature }) });
    }

    /**
     * Multi-tenant: complete login after tenant selection.
     * Call this when the login response contains `requiresTenantSelection: true`.
     */
    async selectTenant(tenantSelectionToken: string, tenantId: string): Promise<any> {
      return this.request('/auth/select-tenant', {
        method: 'POST',
        body: JSON.stringify({ tenantSelectionToken, tenantId })
      });
    }

    /** Check whether a workspace slug is available. */
    async checkTenantSlug(slug: string): Promise<{ available: boolean; slug?: string; reason?: string }> {
      const params = new URLSearchParams({ slug });
      return this.request(`/public/tenants/check-slug?${params}`);
    }

    /** Create a new tenant workspace (public self-signup). */
    async createTenantSignUp(data: {
      orgName: string;
      adminEmail: string;
      adminName?: string;
      password?: string;
    }): Promise<any> {
      return this.request('/public/tenants/signup', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }
  };
}
