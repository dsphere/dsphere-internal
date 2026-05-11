export type Language = 'en' | 'zh';

import { common } from './locales/common';
import { login } from './locales/login';
import { overview } from './locales/overview';
import { tenants } from './locales/tenants';
import { plans } from './locales/plans';
import { storage } from './locales/storage';
import { alipay } from './locales/alipay';
import { notificationMail } from './locales/notificationMail';
import { wallet } from './locales/wallet';
import { aiModels } from './locales/aiModels';
import { invoices } from './locales/invoices';
import { adminUsers } from './locales/adminUsers';
import { audit } from './locales/audit';
import { otp } from './locales/otp';
import { setup } from './locales/setup';
import { system } from './locales/system';

export const translations: Record<Language, Record<string, string>> = {
  en: {
    ...common.en,
    ...login.en,
    ...overview.en,
    ...tenants.en,
    ...plans.en,
    ...storage.en,
    ...notificationMail.en,
    ...alipay.en,
    ...wallet.en,
    ...aiModels.en,
    ...invoices.en,
    ...adminUsers.en,
    ...audit.en,
    ...otp.en,
    ...setup.en,
    ...system.en,
  },
  zh: {
    ...common.zh,
    ...login.zh,
    ...overview.zh,
    ...tenants.zh,
    ...plans.zh,
    ...storage.zh,
    ...notificationMail.zh,
    ...alipay.zh,
    ...wallet.zh,
    ...aiModels.zh,
    ...invoices.zh,
    ...adminUsers.zh,
    ...audit.zh,
    ...otp.zh,
    ...setup.zh,
    ...system.zh,
  },
};
