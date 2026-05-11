import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminStorageProps {
  className?: string;
}

export default function AdminStorage({ className }: AdminStorageProps) {
  void mountOpAdminApp({ activeTab: 'storage' });
  return <div className={className} data-admin-tab="storage" />;
}
