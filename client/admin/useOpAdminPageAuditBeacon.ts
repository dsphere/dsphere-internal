import { useEffect, useRef } from 'react';
import { platformAdminService } from './services/platformAdminService';
import type { AdminTab } from './types';

const TAB_TO_KEY: Partial<Record<AdminTab, string>> = {
  overview: 'overview',
  tenants: 'tenants',
  plans: 'plans',
  storage: 'storage',
  alipay: 'alipay',
  'ai-models': 'ai-models',
  'invoice-requests': 'invoice-requests',
  'admin-users': 'admin-users',
  audit: 'audit'
};

/**
 * One beacon per MPA full load for allowlisted top-level admin pages, or a tenant sub-page.
 */
export function useOpAdminPageAuditBeacon(args: {
  activeTab: AdminTab;
  tenantPage?: { tenantId: string; initialTab: 'details' | 'members' } | null;
}) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const { activeTab, tenantPage: tp } = args;
    if (tp) {
      void platformAdminService
        .postAuditActivity({
          pageKey: 'tenant',
          tenantId: tp.tenantId,
          tab: tp.initialTab
        })
        .catch(() => {});
      return;
    }
    const k = TAB_TO_KEY[activeTab];
    if (k) {
      void platformAdminService.postAuditActivity({ pageKey: k }).catch(() => {});
    }
  }, [args.activeTab, args.tenantPage?.tenantId, args.tenantPage?.initialTab]);
}
