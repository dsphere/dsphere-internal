import React, { useState } from 'react';
import { TenantMembership, User } from '../../types';
import { api } from '../../services/api';
import { Building2, Loader2 } from 'lucide-react';

interface TenantSelectorProps {
  tenants: TenantMembership[];
  pendingToken: string;
  onSuccess: (user: User) => void;
  onError?: (message: string) => void;
}

export function TenantSelector({ tenants, pendingToken, onSuccess, onError }: TenantSelectorProps) {
  const [selecting, setSelecting] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleSelect = async (tenantId: string) => {
    setSelecting(tenantId);
    setError('');
    try {
      const user = await api.selectTenant(pendingToken, tenantId);
      onSuccess(user);
    } catch (err: any) {
      const msg = err?.message || 'Failed to sign in to the selected workspace';
      setError(msg);
      onError?.(msg);
    } finally {
      setSelecting(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-800">Select Workspace</h2>
        <p className="mt-1 text-sm text-gray-500">
          Your account belongs to multiple workspaces. Choose one to continue.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-3">
        {tenants.map((tenant) => {
          const isSelecting = selecting === tenant.id;
          return (
            <button
              key={tenant.id}
              onClick={() => handleSelect(tenant.id)}
              disabled={selecting !== null}
              className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-5 py-4 text-left shadow-sm transition hover:border-blue-400 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {tenant.logoUrl ? (
                <img
                  src={tenant.logoUrl}
                  alt={tenant.name}
                  className="h-10 w-10 rounded-lg object-contain"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
                  <Building2 size={20} className="text-blue-600" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-gray-800">{tenant.name}</div>
                {tenant.slug && (
                  <div className="truncate text-xs text-gray-400">{tenant.slug}.dsphere.com</div>
                )}
              </div>
              {isSelecting && <Loader2 size={18} className="shrink-0 animate-spin text-blue-500" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
