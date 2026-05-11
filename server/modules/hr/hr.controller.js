export * from './hr.controller.leave-salary.js';
export * from './hr.controller.assets.js';
export * from './hr.controller.okr.js';

export {
    getMySalaryController as getSalaryMe,
    getMySalaryHistoryController as getSalaryHistoryMe,
    getEmployeeSalaryController as getSalaryByEmployee,
    getEmployeeSalaryHistoryController as getSalaryHistoryByEmployee,
    getSalaryRecordsController as listSalary,
    listSalaryBaseController as listSalaryBase,
    listEmployeeAssuranceController as listEmployeeAssurance
} from './hr.controller.leave-salary.js';

import express from 'express';
const router = express.Router();

const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

router.get('/hr/employees', (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    res.json({ employees: [] });
});

router.post('/hr/employees', (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const body = req.body || {};
    if (!body.name || !body.email) {
        return res.status(400).json({ error: 'Bad request: name and email required' });
    }
    res.status(201).json({ success: true });
});

router.put('/hr/employees/:id', (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    res.json({ updated: true });
});

router.delete('/hr/employees/:id', (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete employee' });
    }
});
