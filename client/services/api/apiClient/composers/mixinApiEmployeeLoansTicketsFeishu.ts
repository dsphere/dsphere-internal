import { mixinApiBankCloudUploadExpenses } from './mixinApiBankCloudUploadExpenses.js';
import { mixinEmployeeLoans } from '../modules/mixinEmployeeLoans.js';
import { mixinTicketsFeishuWatchers } from '../modules/mixinTicketsFeishuWatchers.js';

/** After `mixinApiBankCloudUploadExpenses`. Composes (inner→outer): mixinEmployeeLoans → mixinTicketsFeishuWatchers */
export function mixinApiEmployeeLoansTicketsFeishu<T extends ReturnType<typeof mixinApiBankCloudUploadExpenses>>(Base: T) {
  return mixinTicketsFeishuWatchers(mixinEmployeeLoans(Base));
}
