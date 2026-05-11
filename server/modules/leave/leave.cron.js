import knex from '../../utils/db.js';
import * as leaveRepository from './leave.repository.js';
import { v4 as uuidv4 } from 'uuid';

// Cron: scheduleCron('0 4 * * *', ...) - 每天 4:00 处理过期假期余额
// Workday check: isWorkday() - 不区分工作日，每天执行

const logger = {
  info: (...args) => console.log('[leave:cron]', ...args),
  error: (...args) => console.error('[leave:cron]', ...args),
};

/**
 * Daily cron job: reduce total_amount by the remaining (expired) balance.
 * Entitlements with remaining = 0 are already "expired" in effect and skipped.
 * This preserves the full entitlement record for audit while accurately reflecting
 * the used + frozen amounts (no remaining balance).
 *
 * Uses batch updates (O(1) DB round-trips) instead of per-record updates (O(n)).
 *
 * IMPORTANT: run BEFORE the annual carryover cron on Jan 1 so that carryover
 * can still read the original total_amount and compute remaining = total - used - frozen.
 * If carryover runs first (at 3 AM) and expiry runs after (at 4 AM), the remaining
 * balance will already have been transferred to new-year carryover entitlements.
 */
export async function processExpiredLeaveEntitlements() {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expired = await knex('leave_entitlements')
      .whereNotNull('valid_to')
      .andWhere('valid_to', '<', today)
      .andWhereRaw('(total_amount - used_amount - frozen_amount) > 0')
      .select('id', 'total_amount', 'used_amount', 'frozen_amount');

    if (expired.length === 0) {
      logger.info('no expired entitlements to process');
      return { processed: 0 };
    }

    const updates = expired.map((item) => {
      const used = Number(item.used_amount || 0);
      const frozen = Number(item.frozen_amount || 0);
      const remaining = Number(item.total_amount || 0) - used - frozen;
      const newTotal = Number(item.total_amount) - remaining;
      return { id: item.id, newTotal, remaining };
    });

    const caseWhen = updates
      .map((u) => `WHEN id = '${u.id}' THEN ${u.newTotal}`)
      .join(' ');
    await knex.raw(
      `UPDATE leave_entitlements SET total_amount = CASE ${caseWhen} END, updated_at = NOW() WHERE id IN (${updates.map((u) => `'${u.id}'`).join(', ')})`
    );

    const auditLogs = updates.map((u) => {
      const orig = expired.find((e) => e.id === u.id);
      return {
        id: uuidv4(),
        action_type: 'ENTITLEMENT_EXPIRE',
        target_id: u.id,
        operated_by: 0,
        before_state: { total_amount: orig.total_amount, remaining: u.remaining },
        after_state: { total_amount: u.newTotal, expired_amount: u.remaining },
        reason: 'auto expiry by daily cron'
      };
    });

    for (const log of auditLogs) {
      await leaveRepository.createAuditLog(log);
    }

    logger.info(`processed ${updates.length} expired entitlements`);
    return { processed: updates.length };
  } catch (err) {
    logger.error('processExpiredLeaveEntitlements failed:', err?.message || err);
    throw err;
  }
}
