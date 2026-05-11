import React from 'react';
import { parseAdminTenantPath } from '../opAdminPaths';
import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminTenantProps {
  className?: string;
}

export default function AdminTenant({ className }: AdminTenantProps) {
  const parsed = parseAdminTenantPath(window.location.pathname);
  if (!parsed) {
    window.location.replace(new URL('/admin/tenants.html', window.location.origin).toString());
  } else {
    void mountOpAdminApp({
      activeTab: 'tenants',
      tenantPage: { tenantId: parsed.tenantId, initialTab: parsed.tab }
    });
  }
  return <div className={className} data-admin-tab="tenant" />;
}
