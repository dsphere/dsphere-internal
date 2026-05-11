import {
  BarChart3,
  Building2,
  CreditCard,
  FileText,
  Globe,
  HardDrive,
  Mail,
  Wallet,
  ReceiptText,
  Settings,
  Sparkles,
  UserCog
} from 'lucide-react';
import type { AdminTab } from '../../types';
import type { ReactNode } from 'react';

export type AdminNavItem = {
  id: AdminTab;
  href: string;
  label: string;
  icon: ReactNode;
};

export function buildAdminNavItems(navBase: string, t: (key: string) => string): AdminNavItem[] {
  return [
    { id: 'overview', href: `${navBase}admin/overview`, label: t('nav.overview'), icon: <BarChart3 size={16} /> },
    { id: 'tenants', href: `${navBase}admin/tenants`, label: t('nav.tenants'), icon: <Building2 size={16} /> },
    { id: 'plans', href: `${navBase}admin/plans`, label: t('nav.plans'), icon: <Settings size={16} /> },
    { id: 'storage', href: `${navBase}admin/storage`, label: t('nav.storage'), icon: <HardDrive size={16} /> },
    { id: 'notification-mail', href: `${navBase}admin/notification-mail`, label: t('nav.notificationMail'), icon: <Mail size={16} /> },
    { id: 'alipay', href: `${navBase}admin/alipay`, label: t('nav.alipay'), icon: <CreditCard size={16} /> },
    { id: 'wallet-consumption', href: `${navBase}admin/wallet-consumption`, label: t('nav.walletConsumption'), icon: <Wallet size={16} /> },
    { id: 'ai-models', href: `${navBase}admin/ai-models`, label: t('nav.aiModels'), icon: <Sparkles size={16} /> },
    { id: 'invoice-requests', href: `${navBase}admin/invoice-requests`, label: t('nav.invoiceRequests'), icon: <ReceiptText size={16} /> },
    { id: 'admin-users', href: `${navBase}admin/admin-users`, label: t('nav.adminUsers'), icon: <UserCog size={16} /> },
    { id: 'audit', href: `${navBase}admin/audit`, label: t('nav.auditLog'), icon: <FileText size={16} /> },
    { id: 'system', href: `${navBase}admin/system`, label: t('nav.system'), icon: <Globe size={16} /> }
  ];
}
