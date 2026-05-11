/**
 * Billing Routes — authenticated tenant-admin actions + public webhook receiver.
 * Mounted at /api/billing in server/index.js.
 *
 * Protected routes require req.auth.tenantId (via resolveTenantFromHost + session).
 * The /webhook endpoint is public but validated with BILLING_WEBHOOK_SECRET HMAC.
 * Alipay async notify lives in `alipayNotify.routes.js` (mounted before auth in index.js).
 */

import express from 'express';
import crypto from 'crypto';
import {
    getPublicPlans,
    getTenantPurchaseHistory,
    changePlan,
    cancelSubscription,
    updateSubscriptionSeats,
    handleBillingWebhook,
    buildSubscriptionAlipayQrIntent,
    activateSubscriptionAfterPayment,
    sendPaymentFeishuNotify,
    getActiveSubscription,
    quoteSubscriptionChange,
} from './billing.service.js';
import { isAlipayConfigured, alipayTradeQuery } from './alipayClient.js';
import pool from '../../db.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';

const router = express.Router();

function parseJsonObject(value) {
    if (value == null || value === '') return {};
    if (typeof value === 'object' && !Buffer.isBuffer(value)) return { ...value };
    if (typeof value === 'string') {
        try {
            const o = JSON.parse(value);
            return typeof o === 'object' && o !== null ? o : {};
        } catch {
            return {};
        }
    }
    return {};
}

async function findBundledTopupOrderIdsForPurchase(tenantId, purchaseId) {
    const [rows] = await pool.execute(
        `SELECT id, notify_payload_json FROM wallet_topup_orders
         WHERE tenant_id = ? AND status = 'paid' AND payment_channel = 'subscription_alipay_bundle'`,
        [tenantId]
    );
    const pid = Number(purchaseId);
    return rows
        .filter((r) => Number(parseJsonObject(r.notify_payload_json).subscriptionPaymentHistoryId) === pid)
        .map((r) => r.id);
}

/** GET /api/billing/plans — list publicly available plans */
router.get('/plans', async (_req, res) => {
    try {
        const plans = await getPublicPlans();
        return res.json(plans);
    } catch {
        return res.status(500).json({ error: 'Failed to fetch plans' });
    }
});

/** PUT /api/billing/plan — change the current tenant's plan */
router.put('/plan', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) {
        return res.status(400).json({ error: 'No tenant context for billing operation' });
    }

    const {
        planId,
        billingCycle = 'monthly',
        seatCount = 1,
        trialDays = 0,
        storagePerSeatGb = 0,
    } = req.body || {};
    if (!planId) return res.status(400).json({ error: 'planId is required' });

    try {
        const result = await changePlan({
            tenantId,
            planId: Number(planId),
            billingCycle,
            seatCount,
            trialDays,
            storagePerSeatGb,
        });
        return res.json({ ok: true, subscriptionId: result.subscriptionId });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to change plan' });
    }
});

/**
 * POST /api/billing/subscription/preview-change
 * Preview what a subscription change would look like (change type, proration, etc.)
 */
router.post('/subscription/preview-change', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) return res.status(400).json({ error: 'No tenant context' });

    const { planId, billingCycle = 'monthly', seatCount = 1, storagePerSeatGb = 0, creditRechargeMillions = 0 } = req.body;
    if (!planId) return res.status(400).json({ error: 'planId is required' });

    try {
        const currentSub = await getActiveSubscription(tenantId);

        const [[plan]] = await pool.execute(
            'SELECT id, name, unit_price_monthly, unit_price_yearly, storage_unit_price_monthly, storage_unit_price_yearly, yearly_discount_rate, included_storage_gb FROM tenant_plans WHERE id = ?',
            [Number(planId)]
        );
        if (!plan) return res.status(404).json({ error: 'Plan not found' });

        const requested = {
            planId: Number(planId),
            seatCount: Math.max(1, Number(seatCount)),
            storagePerSeatGb: Math.max(0, Number(storagePerSeatGb)),
            billingCycle,
            creditRechargeMillions,
        };

        const quote = quoteSubscriptionChange(currentSub, requested, plan);

        return res.json({
            changeType: quote.changeType,
            current: currentSub ? {
                planId: currentSub.plan_id,
                planName: currentSub.plan_name,
                seatCount: Number(currentSub.seat_count),
                storagePerSeatGb: Number(currentSub.storage_per_seat_gb),
                billingCycle: currentSub.billing_cycle,
                periodEnd: currentSub.current_period_end,
            } : null,
            requested: {
                planId: requested.planId,
                planName: plan.name,
                seatCount: requested.seatCount,
                storagePerSeatGb: requested.storagePerSeatGb,
                billingCycle,
            },
            billing: {
                totalDue: quote.totalDue,
                prorationRatio: quote.prorationRatio,
                ...quote.breakdown,
            },
            effectiveImmediately: quote.effectiveImmediately,
            billingNote: quote.billingNote,
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to preview change' });
    }
});

