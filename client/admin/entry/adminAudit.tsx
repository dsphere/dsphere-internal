import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminAuditProps {
  className?: string;
}

export default function AdminAudit({ className }: AdminAuditProps) {
  void mountOpAdminApp({ activeTab: 'audit' });
  return <div className={className} data-admin-tab="audit" />;
}
