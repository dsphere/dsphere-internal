/**
 * Counterparty entities API (053)
 */

import * as svc from './counterpartyEntities.service.js';
import { evaluateApiPermissionForRequest } from '../../middleware/pageAccess.js';

function userIdFromReq(req) {
    const uid = req.headers['x-user-id'];
    return uid ? parseInt(uid, 10) : null;
}

function tenantIdFromReq(req) {
    return req.auth?.tenantId || req.resolvedTenant?.id || null;
}

export async function exportSnapshot(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const tenantId = tenantIdFromReq(req);
        const payload = await svc.buildExportPayload(userId, canManageAll, tenantId);
        const day = new Date().toISOString().slice(0, 10);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="counterparty-export-${day}.json"`);
        res.send(JSON.stringify(payload, null, 2));
    } catch (e) {
        console.error('exportSnapshot', e);
        res.status(500).json({ error: 'Export failed' });
    }
}

export async function importSnapshot(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const allowExtended = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const result = await svc.importSnapshot(userId, allowExtended, req.body, {
            allowExtendedTypes: allowExtended,
            tenantId: tenantIdFromReq(req)
        });
        res.json(result);
    } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        console.error('importSnapshot', e);
        res.status(500).json({ error: e.message || 'Import failed' });
    }
}

export async function list(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const rows = await svc.listEntities(userId, canManageAll, tenantIdFromReq(req));
        res.json(rows);
    } catch (e) {
        console.error('list', e);
        res.status(500).json({ error: 'Failed to list counterparty entities' });
    }
}

export async function listForExpense(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const rows = await svc.listForExpense(userId, canManageAll, tenantIdFromReq(req));
        res.json(rows);
    } catch (e) {
        console.error('listForExpense', e);
        res.status(500).json({ error: 'Failed to list counterparty entities' });
    }
}

export async function getById(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const row = await svc.getEntityById(req.params.id, userId, canManageAll, tenantIdFromReq(req), { maskSensitive: false });
        if (!row) return res.status(404).json({ error: 'Not found' });
        res.json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        console.error('getById', e);
        res.status(500).json({ error: 'Failed to load entity' });
    }
}

export async function create(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const allowExtended = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const row = await svc.createEntity(req.body, userId, { allowExtendedTypes: allowExtended, tenantId: tenantIdFromReq(req) });
        res.status(201).json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 409) return res.status(409).json({ error: e.message });
        console.error('create', e);
        res.status(500).json({ error: e.message || 'Failed to create' });
    }
}

export async function update(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const row = await svc.updateEntity(req.params.id, req.body, userId, canManageAll, tenantIdFromReq(req));
        res.json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 409) return res.status(409).json({ error: e.message });
        console.error('update', e);
        res.status(500).json({ error: e.message || 'Failed to update' });
    }
}

export async function remove(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        await svc.deleteEntity(req.params.id, userId, canManageAll, tenantIdFromReq(req));
        res.status(204).send();
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        if (e.statusCode === 404) return res.status(404).json({ error: e.message });
        if (e.statusCode === 400) return res.status(400).json({ error: e.message });
        console.error('remove', e);
        res.status(500).json({ error: e.message || 'Failed to delete' });
    }
}

export async function listAccounts(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const rows = await svc.listAccountsForEntity(req.params.id, userId, canManageAll, tenantIdFromReq(req), { maskSensitive: false });
        res.json(rows);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('listAccounts', e);
        res.status(500).json({ error: 'Failed to list accounts' });
    }
}

export async function createAccount(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const row = await svc.createAccount(req.params.id, req.body, userId, canManageAll, tenantIdFromReq(req));
        res.status(201).json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('createAccount', e);
        res.status(500).json({ error: e.message || 'Failed to create account' });
    }
}

export async function updateAccount(req, res) {
    try {
        const userId = userIdFromReq(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const canManageAll = evaluateApiPermissionForRequest(req, 'COUNTERPARTY', 'EDIT');
        const row = await svc.updateAccount(req.params.accountId, req.body, userId, canManageAll, tenantIdFromReq(req));
        res.json(row);
    } catch (e) {
        if (e.statusCode === 403) return res.status(403).json({ error: e.message });
        console.error('updateAccount', e);
        res.status(500).json({ error: e.message || 'Failed to update account' });
    }
}
