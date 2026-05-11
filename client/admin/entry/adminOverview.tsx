import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminOverviewProps {
  className?: string;
}

export default function AdminOverview({ className }: AdminOverviewProps) {
  void mountOpAdminApp({ activeTab: 'overview' });
  return <div className={className} data-admin-tab="overview" />;
}
