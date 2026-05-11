import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminTenantsProps {
  className?: string;
}

export default function AdminTenants({ className }: AdminTenantsProps) {
  void mountOpAdminApp({ activeTab: 'tenants' });
  return <div className={className} data-admin-tab="tenants" />;
}
