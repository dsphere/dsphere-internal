import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const DEFAULT_CURRENCY = 'CREDIT';
const MAX_TOPUP_CNY = 100000;
/** Keep in sync with billing.service.js bundled credit line item. */
const CREDIT_RECHARGE_CNY_PER_MILLION = 10_000;

function normalizeBundledCreditMillions(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const maxMillions = MAX_TOPUP_CNY / CREDIT_RECHARGE_CNY_PER_MILLION;
  return Math.round(Math.min(n, maxMillions) * 10_000) / 10_000;
}

function isPrismaTableMissingError(err) {
  return err?.code === 'P2021';
}

function isPrismaForeignKeyError(err) {
  return err?.code === 'P2003';
}

function rethrowWalletDbError(err) {
  if (isPrismaTableMissingError(err)) {
    const e = new Error(
      'Wallet database tables are missing or incomplete. Apply server migrations that create `wallet_accounts` and related tables, then retry.',
    );
    e.statusCode = 503;
    e.cause = err;
    throw e;
  }
  if (isPrismaForeignKeyError(err)) {
    const e = new Error(
      'Cannot open wallet for this workspace: tenant is not linked to a valid organization record.',
    );
    e.statusCode = 400;
    e.cause = err;
    throw e;
  }
  throw err;
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizePage(value, fallback) {
  const num = Math.trunc(toFiniteNumber(value, fallback));
  return num > 0 ? num : fallback;
}

function clampPageSize(value, fallback = 20, max = 100) {
  const num = normalizePage(value, fallback);
  return Math.min(max, num);
}

/**
 * Prisma $queryRaw may return BigInt for integer columns; Express res.json() throws on BigInt.
 */
function toJsonSafePayload(value) {
  if (value == null) return value;
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? Number(v) : v))
    );
  } catch {
    return value;
  }
}

async function ensureWalletAccountWithTx(tx, tenantId) {
  const tid = requireTenantId(tenantId, 'ensureWalletAccountWithTx');
  try {
    return await tx.wallet_accounts.upsert({
      where: { tenant_id: tid },
      create: {
        tenant_id: tid,
        currency: DEFAULT_CURRENCY,
        balance_credits: 0,
        status: 'active',
      },
      update: {},
    });
  } catch (err) {
    rethrowWalletDbError(err);
  }
}

export async function ensureWalletAccount(tenantId) {
  const tid = requireTenantId(tenantId, 'ensureWalletAccount');
  try {
    return await prisma.wallet_accounts.upsert({
      where: { tenant_id: tid },
      create: {
        tenant_id: tid,
        currency: DEFAULT_CURRENCY,
        balance_credits: 0,
        status: 'active',
      },
      update: {},
    });
  } catch (err) {
    rethrowWalletDbError(err);
  }
}

export async function listTenantWalletTransactions(tenantId, options = {}) {
  const tid = requireTenantId(tenantId, 'listTenantWalletTransactions');
  const limit = clampPageSize(options.limit, 20, 100);
  try {
    const rows = await prisma.wallet_transactions.findMany({
      where: { tenant_id: tid },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: limit,
      include: {
        wallet_topup_orders: { select: { id: true, amount_cny_minor: true } },
      },
    });
    return rows.map(attachTopupOrderCash);
  } catch (err) {
    if (isPrismaTableMissingError(err)) return [];
    throw err;
  }
}

/**
 * Strips the Prisma relation and exposes `topup_amount_cny_minor` (order cash in fen) for the client.
 * This is the source of truth for CNY for paid top-ups (not `amount_credits` / metadata alone).
 * @param {any} row
 */
function attachTopupOrderCash(row) {
  if (!row || typeof row !== 'object') return row;
  const { wallet_topup_orders: topup, ...rest } = row;
  const minor = topup?.amount_cny_minor;
  return {
    ...rest,
    topup_amount_cny_minor:
      minor != null && Number.isFinite(Number(minor)) && Number(minor) > 0
        ? Number(minor)
        : null,
  };
}

