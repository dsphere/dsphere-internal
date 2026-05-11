import { ApiServiceCore } from '../apiServiceCore.js';
import { mixinCustomersCrm } from '../modules/mixinCustomersCrm.js';
import { mixinOrdersQuotesLicenses } from '../modules/mixinOrdersQuotesLicenses.js';
import { mixinSalesProjectsDelivery } from '../modules/mixinSalesProjectsDelivery.js';

/** Root. Composes (inner→outer): mixinCustomersCrm → mixinOrdersQuotesLicenses → mixinSalesProjectsDelivery */
export function mixinApiCustomersOrdersProjects<T extends new (...args: any[]) => ApiServiceCore>(Base: T) {
  return mixinSalesProjectsDelivery(mixinOrdersQuotesLicenses(mixinCustomersCrm(Base)));
}