/** POST /api/billing/subscription/alipay-qr — server-priced Alipay / payment QR payload for current selection */
router.post('/subscription/alipay-qr', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) {
        return res.status(400).json({ error: 'No tenant context for billing operation' });
    }
    const {
        planId,
        billingCycle = 'monthly',
        seatCount = 1,
        storagePerSeatGb = 0,
        creditRechargeMillions = 0,
    } = req.body || {};
    if (!planId) return res.status(400).json({ error: 'planId is required' });
    try {
        const payload = await buildSubscriptionAlipayQrIntent({
            tenantId,
            planId: Number(planId),
            billingCycle,
            seatCount,
            storagePerSeatGb,
            creditRechargeMillions,
        });
        return res.json(payload);
    } catch (err) {
        console.error('[billing] alipay-qr error:', err?.message, err?.stack);
        reportErrorToSystemLog(err, req);
        if (err?.message === 'Plan not found') {
            return res.status(404).json({ error: 'Plan not found' });
        }
        const m = String(err?.message || '');
        // Alipay gateway errors (e.g. 40002 验签失败) — surface so merchants can fix key mismatch
        if (/^Alipay \[\d+\]/.test(m)) {
            return res.status(502).json({
                error: 'Alipay payment request failed',
                detail: m,
                hint:
                    '若使用沙箱网关 (openapi-sandbox.dl.alipaydev.com)，须使用沙箱应用的 APP_ID 与沙箱密钥；正式网关须使用正式应用密钥。请在 Operation Platform 的 AliPay Settings 中配置，并确保开放平台「接口加签方式」中的应用公钥与 private key 为同一对。',
            });
        }
        return res.status(500).json({ error: 'Failed to build payment QR' });
    }
});

/**
 * GET /api/billing/alipay/status/:outTradeNo
 * Poll Alipay payment status for an order created by /subscription/alipay-qr.
 * When Alipay confirms payment (TRADE_SUCCESS), activates the subscription immediately.
 */
router.get('/alipay/status/:outTradeNo', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) return res.status(400).json({ error: 'No tenant context' });

    const { outTradeNo } = req.params;
    if (!outTradeNo) return res.status(400).json({ error: 'outTradeNo is required' });

    try {
        // Check local DB first (faster and works after notify has already fired)
        const [rows] = await pool.execute(
            `SELECT status, alipay_trade_no FROM subscription_payment_history
             WHERE out_trade_no = ? AND tenant_id = ? LIMIT 1`,
            [outTradeNo, tenantId]
        );
        const record = rows[0];
        if (record?.status === 'paid') {
            return res.json({ paid: true, tradeStatus: 'TRADE_SUCCESS', alipayTradeNo: record.alipay_trade_no });
        }

        if (!(await isAlipayConfigured())) {
            return res.status(503).json({
                error: 'AliPay is not configured',
                detail: 'Configure AliPay in Operation Platform before querying payment status.'
            });
        }

        if (!record) {
            return res.status(404).json({ error: 'Order not found' });
        }

        // Query Alipay directly — 40004 (trade not found) means buyer hasn't scanned yet
        try {
            const { tradeStatus, tradeNo } = await alipayTradeQuery(outTradeNo);
            const isPaid = tradeStatus === 'TRADE_SUCCESS' || tradeStatus === 'TRADE_FINISHED';
            const isClosed = tradeStatus === 'TRADE_CLOSED';

            if (isPaid) {
                await activateSubscriptionAfterPayment({ outTradeNo, alipayTradeNo: tradeNo });
            }
            if (isClosed && record?.status === 'pending') {
                await pool.execute(
                    `UPDATE subscription_payment_history SET status = 'closed', updated_at = NOW() WHERE out_trade_no = ? AND status = 'pending'`,
                    [outTradeNo]
                );
            }

            return res.json({ paid: isPaid, tradeStatus, closed: isClosed, alipayTradeNo: tradeNo });
        } catch (queryErr) {
            // 40004 = trade doesn't exist yet (user hasn't scanned); treat as WAIT_BUYER_PAY
            if (/\[40004\]/.test(String(queryErr?.message || ''))) {
                return res.json({ paid: false, tradeStatus: 'WAIT_BUYER_PAY' });
            }
            throw queryErr;
        }
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to query payment status' });
    }
});

