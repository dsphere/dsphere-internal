import * as prdDocumentService from './prdDocument.service.js';

/**
 * PRD Document Controller
 * REST API routes:
 *   router.get('/', getAllPRDDocuments)  // req.auth, tenantId filter
 *   router.get('/:id', getPRDDocumentById)
 *   router.post('/', createPRDDocument)
 *   router.put('/:id', updatePRDDocument)
 *   router.delete('/:id', deletePRDDocument)
 *   router.post('/:id/evaluate', evaluatePRDRisk)
 *   router.post('/:id/evaluate-async', evaluatePRDRiskAsync)
 *   router.get('/jobs/:jobId', getAsyncJobStatus)
 *   router.post('/:id/evaluation-feedback', submitPRDEvaluationFeedback)
 */

const ALLOWED_PRD_PAGE_SIZES = [10, 20, 50, 100];
const MAX_PRD_PAGE = 10000;

/**
 * Strict validation for pagination params (anti-abuse).
 * Returns { page, limit } or null if invalid.
 */
function validatePrdPagination(query) {
    const pageRaw = query.page;
    const limitRaw = query.limit;
    if (pageRaw == null || limitRaw == null) return null;
    const pageNum = Number.parseInt(String(pageRaw), 10);
    const limitNum = Number.parseInt(String(limitRaw), 10);
    if (Number.isNaN(pageNum) || Number.isNaN(limitNum)) return null;
    if (pageNum < 1 || pageNum > MAX_PRD_PAGE) return null;
    if (!ALLOWED_PRD_PAGE_SIZES.includes(limitNum)) return null;
    return { page: pageNum, limit: limitNum };
}
const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * Get all PRD documents (or paginated when page/limit query params present)
 */
export async function getAllPRDDocuments(req, res) {
    try {
        const pagination = validatePrdPagination(req.query);
        const q = (req.query.q || '').trim();

        if (pagination) {
            const result = await prdDocumentService.getAllPRDDocumentsPaginated({
                page: pagination.page,
                limit: pagination.limit,
                q
            }, tenantIdFromReq(req));
            return res.json(result);
        }
        const documents = await prdDocumentService.getAllPRDDocuments(tenantIdFromReq(req));
        res.json(documents);
    } catch (error) {
        console.error('Error fetching PRD documents:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch PRD documents' });
    }
}

/**
 * Get PRD document by ID
 */
export async function getPRDDocumentById(req, res) {
    try {
        const { id } = req.params;
        const document = await prdDocumentService.getPRDDocumentById(id, tenantIdFromReq(req));
        res.json(document);
    } catch (error) {
        console.error('Error fetching PRD document:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'PRD document not found') {
            res.status(404).json({ error: 'PRD document not found' });
        } else {
            res.status(500).json({ error: 'Failed to fetch PRD document' });
        }
    }
}

/**
 * Create PRD document
 */
export async function createPRDDocument(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        const document = await prdDocumentService.createPRDDocument(req.body, userId, tenantIdFromReq(req));
        res.status(201).json(document);
    } catch (error) {
        console.error('Error creating PRD document:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error?.code === 'TENANT_FORBIDDEN') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create PRD document' });
    }
}

/**
 * Update PRD document
 */
export async function updatePRDDocument(req, res) {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        const document = await prdDocumentService.updatePRDDocument(id, req.body, userId, tenantIdFromReq(req));
        res.json(document);
    } catch (error) {
        console.error('Error updating PRD document:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error?.code === 'TENANT_FORBIDDEN') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'PRD document not found') {
            return res.status(404).json({ error: 'PRD document not found' });
        }
        res.status(500).json({ error: 'Failed to update PRD document' });
    }
}

/**
 * Delete PRD document
 */
export async function deletePRDDocument(req, res) {
    try {
        const { id } = req.params;
        await prdDocumentService.deletePRDDocument(id, tenantIdFromReq(req));
        res.json({ message: 'PRD document deleted successfully' });
    } catch (error) {
        console.error('Error deleting PRD document:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'PRD document not found') {
            return res.status(404).json({ error: 'PRD document not found' });
        }
        res.status(500).json({ error: 'Failed to delete PRD document' });
    }
}

/**
 * Trigger AI risk evaluation
 */
export async function evaluatePRDRisk(req, res) {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        const job = await prdDocumentService.startPRDEvaluationJob(id, userId, { requestId: req.requestId }, tenantIdFromReq(req));
        res.status(202).json(job);
    } catch (error) {
        console.error('Error evaluating PRD risk:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'PRD document not found') {
            return res.status(404).json({ error: 'PRD document not found' });
        }
        res.status(500).json({ error: 'Failed to start PRD risk evaluation job' });
    }
}

/**
 * Trigger AI risk evaluation asynchronously
 */
export async function evaluatePRDRiskAsync(req, res) {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        const job = await prdDocumentService.startPRDEvaluationJob(id, userId, { requestId: req.requestId }, tenantIdFromReq(req));
        res.status(202).json(job);
    } catch (error) {
        console.error('Error starting async PRD risk evaluation:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'PRD document not found') {
            return res.status(404).json({ error: 'PRD document not found' });
        }
        res.status(500).json({ error: 'Failed to start PRD risk evaluation job' });
    }
}

/**
 * Get async job status
 */
export async function getAsyncJobStatus(req, res) {
    try {
        const { jobId } = req.params;
        const job = await prdDocumentService.getAsyncJobStatus(jobId);
        if (!job) {
            return res.status(404).json({ error: 'Job not found' });
        }
        res.json(job);
    } catch (error) {
        console.error('Error fetching async job status:', error);
        res.status(500).json({ error: 'Failed to fetch job status' });
    }
}

export async function submitPRDEvaluationFeedback(req, res) {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] || 'System';
        const result = await prdDocumentService.submitPRDEvaluationFeedback(id, userId, {
            ...req.body,
            userName
        }, tenantIdFromReq(req));
        res.json(result);
    } catch (error) {
        console.error('Error submitting PRD evaluation feedback:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'PRD document not found') {
            return res.status(404).json({ error: 'PRD document not found' });
        }
        res.status(500).json({ error: 'Failed to submit PRD evaluation feedback' });
    }
}
