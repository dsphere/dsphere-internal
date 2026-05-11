/**
 * Alipay async notify — MUST be mounted without session / tenant middleware.
 * Alipay POSTs application/x-www-form-urlencoded; global express.urlencoded in index.js parses req.body.
 *
 * Full URL: POST /api/billing/alipay/notify
 */

import express from 'express';
import { verifyAlipayNotify } from './alipayClient.js';
import { activateSubscriptionAfterPayment } from './billing.service.js';

const router = express.Router();

router.post('/notify', async (req, res) => {
    try {
        const params = req.body || {};

        if (!(await verifyAlipayNotify(params))) {
            console.warn('[alipay/notify] Signature verification failed', { out_trade_no: params.out_trade_no });
            return res.type('text/plain').send('fail');
        }

        const { trade_status, out_trade_no, trade_no } = params;

        if (trade_status === 'TRADE_SUCCESS' || trade_status === 'TRADE_FINISHED') {
            await activateSubscriptionAfterPayment({ outTradeNo: out_trade_no, alipayTradeNo: trade_no });
        }

        return res.type('text/plain').send('success');
    } catch (err) {
        console.error('[alipay/notify] Error processing notification:', err?.message || err);
        return res.type('text/plain').send('fail');
    }
});

export default router;
