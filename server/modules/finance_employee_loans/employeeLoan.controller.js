/**
 * Employee loan advances + writeoffs API
 */

import * as svc from './employeeLoan.service.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';
import express from 'express';

const router = express.Router();

function roleFromReq(req) {
    return req.headers['x-user-role'] ? safeDecodeIdentityHeader(req.headers['x-user-role']).trim() || null : null;
}

const _resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

export async function listAdvances(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const filters = {};
        if (req.query.status) filters.status = req.query.status;
        if (req.query.userId) filters.userId = parseInt(req.query.userId, 10);
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const rows = await svc.listAdvances(filters, parseInt(userId, 10), roleFromReq(req), tenantId);
        res.json(rows);
    } catch (e) {
        console.error('listAdvances', e);
        res.status(500).json({ error: 'Failed to list advances' });
    }
}

export async function getAdvance(req, res) {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.getAdvanceById(
            req.params.id,
            parseInt(req.headers['x-user-id'], 10),
            roleFromReq(req),
            tenantId
        );
        if (!row) return res.status(404).json({ error: 'Not found' });
        res.json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('getAdvance', e);
        res.status(500).json({ error: 'Failed to load advance' });
    }
}

export async function downloadAdvancePdf(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const doc = await svc.generateAdvancePdf(
            req.params.id,
            parseInt(userId, 10),
            roleFromReq(req),
            tenantId
        );
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=Employee_Loan_Advance_${req.params.id}.pdf`);
        doc.pipe(res);
        doc.end();
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        console.error('downloadAdvancePdf', e);
        res.status(500).json({ error: e.message || 'Failed to generate advance PDF' });
    }
}

export async function createAdvance(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.createAdvance(req.body, parseInt(userId, 10), tenantId);
        res.status(201).json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        console.error('createAdvance', e);
        res.status(500).json({ error: e.message || 'Failed to create advance' });
    }
}

export async function updateAdvance(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.updateAdvance(req.params.id, req.body, parseInt(userId, 10), roleFromReq(req), tenantId);
        res.json(row);
    } catch (e) {
        if (e.message?.includes('Access denied')) return res.status(403).json({ error: e.message });
        console.error('updateAdvance', e);
        res.status(500).json({ error: e.message || 'Failed to update advance' });
    }
}

export async function deleteAdvance(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        await svc.deleteAdvance(req.params.id, parseInt(userId, 10), roleFromReq(req), tenantId);
        res.status(204).send();
    } catch (e) {
        if (e.message?.includes('Access denied')) return res.status(403).json({ error: e.message });
        console.error('deleteAdvance', e);
        res.status(500).json({ error: e.message || 'Failed to delete advance' });
    }
}

export async function submitAdvance(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.submitAdvance(req.params.id, parseInt(userId, 10), tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('submitAdvance', e);
        res.status(500).json({ error: e.message || 'Failed to submit' });
    }
}

export async function withdrawAdvance(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.withdrawAdvance(req.params.id, parseInt(userId, 10), tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        console.error('withdrawAdvance', e);
        res.status(500).json({ error: e.message || 'Failed to withdraw' });
    }
}

export async function approveAdvance(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.approveAdvance(req.params.id, parseInt(userId, 10), userName, tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        if (e.statusCode === 409) return res.status(409).json({ error: e.message });
        console.error('approveAdvance', e);
        res.status(500).json({ error: e.message || 'Failed to approve' });
    }
}

export async function rejectAdvance(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.rejectAdvance(req.params.id, parseInt(userId, 10), userName, req.body?.reason, tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('rejectAdvance', e);
        res.status(500).json({ error: e.message || 'Failed to reject' });
    }
}

export async function confirmPaid(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.confirmPaid(req.params.id, parseInt(userId, 10), userName, tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('confirmPaid', e);
        res.status(500).json({ error: e.message || 'Failed to confirm payment' });
    }
}

export async function eligibleForWriteoff(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const rows = await svc.listEligibleAdvancesForWriteoff(parseInt(userId, 10), tenantId);
        res.json(rows);
    } catch (e) {
        console.error('eligibleForWriteoff', e);
        res.status(500).json({ error: 'Failed' });
    }
}

export async function listWriteoffs(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const filters = {};
        if (req.query.status) filters.status = req.query.status;
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const rows = await svc.listWriteoffs(filters, parseInt(userId, 10), roleFromReq(req), tenantId);
        res.json(rows);
    } catch (e) {
        console.error('listWriteoffs', e);
        res.status(500).json({ error: 'Failed to list writeoffs' });
    }
}

export async function getWriteoff(req, res) {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.getWriteoffById(
            req.params.id,
            parseInt(req.headers['x-user-id'], 10),
            roleFromReq(req),
            tenantId
        );
        if (!row) return res.status(404).json({ error: 'Not found' });
        res.json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('getWriteoff', e);
        res.status(500).json({ error: 'Failed to load writeoff' });
    }
}

export async function downloadWriteoffPdf(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const doc = await svc.generateWriteoffPdf(
            req.params.id,
            parseInt(userId, 10),
            roleFromReq(req),
            tenantId
        );
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=Employee_Loan_Writeoff_${req.params.id}.pdf`);
        doc.pipe(res);
        doc.end();
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        console.error('downloadWriteoffPdf', e);
        res.status(500).json({ error: e.message || 'Failed to generate writeoff PDF' });
    }
}