/** PATCH /api/billing/subscription — update seat count and/or billing cycle for active subscription */
router.patch('/subscription', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) {
        return res.status(400).json({ error: 'No tenant context for billing operation' });
    }
    const { seatCount, billingCycle, storagePerSeatGb } = req.body || {};
    try {
        const updated = await updateSubscriptionSeats({ tenantId, seatCount, billingCycle, storagePerSeatGb });
        return res.json({ ok: true, subscription: updated });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update subscription' });
    }
});

/** GET /api/billing/purchases — list current tenant purchase history */
router.get('/purchases', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) return res.status(400).json({ error: 'No tenant context' });
    try {
        const rows = await getTenantPurchaseHistory(tenantId);
        return res.json(rows);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to fetch purchase history' });
    }
});

/** DELETE /api/billing/subscription/:id — cancel a subscription */
router.delete('/subscription/:id', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) {
        return res.status(400).json({ error: 'No tenant context' });
    }
    try {
        const ok = await cancelSubscription(tenantId, req.params.id);
        if (!ok) return res.status(404).json({ error: 'Subscription not found' });
        return res.json({ ok: true });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to cancel subscription' });
    }
});

// ---------------------------------------------------------------------------
// Invoice request endpoints
// ---------------------------------------------------------------------------

/** GET /api/billing/invoices — list current tenant's invoice requests */
router.get('/invoices', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) return res.status(400).json({ error: 'No tenant context' });
    try {
        const [rows] = await pool.execute(
            `SELECT id, subscription_id, purchase_id, wallet_topup_order_id, invoice_title, tax_number, amount_snapshot,
                    notes, status, invoice_file_name, rejected_reason, created_at, updated_at
             FROM subscription_invoice_requests
             WHERE tenant_id = ? ORDER BY created_at DESC`,
            [tenantId]
        );
        return res.json(rows);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to fetch invoices' });
    }
});

