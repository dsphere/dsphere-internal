import { mountOpAdminApp } from './mountOpAdminApp';

interface AdminWalletConsumptionProps {
  className?: string;
}

export default function AdminWalletConsumption({ className }: AdminWalletConsumptionProps) {
  void mountOpAdminApp({ activeTab: 'wallet-consumption' });
  return <div className={className} data-admin-tab="wallet-consumption" />;
}
