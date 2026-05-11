import type { LocaleMap } from './types';

export const wallet: { en: LocaleMap; zh: LocaleMap } = {
  en: {
    'wallet.title': 'Wallet Consumption',
    'wallet.subtitle': 'Review tenant wallet balances and recent platform AI spend',
    'wallet.searchPlaceholder': 'Search tenant name or slug',
    'wallet.col.tenant': 'Tenant',
    'wallet.col.tenantStatus': 'Tenant Status',
    'wallet.col.walletStatus': 'Wallet Status',
    'wallet.col.balance': 'Balance',
    'wallet.col.spent30d': 'Spent (30d)',
    'wallet.col.lastTopup': 'Last Top-up',
    'wallet.credits': 'Credits',
    'wallet.loading': 'Loading wallet balances...',
    'wallet.noRows': 'No wallet rows found.',
  },
  zh: {
    'wallet.title': '钱包消费',
    'wallet.subtitle': '查看租户钱包余额和近期平台 AI 消费',
    'wallet.searchPlaceholder': '搜索租户名称或标识',
    'wallet.col.tenant': '租户',
    'wallet.col.tenantStatus': '租户状态',
    'wallet.col.walletStatus': '钱包状态',
    'wallet.col.balance': '余额',
    'wallet.col.spent30d': '消费 (30天)',
    'wallet.col.lastTopup': '最近充值',
    'wallet.credits': '积分',
    'wallet.loading': '加载钱包余额中...',
    'wallet.noRows': '未找到钱包数据。',
  },
};