/** POST /api/billing/invoices — submit an invoice request */
router.post('/invoices', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) return res.status(400).json({ error: 'No tenant context' });

    const { invoiceTitle, taxNumber, amountSnapshot, notes, subscriptionId, purchaseId, walletTopupOrderId } = req.body || {};
    if (!invoiceTitle) return res.status(400).json({ error: 'invoiceTitle is required' });
    if (amountSnapshot == null) return res.status(400).json({ error: 'amountSnapshot is required' });

    const purchaseIdNum = purchaseId != null && purchaseId !== '' ? Number(purchaseId) : null;
    const walletTopId = walletTopupOrderId != null && String(walletTopupOrderId).trim() !== '' ? String(walletTopupOrderId).trim() : '';

    if ((!purchaseIdNum || !Number.isFinite(purchaseIdNum)) && !walletTopId) {
        return res.status(400).json({ error: 'purchaseId or walletTopupOrderId is required' });
    }
    if (purchaseIdNum && walletTopId) {
        return res.status(400).json({ error: 'Provide only one of purchaseId or walletTopupOrderId' });
    }

    try {
        if (walletTopId) {
            const [orderRows] = await pool.execute(
                `SELECT id, tenant_id, status, amount_cny_minor, payment_channel, notify_payload_json
                 FROM wallet_topup_orders WHERE id = ? AND tenant_id = ? LIMIT 1`,
                [walletTopId, tenantId]
            );
            const order = orderRows[0];
            if (!order) return res.status(404).json({ error: 'Top-up record not found' });
            if (order.status !== 'paid') {
                return res.status(400).json({ error: 'Only paid top-ups can be invoiced' });
            }
            const expectedMinor = Number(order.amount_cny_minor);
            const snapshotMinor = Math.round(Number(amountSnapshot) * 100);
            if (!Number.isFinite(snapshotMinor) || snapshotMinor !== expectedMinor) {
                return res.status(400).json({ error: 'amountSnapshot does not match top-up amount' });
            }

            const [dupW] = await pool.execute(
                `SELECT id FROM subscription_invoice_requests
                 WHERE tenant_id = ? AND wallet_topup_order_id = ? AND status IN ('requested','approved','issued')
                 LIMIT 1`,
                [tenantId, walletTopId]
            );
            if (dupW.length > 0) {
                return res.status(400).json({ error: 'An invoice request already exists for this top-up record' });
            }

            const payload = parseJsonObject(order.notify_payload_json);
            const linkedPid = payload.subscriptionPaymentHistoryId != null
                ? Number(payload.subscriptionPaymentHistoryId)
                : null;
            if (order.payment_channel === 'subscription_alipay_bundle' && linkedPid && Number.isFinite(linkedPid)) {
                const [dupP] = await pool.execute(
                    `SELECT id FROM subscription_invoice_requests
                     WHERE tenant_id = ? AND purchase_id = ? AND status IN ('requested','approved','issued')
                     LIMIT 1`,
                    [tenantId, linkedPid]
                );
                if (dupP.length > 0) {
                    return res.status(400).json({
                        error: 'An invoice was already requested for the subscription payment that includes this credit. Void that request first if you need a separate credit-only invoice.',
                    });
                }
            }

            const [result] = await pool.execute(
                `INSERT INTO subscription_invoice_requests
                 (tenant_id, subscription_id, purchase_id, wallet_topup_order_id, invoice_title, tax_number, amount_snapshot, notes, status, created_at, updated_at)
                 VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'requested', NOW(), NOW())`,
                [
                    tenantId,
                    subscriptionId || null,
                    walletTopId,
                    invoiceTitle,
                    taxNumber || null,
                    Number(amountSnapshot),
                    notes || null,
                ]
            );
            return res.status(201).json({ ok: true, id: result.insertId });
        }

        const [purchaseRows] = await pool.execute(
            `SELECT id, tenant_id, total_amount, status
             FROM subscription_payment_history
             WHERE id = ? AND tenant_id = ? LIMIT 1`,
            [purchaseIdNum, tenantId]
        );
        const purchase = purchaseRows[0];
        if (!purchase) return res.status(404).json({ error: 'Payment history record not found' });

        const [dupRows] = await pool.execute(
            `SELECT id FROM subscription_invoice_requests
             WHERE tenant_id = ? AND purchase_id = ? AND status IN ('requested','approved','issued')
             LIMIT 1`,
            [tenantId, purchaseIdNum]
        );
        if (dupRows.length > 0) {
            return res.status(400).json({ error: 'An invoice request already exists for this purchase record' });
        }

        const bundledTopupIds = await findBundledTopupOrderIdsForPurchase(tenantId, purchaseIdNum);
        if (bundledTopupIds.length > 0) {
            const placeholders = bundledTopupIds.map(() => '?').join(',');
            const [wInv] = await pool.execute(
                `SELECT id FROM subscription_invoice_requests
                 WHERE tenant_id = ? AND wallet_topup_order_id IN (${placeholders})
                   AND status IN ('requested','approved','issued') LIMIT 1`,
                [tenantId, ...bundledTopupIds]
            );
            if (wInv.length > 0) {
                return res.status(400).json({
                    error: 'An invoice was already requested for the credit top-up tied to this payment. Void that request first if you need a combined subscription invoice.',
                });
            }
        }

        const [result] = await pool.execute(
            `INSERT INTO subscription_invoice_requests
             (tenant_id, subscription_id, purchase_id, wallet_topup_order_id, invoice_title, tax_number, amount_snapshot, notes, status, created_at, updated_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'requested', NOW(), NOW())`,
            [
                tenantId,
                subscriptionId || null,
                purchaseIdNum,
                invoiceTitle,
                taxNumber || null,
                Number(amountSnapshot),
                notes || null,
            ]
        );
        return res.status(201).json({ ok: true, id: result.insertId });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to submit invoice request' });
    }
});