export async function getTenantWalletSummary(tenantId) {
  const tid = requireTenantId(tenantId, 'getTenantWalletSummary');
  const account = await ensureWalletAccount(tid);
  const transactions = await listTenantWalletTransactions(tid, { limit: 20 });

  let spentCredits = 0;
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await prisma.wallet_transactions.aggregate({
      where: {
        tenant_id: tid,
        direction: 'debit',
        created_at: { gte: thirtyDaysAgo },
      },
      _sum: { amount_credits: true },
    });
    spentCredits = toFiniteNumber(result._sum.amount_credits);
  } catch (err) {
    if (!isPrismaTableMissingError(err)) throw err;
  }

  let lastTopup = null;
  try {
    lastTopup = await prisma.wallet_topup_orders.findFirst({
      where: { tenant_id: tid, status: 'paid' },
      orderBy: [{ paid_at: 'desc' }, { created_at: 'desc' }],
      select: { paid_at: true },
    });
  } catch (err) {
    if (!isPrismaTableMissingError(err)) throw err;
  }

  const payload = {
    account: account
      ? {
          id: account.id,
          tenant_id: account.tenant_id,
          currency: account.currency,
          balance_credits: toFiniteNumber(account.balance_credits),
          status: account.status,
          last_topup_at: lastTopup?.paid_at || account.last_topup_at || null,
          created_at: account.created_at || null,
          updated_at: account.updated_at || null,
        }
      : null,
    metrics: {
      spent_credits_last_30d: spentCredits,
    },
    transactions,
  };
  return toJsonSafePayload(payload);
}

