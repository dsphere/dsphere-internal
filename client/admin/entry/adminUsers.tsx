import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminUsersProps {
  className?: string;
}

export default function AdminUsers({ className }: AdminUsersProps) {
  void mountOpAdminApp({ activeTab: 'admin-users' });
  return <div className={className} data-admin-tab="admin-users" />;
}