export async function createWriteoff(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.createWriteoff(req.body, parseInt(userId, 10), tenantId);
        res.status(201).json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        console.error('createWriteoff', e);
        res.status(500).json({ error: e.message || 'Failed to create writeoff' });
    }
}

export async function updateWriteoff(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.updateWriteoff(req.params.id, req.body, parseInt(userId, 10), roleFromReq(req), tenantId);
        res.json(row);
    } catch (e) {
        if (e.message === 'Access denied') return res.status(403).json({ error: e.message });
        console.error('updateWriteoff', e);
        res.status(500).json({ error: e.message || 'Failed to update writeoff' });
    }
}

export async function submitWriteoff(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.submitWriteoff(req.params.id, parseInt(userId, 10), tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('submitWriteoff', e);
        res.status(400).json({ error: e.message || 'Failed to submit writeoff' });
    }
}

export async function withdrawWriteoff(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.withdrawWriteoff(req.params.id, parseInt(userId, 10), tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        console.error('withdrawWriteoff', e);
        res.status(500).json({ error: e.message || 'Failed to withdraw' });
    }
}

export async function approveWriteoff(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.approveWriteoff(req.params.id, parseInt(userId, 10), userName, tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        console.error('approveWriteoff', e);
        res.status(500).json({ error: e.message || 'Failed to approve writeoff' });
    }
}

export async function rejectWriteoff(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const row = await svc.rejectWriteoff(req.params.id, parseInt(userId, 10), userName, req.body?.reason, tenantId);
        res.json(row);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('rejectWriteoff', e);
        res.status(500).json({ error: e.message || 'Failed to reject writeoff' });
    }
}

router.get('/finance/loans/advances', listAdvances);
router.get('/finance/loans/advances/:id', getAdvance);
router.post('/finance/loans/advances', createAdvance);
router.put('/finance/loans/advances/:id', updateAdvance);
router.delete('/finance/loans/advances/:id', deleteAdvance);
router.post('/finance/loans/advances/:id/submit', submitAdvance);
router.post('/finance/loans/advances/:id/withdraw', withdrawAdvance);
router.post('/finance/loans/advances/:id/approve', approveAdvance);
router.post('/finance/loans/advances/:id/reject', rejectAdvance);
router.post('/finance/loans/advances/:id/confirm-paid', confirmPaid);
router.get('/finance/loans/advances/:id/pdf', downloadAdvancePdf);
router.get('/finance/loans/eligible-writeoff', eligibleForWriteoff);
router.get('/finance/loans/writeoffs', listWriteoffs);
router.get('/finance/loans/writeoffs/:id', getWriteoff);
router.post('/finance/loans/writeoffs', createWriteoff);
router.put('/finance/loans/writeoffs/:id', updateWriteoff);
router.post('/finance/loans/writeoffs/:id/submit', submitWriteoff);
router.post('/finance/loans/writeoffs/:id/withdraw', withdrawWriteoff);
router.post('/finance/loans/writeoffs/:id/approve', approveWriteoff);
router.post('/finance/loans/writeoffs/:id/reject', rejectWriteoff);
router.get('/finance/loans/writeoffs/:id/pdf', downloadWriteoffPdf);
