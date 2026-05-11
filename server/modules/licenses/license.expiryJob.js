// Runs daily at 00:05
// Updates all license_records status to Expiring/Expired based on valid_until
import { updateExpiringStatuses } from './license.service.js';
import prisma from '../../utils/prisma.js';

export default {
  schedule: '5 0 * * *',
  async handle() {
    const tenants = await prisma.tenants.findMany({ select: { id: true } });
    for (const tenant of tenants) {
      await updateExpiringStatuses(tenant.id);
    }
  }
};