/** GET /api/billing/invoices/:id/download — signed/direct download for issued invoice file */
router.get('/invoices/:id/download', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) return res.status(400).json({ error: 'No tenant context' });

    try {
        const [rows] = await pool.execute(
            `SELECT id, status, invoice_file_key, invoice_file_name
             FROM subscription_invoice_requests WHERE id = ? AND tenant_id = ? LIMIT 1`,
            [req.params.id, tenantId]
        );
        const record = rows[0];
        if (!record) return res.status(404).json({ error: 'Invoice request not found' });
        if (record.status !== 'issued') return res.status(403).json({ error: 'Invoice file not yet issued' });
        if (!record.invoice_file_key) return res.status(404).json({ error: 'No invoice file attached' });

        // Resolve file path (local storage: uploads directory)
        const { resolve } = await import('path');
        const { createReadStream, existsSync } = await import('fs');
        const filePath = resolve(process.cwd(), 'uploads', 'invoices', record.invoice_file_key);

        if (!existsSync(filePath)) return res.status(404).json({ error: 'Invoice file not found on server' });

        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(record.invoice_file_name || 'invoice.pdf')}"`);
        res.setHeader('Content-Type', 'application/octet-stream');
        createReadStream(filePath).pipe(res);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to download invoice' });
    }
});

/**
 * POST /api/billing/webhook — receive billing provider events.
 * Validates HMAC signature from BILLING_WEBHOOK_SECRET env var.
 * Accepts raw body (must be mounted with express.raw middleware before this router).
 */
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    const secret = process.env.BILLING_WEBHOOK_SECRET;
    if (secret) {
        const signature = String(req.headers['x-billing-signature'] || '').trim();
        const expected = crypto
            .createHmac('sha256', secret)
            .update(req.body)
            .digest('hex');
        if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
            return res.status(401).json({ error: 'Invalid webhook signature' });
        }
    }

    let payload;
    try {
        payload = JSON.parse(req.body.toString());
    } catch {
        return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    try {
        await handleBillingWebhook({
            eventType: payload.type || payload.event_type,
            data: payload.data || payload,
            externalBillingId: payload.id
        });
        return res.json({ received: true });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Webhook processing failed' });
    }
});

/**
 * GET /api/billing/feishu-chats
 * DEV ONLY — list bot-joined Feishu groups to find the chat_id for env config.
 */
router.get('/feishu-chats', async (_req, res) => {
    if (process.env.NODE_ENV === 'production') {
        return res.status(403).json({ error: 'Not available in production' });
    }
    try {
        const feishuClient = (await import('../feishu/feishu.client.js')).default;
        const resp = await feishuClient.authenticatedRequest('/im/v1/chats?page_size=50', { method: 'GET' });
        const items = (resp?.data?.items || []).map(c => ({ chat_id: c.chat_id, name: c.name, description: c.description }));
        return res.json({ chats: items, hint: 'Set BILLING_FEISHU_CHAT_ID=<chat_id> in server/.env' });
    } catch (err) {
        return res.status(500).json({ error: err?.message || 'Failed to list chats' });
    }
});

/**
 * GET /api/billing/test-feishu-card
 * DEV ONLY — send a test Feishu card using the most recent payment record.
 */
router.get('/test-feishu-card', async (req, res) => {
    if (process.env.NODE_ENV === 'production') {
        return res.status(403).json({ error: 'Not available in production' });
    }
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
        const [rows] = await pool.execute(
            `SELECT id, tenant_id, plan_id, billing_cycle, seat_count, storage_per_seat_gb,
                    unit_price_monthly, unit_price_yearly, yearly_discount_rate, total_amount,
                    currency, out_trade_no, alipay_trade_no
             FROM subscription_payment_history
             WHERE tenant_id = ?
             ORDER BY created_at DESC LIMIT 1`,
            [tenantId]
        );
        if (!rows[0]) return res.status(404).json({ error: 'No payment record found' });
        const r = rows[0];
        const now = new Date();
        const cycle = r.billing_cycle || 'monthly';
        await sendPaymentFeishuNotify({
            tenantId: r.tenant_id,
            planId: r.plan_id,
            billingCycle: cycle,
            seatCount: Number(r.seat_count || 1),
            storagePerSeatGb: Number(r.storage_per_seat_gb || 0),
            unitPriceMonthly: Number(r.unit_price_monthly || 0),
            unitPriceYearly: Number(r.unit_price_yearly || 0),
            yearlyDiscountRate: Number(r.yearly_discount_rate || 0),
            totalAmount: Number(r.total_amount || 0),
            currency: r.currency || 'CNY',
            outTradeNo: r.out_trade_no || `test-${Date.now()}`,
            alipayTradeNo: r.alipay_trade_no || null,
            periodStart: now,
            periodEnd: new Date(now.getTime() + (cycle === 'yearly' ? 365 : 30) * 86400000),
        });
        return res.json({ ok: true, message: 'Feishu card sent' });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: err?.message || 'Failed to send test card' });
    }
});

export default router;
