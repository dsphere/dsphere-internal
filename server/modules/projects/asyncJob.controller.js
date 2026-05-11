import { getAsyncJob } from '../../utils/asyncJobStore.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getProjectAsyncJobStatus = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { jobId } = req.params;
        const job = getAsyncJob(jobId);
        if (!job) {
            return res.status(404).json({ error: 'Job not found' });
        }
        res.json(job);
    } catch (error) {
        console.error('Error fetching async job status:', error);
        res.status(500).json({ error: 'Failed to fetch async job status' });
    }
};
