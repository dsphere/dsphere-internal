import prisma from '../../utils/prisma.js';
import { prismaTenantData, requireTenantId, resolveTenantIdFromUserId } from '../../utils/tenantScope.js';
import { isAllowed } from './usageConstants.js';

const TIMEZONE = 'Asia/Shanghai';

/**
 * Parse yyyy-MM-dd (Asia/Shanghai date) to UTC Date for start of day and end of day.
 */
function parseDateRange(fromYmd, toYmd) {
  const start = new Date(`${fromYmd}T00:00:00+08:00`);
  const end = new Date(`${toYmd}T23:59:59.999+08:00`);
  return { start, end };
}

/**
 * @param {string} userId
 * @param {Array<{ module: string, function: string, session_id?: string }>} events
 * @returns {Promise<number>} number of events written
 */
export async function writeEvents(userId, events, tenantId = null) {
  if (!userId || !Array.isArray(events) || events.length === 0) {
    return 0;
  }
  const occurredAt = new Date();
  const valid = events.filter((e) => e && typeof e.module === 'string' && typeof e.function === 'string' && isAllowed(e.module, e.function));
  if (valid.length === 0) return 0;

  let tid = tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null;
  if (!tid) tid = await resolveTenantIdFromUserId(userId);
  tid = requireTenantId(tid, 'writeEvents');
  const tenantPayload = prismaTenantData(tid);
  const rows = valid.map((e) => ({
    user_id: String(userId),
    occurred_at: occurredAt,
    module: e.module,
    function: e.function,
    session_id: e.session_id != null ? String(e.session_id).slice(0, 128) : null,
    ...tenantPayload,
  }));

  await prisma.usage_events.createMany({ data: rows });
  return rows.length;
}

/**
 * @param {string} from yyyy-MM-dd
 * @param {string} to yyyy-MM-dd
 * @param {string} [moduleFilter] optional module filter
 * @returns {Promise<Array<{ date: string, module: string, function: string, count: number }>>}
 */
export async function getDailyByModule(from, to, moduleFilter, tenantId = null) {
  const tid = requireTenantId(tenantId, 'getDailyByModule');
  const { start, end } = parseDateRange(from, to);
  const params = [TIMEZONE, start, end];
  if (moduleFilter) params.push(moduleFilter);
  params.push(tid);

  const results = await prisma.$queryRawUnsafe(
    `SELECT
      DATE(CONVERT_TZ(occurred_at,'UTC',?)) as date,
      module,
      \`function\`,
      COUNT(*) as count
    FROM usage_events e
    JOIN users u ON u.id = CAST(e.user_id AS UNSIGNED)
    WHERE occurred_at >= ? AND occurred_at <= ?
    ${moduleFilter ? ' AND module = ?' : ''}
    AND u.tenant_id = ?
    GROUP BY date, module, \`function\`
    ORDER BY date, module, \`function\``,
    ...params
  );

  return (results || []).map((r) => ({
    date: r.date ? (r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date).slice(0, 10)) : '',
    module: r.module,
    function: r.function,
    count: Number(r.count) || 0,
  }));
}

/**
 * @param {string} from yyyy-MM-dd
 * @param {string} to yyyy-MM-dd
 * @param {string} [userIdFilter] optional user id filter
 * @param {string} [moduleFilter] optional module filter
 * @returns {Promise<Array<{ date: string, userId: string, userName: string | null, module: string, function: string, count: number }>>}
 */