export async function createMockWalletTopup(tenantId, actorUserId, payload = {}) {
  const tid = requireTenantId(tenantId, 'createMockWalletTopup');
  const amountCny = toFiniteNumber(payload.amountCny, 0);
  if (!Number.isFinite(amountCny) || amountCny <= 0) {
    const err = new Error('amountCny must be a positive number');
    err.statusCode = 400;
    throw err;
  }
  if (amountCny > MAX_TOPUP_CNY) {
    const err = new Error(`amountCny must be <= ${MAX_TOPUP_CNY}`);
    err.statusCode = 400;
    throw err;
  }

  const amountCnyMinor = Math.round(amountCny * 100);
  const creditsToGrant = amountCnyMinor;
  const orderId = randomUUID();
  const transactionId = randomUUID();
  const outTradeNo = `wltop_mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 64);
  const actorId = Number.isInteger(Number(actorUserId)) ? Number(actorUserId) : null;

  await prisma.$transaction(async (tx) => {
    await ensureWalletAccountWithTx(tx, tid);

    // Pessimistic lock for balance consistency — no native Prisma equivalent
    const lockedRows = await tx.$queryRaw`
      SELECT id, balance_credits
        FROM wallet_accounts
       WHERE tenant_id = ${tid}
       LIMIT 1
       FOR UPDATE`;
    const lockedAccount = lockedRows[0];
    if (!lockedAccount) {
      throw new Error('Wallet account not found after initialization');
    }

    const walletAccountId = Number(lockedAccount.id);
    const nextBalance = toFiniteNumber(lockedAccount.balance_credits) + creditsToGrant;

    await tx.wallet_topup_orders.create({
      data: {
        id: orderId,
        tenant_id: tid,
        wallet_account_id: walletAccountId,
        out_trade_no: outTradeNo,
        amount_cny_minor: amountCnyMinor,
        credits_to_grant: creditsToGrant,
        status: 'paid',
        payment_channel: 'alipay_mock',
        notify_payload_json: { provider: 'alipay_mock', amountCny },
        created_by: actorId,
        paid_at: new Date(),
      },
    });

    await tx.wallet_transactions.create({
      data: {
        id: transactionId,
        tenant_id: tid,
        wallet_account_id: walletAccountId,
        topup_order_id: orderId,
        type: 'topup',
        direction: 'credit',
        amount_credits: creditsToGrant,
        balance_after_credits: nextBalance,
        reference_type: 'wallet_topup_order',
        reference_id: orderId,
        description: `Mock Alipay top-up ¥${amountCny.toFixed(2)}`,
        metadata_json: { amountCnyMinor, provider: 'alipay_mock' },
        created_by: actorId,
      },
    });

    await tx.wallet_accounts.update({
      where: { id: walletAccountId },
      data: {
        balance_credits: nextBalance,
        last_topup_at: new Date(),
      },
    });
  });

  return getTenantWalletSummary(tid);
}

/**
 * Grant wallet credits purchased as part of a subscription Alipay payment (idempotent).
 * Uses reference_type subscription_payment_credit + payment history id.
 *
 * @param {{ tenantId: string, subscriptionPaymentHistoryId: number, creditRechargeMillions: unknown }} opts
 */
export async function grantWalletCreditsForBundledSubscriptionPayment({
  tenantId,
  subscriptionPaymentHistoryId,
  creditRechargeMillions,
}) {
  const tid = requireTenantId(tenantId, 'grantWalletCreditsForBundledSubscriptionPayment');
  const pid = Number(subscriptionPaymentHistoryId);
  if (!Number.isFinite(pid) || pid <= 0) return;

  const millions = normalizeBundledCreditMillions(creditRechargeMillions);
  if (millions <= 0) return;

  const amountCny = Math.round(millions * CREDIT_RECHARGE_CNY_PER_MILLION * 100) / 100;
  const amountCnyMinor = Math.round(amountCny * 100);
  const creditsToGrant = amountCnyMinor;

  try {
    await ensureWalletAccount(tid);
  } catch (err) {
    rethrowWalletDbError(err);
  }

  const refId = String(pid);
  const outTradeNo = `subpay_wltop_${pid}`.slice(0, 64);

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.wallet_transactions.findFirst({
        where: {
          tenant_id: tid,
          reference_type: 'subscription_payment_credit',
          reference_id: refId,
        },
        select: { id: true },
      });
      if (existing) return;

      const lockedRows = await tx.$queryRaw`
        SELECT id, balance_credits
          FROM wallet_accounts
         WHERE tenant_id = ${tid}
         LIMIT 1
         FOR UPDATE`;
      const lockedAccount = lockedRows[0];
      if (!lockedAccount) {
        throw new Error('Wallet account not found after initialization');
      }

      const walletAccountId = Number(lockedAccount.id);
      const nextBalance = toFiniteNumber(lockedAccount.balance_credits) + creditsToGrant;

      const orderId = randomUUID();
      const transactionId = randomUUID();

      await tx.wallet_topup_orders.create({
        data: {
          id: orderId,
          tenant_id: tid,
          wallet_account_id: walletAccountId,
          out_trade_no: outTradeNo,
          amount_cny_minor: amountCnyMinor,
          credits_to_grant: creditsToGrant,
          status: 'paid',
          payment_channel: 'subscription_alipay_bundle',
          notify_payload_json: { subscriptionPaymentHistoryId: pid, creditRechargeMillions: millions, amountCny },
          created_by: null,
          paid_at: new Date(),
        },
      });

      await tx.wallet_transactions.create({
        data: {
          id: transactionId,
          tenant_id: tid,
          wallet_account_id: walletAccountId,
          topup_order_id: orderId,
          type: 'topup',
          direction: 'credit',
          amount_credits: creditsToGrant,
          balance_after_credits: nextBalance,
          reference_type: 'subscription_payment_credit',
          reference_id: refId,
          description: `Subscription payment — ${millions}M credits (¥${amountCny.toFixed(2)})`,
          metadata_json: { subscriptionPaymentHistoryId: pid, creditRechargeMillions: millions, amountCnyMinor },
          created_by: null,
        },
      });

      await tx.wallet_accounts.update({
        where: { id: walletAccountId },
        data: {
          balance_credits: nextBalance,
          last_topup_at: new Date(),
        },
      });
    });
  } catch (err) {
    rethrowWalletDbError(err);
  }
}

export async function listPlatformWalletBalances(options = {}) {
  const page = normalizePage(options.page, 1);
  const pageSize = clampPageSize(options.pageSize, 20, 100);
  const search = String(options.search || '').trim();
  const offset = (page - 1) * pageSize;

  const tenantWhere = search
    ? { OR: [{ name: { contains: search } }, { slug: { contains: search } }] }
    : undefined;

  const [tenants, total] = await prisma.$transaction([
    prisma.tenants.findMany({
      where: tenantWhere,
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        created_at: true,
        wallet_accounts: {
          select: { balance_credits: true, status: true, last_topup_at: true },
        },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: pageSize,
    }),
    prisma.tenants.count({ where: tenantWhere }),
  ]);

  const tenantIds = tenants.map((t) => t.id);

  const [topupDates, spentByTenant] = tenantIds.length
    ? await prisma.$transaction([
        prisma.wallet_topup_orders.groupBy({
          by: ['tenant_id'],
          where: { tenant_id: { in: tenantIds }, status: 'paid' },
          _max: { paid_at: true },
        }),
        prisma.wallet_transactions.groupBy({
          by: ['tenant_id'],
          where: {
            tenant_id: { in: tenantIds },
            direction: 'debit',
            created_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
          },
          _sum: { amount_credits: true },
        }),
      ])
    : [[], []];

  const topupMap = new Map(topupDates.map((r) => [r.tenant_id, r._max.paid_at]));
  const spentMap = new Map(spentByTenant.map((r) => [r.tenant_id, r._sum.amount_credits]));

  return {
    rows: tenants.map((t) => {
      const wa = t.wallet_accounts[0];
      return {
        id: t.id,
        name: t.name,
        slug: t.slug,
        status: t.status,
        balance_credits: toFiniteNumber(wa?.balance_credits),
        wallet_status: wa?.status || 'not_initialized',
        last_topup_at: topupMap.get(t.id) || wa?.last_topup_at || null,
        spent_credits_last_30d: toFiniteNumber(spentMap.get(t.id)),
      };
    }),
    total,
    page,
    pageSize,
  };
}

export async function listTenantAiUsage(tenantId, options = {}) {
  const tid = requireTenantId(tenantId, 'listTenantAiUsage');
  const page = normalizePage(options.page, 1);
  const pageSize = clampPageSize(options.pageSize, 20, 100);
  const offset = (page - 1) * pageSize;

  try {
    const [rows, total] = await prisma.$transaction([
      prisma.wallet_ai_usage.findMany({
        where: { tenant_id: tid },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: offset,
        take: pageSize,
        select: {
          id: true,
          operation: true,
          provider: true,
          model_name: true,
          model_source: true,
          prompt_tokens: true,
          completion_tokens: true,
          total_tokens: true,
          charged_credits: true,
          status: true,
          created_at: true,
          user_id: true,
        },
      }),
      prisma.wallet_ai_usage.count({ where: { tenant_id: tid } }),
    ]);

    // Fetch user info separately (no direct relation between wallet_ai_usage and users)
    const userIds = [...new Set(rows.map((r) => r.user_id).filter((id) => id != null))];
    const users = userIds.length > 0
      ? await prisma.users.findMany({
          where: { id: { in: userIds }, tenant_id: tid },
          select: { id: true, name: true, avatar_url: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const enriched = rows.map((r) => {
      const user = r.user_id != null ? userMap.get(r.user_id) : null;
      return { ...r, user_name: user?.name ?? null, user_avatar_url: user?.avatar_url ?? null };
    });

    return toJsonSafePayload({ rows: enriched, total, page, pageSize });
  } catch (err) {
    if (isPrismaTableMissingError(err)) return { rows: [], total: 0, page, pageSize };
    throw err;
  }
}

export async function walletTransactionBelongsToTenant(tenantId, transactionId) {
  const tid = requireTenantId(tenantId, 'walletTransactionBelongsToTenant');
  const row = await prisma.wallet_transactions.findFirst({
    where: { id: String(transactionId), tenant_id: tid },
    select: { id: true },
  });
  return Boolean(row?.id);
}
