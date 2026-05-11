import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminPlansProps {
  className?: string;
}

export default function AdminPlans({ className }: AdminPlansProps) {
  void mountOpAdminApp({ activeTab: 'plans' });
  return <div className={className} data-admin-tab="plans" />;
}