export async function getDailyByUser(from, to, userIdFilter, moduleFilter, tenantId = null) {
  const tid = requireTenantId(tenantId, 'getDailyByUser');
  const { start, end } = parseDateRange(from, to);
  const conditions = ['occurred_at >= ?', 'occurred_at <= ?'];
  const params = [TIMEZONE, start, end];
  if (userIdFilter) {
    conditions.push('user_id = ?');
    params.push(userIdFilter);
  }
  if (moduleFilter) {
    conditions.push('module = ?');
    params.push(moduleFilter);
  }
  conditions.push('u.tenant_id = ?');
  params.push(tid);
  const whereClause = conditions.join(' AND ');

  const results = await prisma.$queryRawUnsafe(
    `SELECT
      DATE(CONVERT_TZ(e.occurred_at,'UTC',?)) as date,
      e.user_id as userId,
      e.module,
      e.\`function\`,
      COUNT(*) as count
    FROM usage_events e
    JOIN users u ON u.id = CAST(e.user_id AS UNSIGNED)
    WHERE ${whereClause}
    GROUP BY date, e.user_id, e.module, e.\`function\`
    ORDER BY date, e.user_id, e.module, e.\`function\``,
    ...params
  );

  const rows = (results || []).map((r) => ({
    date: r.date ? (r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date).slice(0, 10)) : '',
    userId: String(r.userId ?? ''),
    userName: null,
    module: r.module,
    function: r.function,
    count: Number(r.count) || 0,
  }));

  const userIds = [...new Set(rows.map((r) => r.userId))].filter(Boolean);
  if (userIds.length > 0) {
    const ids = userIds.map((id) => parseInt(id, 10)).filter((n) => !Number.isNaN(n));
    const users = await prisma.users.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const nameById = Object.fromEntries(users.map((u) => [String(u.id), u.name || null]));
    rows.forEach((r) => {
      r.userName = nameById[r.userId] ?? null;
    });
  }
  return rows;
}

/**
 * Aggregate usage_events into usage_daily_module and usage_daily_user for date range.
 * @param {string} from yyyy-MM-dd
 * @param {string} to yyyy-MM-dd
 */
export async function aggregateDaily(from, to, tenantId = null) {
  const tid = tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null;
  const { start, end } = parseDateRange(from, to);

  const tenantCondition = tid ? `AND tenant_id = ${prisma.$escape(tid)}` : '';
  const byModule = await prisma.$queryRawUnsafe(
    `SELECT
      DATE(CONVERT_TZ(occurred_at,'UTC',?)) as date,
      module,
      \`function\`,
      COUNT(*) as count
    FROM usage_events
    WHERE occurred_at >= ? AND occurred_at <= ?
    ${tenantCondition}
    GROUP BY date, module, \`function\``,
    TIMEZONE,
    start,
    end
  );

  const byUser = await prisma.$queryRawUnsafe(
    `SELECT
      DATE(CONVERT_TZ(occurred_at,'UTC',?)) as date,
      user_id,
      module,
      \`function\`,
      COUNT(*) as count
    FROM usage_events
    WHERE occurred_at >= ? AND occurred_at <= ?
    ${tenantCondition}
    GROUP BY date, user_id, module, \`function\``,
    TIMEZONE,
    start,
    end
  );

  for (const r of byModule || []) {
    const dateStr = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date).slice(0, 10);
    const dateOnly = new Date(dateStr + 'T00:00:00.000Z');
    await prisma.usage_daily_module.upsert({
      where: {
        date_module_function: {
          date: dateOnly,
          module: r.module,
          function: r.function,
        },
      },
      create: {
        date: dateOnly,
        module: r.module,
        function: r.function,
        count: Number(r.count) || 0,
      },
      update: { count: Number(r.count) || 0, updated_at: new Date() },
    });
  }

  for (const r of byUser || []) {
    const dateStr = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date).slice(0, 10);
    const dateOnly = new Date(dateStr + 'T00:00:00.000Z');
    await prisma.usage_daily_user.upsert({
      where: {
        date_user_id_module_function: {
          date: dateOnly,
          user_id: String(r.user_id),
          module: r.module,
          function: r.function,
        },
      },
      create: {
        date: dateOnly,
        user_id: String(r.user_id),
        module: r.module,
        function: r.function,
        count: Number(r.count) || 0,
      },
      update: { count: Number(r.count) || 0, updated_at: new Date() },
    });
  }
}
