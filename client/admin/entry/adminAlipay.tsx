import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminAlipayProps {
  className?: string;
}

export default function AdminAlipay({ className }: AdminAlipayProps) {
  void mountOpAdminApp({ activeTab: 'alipay' });
  return <div className={className} data-admin-tab="alipay" />;
}
