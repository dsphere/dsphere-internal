import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminInvoiceRequestsProps {
  className?: string;
}

export default function AdminInvoiceRequests({ className }: AdminInvoiceRequestsProps) {
  void mountOpAdminApp({ activeTab: 'invoice-requests' });
  return <div className={className} data-admin-tab="invoice-requests" />;
}
