/**
 * Sales vs accountant **row scoping** when `isFullAccess` is false (see `order.controller` / `quote.controller`).
 * **Unscoped** “see all orders/quotes” is gated by `hasUnscopedSalesFinanceAccess(req)` → `API_SETTINGS_READ` (`authz.js`), not here.
 * Access scope is based on authenticated identity (creator / following sales owner),
 * not hardcoded role-name checks.
 */
import prisma from '../../utils/prisma.js';

const normalize = (value) => String(value || '').trim();

const buildFollowingSalesWhere = (normalizedUserName) => ({
  following_sales_member: normalizedUserName
});

export const buildSalesFinanceListAclWhere = (userName, creatorField = 'created_by', isFullAccess = false) => {
  if (isFullAccess) return {};

  const normalizedUserName = normalize(userName);
  if (!normalizedUserName) {
    return { [creatorField]: '__NO_ACCESS__' };
  }

  return { [creatorField]: normalizedUserName };
};

export const canAccessFinancialCustomer = async ({ userName, customerId, isFullAccess = false }) => {
  if (isFullAccess) return true;

  const normalizedUserName = normalize(userName);
  if (!normalizedUserName) return false;

  const customerIdNum = Number(customerId);
  if (!Number.isFinite(customerIdNum)) return false;

  const customer = await prisma.customers.findFirst({
    where: {
      id: customerIdNum,
      ...buildFollowingSalesWhere(normalizedUserName)
    },
    select: { id: true }
  });

  return Boolean(customer);
};

export const canAccessSalesFinanceRecord = async ({
  userName,
  creatorName,
  customerId,
  isFullAccess = false
}) => {
  if (isFullAccess) return true;
  const normalizedUserName = normalize(userName);
  const normalizedCreator = normalize(creatorName);
  if (normalizedUserName && normalizedCreator && normalizedUserName === normalizedCreator) return true;
  return canAccessFinancialCustomer({ userName, customerId, isFullAccess });
};
