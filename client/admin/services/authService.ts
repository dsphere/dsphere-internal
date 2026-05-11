import { request } from './adminClient';

export interface OpUser {
  id: number;
  displayName: string;
  isAdmin: boolean;
}

export interface OpPlatformUser {
  id: number;
  email: string;
  displayName: string;
  isAdmin: boolean;
  status: 'active' | 'inactive';
  createdAt: string;
}

export const authService = {
  sendCode(email: string): Promise<{ ok: true }> {
    return request('/operation-platform-auth/send-code', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  verifyCode(email: string, code: string): Promise<{ ok: true; user: OpUser }> {
    return request('/operation-platform-auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
  },

  me(): Promise<OpUser> {
    return request('/operation-platform-auth/me', { suppressErrorStatuses: [401] });
  },

  logout(): Promise<{ ok: true }> {
    return request('/operation-platform-auth/logout', { method: 'POST' });
  },

  changePassword(password: string): Promise<{ message: string }> {
    return request('/operation-platform-auth/op-password', {
      method: 'PUT',
      body: JSON.stringify({ password }),
    });
  },
};

export const opUserService = {
  list(): Promise<OpPlatformUser[]> {
    return request('/platform-admin/op-users');
  },

  create(payload: {
    email: string;
    displayName?: string;
    isAdmin?: boolean;
  }): Promise<{ id: number; ok: true }> {
    return request('/platform-admin/op-users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(
    id: number,
    payload: { displayName?: string; isAdmin?: boolean; status?: 'active' | 'inactive' }
  ): Promise<{ ok: true }> {
    return request(`/platform-admin/op-users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  remove(id: number, actionCode: string): Promise<{ ok: true }> {
    return request(`/platform-admin/op-users/${id}`, {
      method: 'DELETE',
      headers: { 'X-OP-Action-Code': actionCode }
    });
  },
};
