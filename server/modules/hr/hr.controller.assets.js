import {
    createHrAssetCertificateRecord,
    createHrAssetHardwareRecord,
    createHrAssetPurchaseContractRecord,
    createHrAssetReportRecord,
    createHrAssetSoftwareRecord,
    editHrAssetCertificateRecord,
    editHrAssetHardwareRecord,
    editHrAssetPurchaseContractRecord,
    editHrAssetReportRecord,
    editHrAssetSoftwareRecord,
    getHrAssetCertificateList,
    getHrAssetHardwareList,
    getHrAssetPurchaseContractList,
    getHrAssetReportList,
    getHrAssetSoftwareList,
    parseHrCertificateFileByType
} from './hr.service.js';
import { withHrContext } from './hr.controller.shared.js';
import express from 'express';
const router = express.Router();

const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

export const listAssetHardware = withHrContext(
    async ({ ctx, req }) => getHrAssetHardwareList(ctx, req.query || {}),
    'Failed to fetch hardware assets'
);

export const createAssetHardware = withHrContext(
    async ({ ctx, req }) => createHrAssetHardwareRecord(ctx, req.body || {}),
    'Failed to create hardware asset'
);

export const updateAssetHardware = withHrContext(
    async ({ ctx, req }) => editHrAssetHardwareRecord(ctx, req.params.id, req.body || {}),
    'Failed to update hardware asset'
);

export const deleteAssetHardware = async (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete asset hardware' });
    }
};

export const listAssetSoftware = withHrContext(
    async ({ ctx, req }) => getHrAssetSoftwareList(ctx, req.query || {}),
    'Failed to fetch software assets'
);

export const createAssetSoftware = withHrContext(
    async ({ ctx, req }) => createHrAssetSoftwareRecord(ctx, req.body || {}),
    'Failed to create software asset'
);

export const updateAssetSoftware = withHrContext(
    async ({ ctx, req }) => editHrAssetSoftwareRecord(ctx, req.params.id, req.body || {}),
    'Failed to update software asset'
);

export const deleteAssetSoftware = async (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete asset software' });
    }
};

export const listAssetCertificate = withHrContext(
    async ({ ctx, req }) => getHrAssetCertificateList(ctx, req.query || {}),
    'Failed to fetch certificate assets'
);

export const createAssetCertificate = withHrContext(
    async ({ ctx, req }) => createHrAssetCertificateRecord(ctx, req.body || {}),
    'Failed to create certificate asset'
);

export const updateAssetCertificate = withHrContext(
    async ({ ctx, req }) => editHrAssetCertificateRecord(ctx, req.params.id, req.body || {}),
    'Failed to update certificate asset'
);

export const deleteAssetCertificate = async (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete asset certificate' });
    }
};

export const parseSoftwareCopyrightCertificate = withHrContext(
    async ({ ctx, req, res }) => {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }
        return parseHrCertificateFileByType(ctx, 'softwareCopyright', req.file.buffer);
    },
    'Failed to parse software copyright certificate'
);

export const listAssetPurchaseContract = withHrContext(
    async ({ ctx, req }) => getHrAssetPurchaseContractList(ctx, req.query || {}),
    'Failed to fetch purchase contracts'
);

export const createAssetPurchaseContract = withHrContext(
    async ({ ctx, req }) => createHrAssetPurchaseContractRecord(ctx, req.body || {}),
    'Failed to create purchase contract'
);

export const updateAssetPurchaseContract = withHrContext(
    async ({ ctx, req }) => editHrAssetPurchaseContractRecord(ctx, req.params.id, req.body || {}),
    'Failed to update purchase contract'
);

export const deleteAssetPurchaseContract = async (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete asset purchase contract' });
    }
};

export const listAssetReport = withHrContext(
    async ({ ctx, req }) => getHrAssetReportList(ctx, req.query || {}),
    'Failed to fetch asset reports'
);

export const createAssetReport = withHrContext(
    async ({ ctx, req }) => createHrAssetReportRecord(ctx, req.body || {}),
    'Failed to create asset report'
);

export const updateAssetReport = withHrContext(
    async ({ ctx, req }) => editHrAssetReportRecord(ctx, req.params.id, req.body || {}),
    'Failed to update asset report'
);

export const deleteAssetReport = async (req, res) => {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete asset report' });
    }
};

// --- Routes ---

router.get('/hr/assets/hardware', listAssetHardware);
router.post('/hr/assets/hardware', createAssetHardware);
router.put('/hr/assets/hardware/:id', updateAssetHardware);
router.delete('/hr/assets/hardware/:id', deleteAssetHardware);

router.get('/hr/assets/software', listAssetSoftware);
router.post('/hr/assets/software', createAssetSoftware);
router.put('/hr/assets/software/:id', updateAssetSoftware);
router.delete('/hr/assets/software/:id', deleteAssetSoftware);

router.get('/hr/assets/certificate', listAssetCertificate);
router.post('/hr/assets/certificate', createAssetCertificate);
router.put('/hr/assets/certificate/:id', updateAssetCertificate);
router.delete('/hr/assets/certificate/:id', deleteAssetCertificate);

router.get('/hr/assets/purchase-contract', listAssetPurchaseContract);
router.post('/hr/assets/purchase-contract', createAssetPurchaseContract);
router.put('/hr/assets/purchase-contract/:id', updateAssetPurchaseContract);
router.delete('/hr/assets/purchase-contract/:id', deleteAssetPurchaseContract);

router.get('/hr/assets/report', listAssetReport);
router.post('/hr/assets/report', createAssetReport);
router.put('/hr/assets/report/:id', updateAssetReport);
router.delete('/hr/assets/report/:id', deleteAssetReport);

export default router;
