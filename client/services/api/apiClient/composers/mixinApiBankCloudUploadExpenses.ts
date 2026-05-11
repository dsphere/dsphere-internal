import { mixinApiTodosMembersAuthSettings } from './mixinApiTodosMembersAuthSettings.js';
import { mixinCompanyBankMetadataAudit } from '../modules/mixinCompanyBankMetadataAudit.js';
import { mixinCloudCredentials } from '../modules/mixinCloudCredentials.js';
import { mixinUploadSystemMaintenance } from '../modules/mixinUploadSystemMaintenance.js';
import { mixinInvoicesExpenseClaims } from '../modules/mixinInvoicesExpenseClaims.js';

/** After `mixinApiTodosMembersAuthSettings`. Composes (inner→outer): mixinCompanyBankMetadataAudit → mixinCloudCredentials → mixinUploadSystemMaintenance → mixinInvoicesExpenseClaims */
export function mixinApiBankCloudUploadExpenses<T extends ReturnType<typeof mixinApiTodosMembersAuthSettings>>(Base: T) {
  return mixinInvoicesExpenseClaims(mixinUploadSystemMaintenance(mixinCloudCredentials(mixinCompanyBankMetadataAudit(Base))));
}
