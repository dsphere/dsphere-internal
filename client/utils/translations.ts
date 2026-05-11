import { common } from './locales/common';
import { dashboard } from './locales/dashboard';
import { customer } from './locales/customer';
import { order } from './locales/order';
import { settings } from './locales/settings';
import { rdproject } from './locales/rdproject';
import { expense } from './locales/expense';
import { recruitment } from './locales/recruitment';
import { teams } from './locales/teams';
import { productroadmap } from './locales/productroadmap';
import { license } from './locales/license';
import { customerqa } from './locales/customerqa';
import { deliveryassets } from './locales/deliveryassets';
import { approval } from './locales/approval';
import { deliveryCenter } from './locales/deliveryCenter';
import { dlp } from './locales/dlp';
import { email } from './locales/email';

export type Language = 'en' | 'zh';

export const translations = {
  en: {
    ...common.en,
    ...dashboard.en,
    ...customer.en,
    ...order.en,
    ...settings.en,
    ...rdproject.en,
    ...expense.en,
    ...recruitment.en,
    ...teams.en,
    ...productroadmap.en,
    ...license.en,
    ...customerqa.en,
    ...deliveryassets.en,
    ...approval.en,
    ...deliveryCenter.en,
    ...dlp.en,
    ...email.en,
  },
  zh: {
    ...common.zh,
    ...dashboard.zh,
    ...customer.zh,
    ...order.zh,
    ...settings.zh,
    ...rdproject.zh,
    ...expense.zh,
    ...recruitment.zh,
    ...teams.zh,
    ...productroadmap.zh,
    ...license.zh,
    ...customerqa.zh,
    ...deliveryassets.zh,
    ...approval.zh,
    ...deliveryCenter.zh,
    ...dlp.zh,
    ...email.zh,
  }
};