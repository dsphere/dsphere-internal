import * as recruitmentService from './services/index.js';
import { parseResume as parseResumeService, evaluateCandidate as evaluateCandidateService } from './recruitment.service.js';
import * as recruitmentSettings from './recruitment.settings.js';
import { getOSSClientForTenant } from '../../utils/ossClient.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';

const resolveTenantId = (req) =>
    req.auth?.tenantId || req.resolvedTenant?.id || null;

// --- JOBS ---

export const getJobs = async (req, res) => {
    try {
        const jobs = await recruitmentService.getJobs(resolveTenantId(req));
        res.json(jobs);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch jobs' });
    }
};

export const createJob = async (req, res) => {
    try {
        const job = await recruitmentService.createJob(req.body, req.user, resolveTenantId(req));
        res.json(job);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to create job' });
    }
};

export const updateJob = async (req, res) => {
    try {
        const job = await recruitmentService.updateJob(req.params.id, req.body, req.user, resolveTenantId(req));
        res.json(job);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update job' });
    }
};

export const deleteJob = async (req, res) => {
    try {
        await recruitmentService.deleteJob(req.params.id, req.user, resolveTenantId(req));
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to delete job' });
    }
};

// --- CANDIDATES ---

export const getCandidates = async (req, res) => {
    try {
        console.log('GET /candidates query:', req.query);
        const filters = {
            jobId: req.query.job_id,
            status: req.query.status,
            hasPhone: req.query.has_phone,
            search: req.query.search,
            gender: req.query.gender,
            jobChangeFrequency: req.query.job_change_frequency,
            salaryLevel: req.query.salary_level,
            educationMajor: req.query.education_major,
            offerStatus: req.query.offer_status,
            overdueFollowup: req.query.overdue_followup,
            ownerId: req.query.owner_id,
            staleStageDays: req.query.stale_stage_days
        };
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;

        const userId = req.headers['x-user-id'];
        const result = await recruitmentService.getCandidates(filters, page, limit, userId, resolveTenantId(req));
        res.json(result);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch candidates' });
    }
};

export const previewResume = async (req, res) => {
    try {
        let userId = parseInt(req.headers['x-user-id']);
        // Fallback for direct browser access
        if (!userId && req.query.auth_user_id) {
            userId = parseInt(req.query.auth_user_id);
        }

        if (!userId) return res.status(401).send('Unauthorized');

        // We can fetch the candidate to get the URL, OR we can trust the ID validation + URL retrieval.
        // But to get the KEY, we need the stored URL.
        // We'll trust access to the candidate if the user is logged in (Role checks apply elsewhere usually, but here we check login).

        // Since getCandidates logic creates the link, we know the ID.
        // We need to fetch the candidate to get the REAL resume_url (which contains the OSS Key).
        // NOTE: We cannot simply assume a path format because legacy data might vary.

        // We need `recruitmentService.getCandidateById`? 
        // Typically controllers don't have direct DB access. 
        // We can use `prisma` imported? No, controller shouldn't import prisma.
        // We should use a service method `getCandidateRaw` or similar.
        // But `getCandidates` returns mapped data. 

        // Let's rely on `recruitmentService.getCandidates` filtering by ID if possible?
        // Or adding a `getCandidateById` to the service.
        /* 
           The service file `server/modules/recruitment/recruitment.service.js` (monolithic) and `services/candidate.service.js` 
           do NOT export `getCandidateById`. `getCandidates` filters.
           Wait, `updateCandidate` uses `prisma.candidates.update({ where: { id } })`.
           I should check if I can just use `prisma` here or add a lightweight helper. 
           But clean architecture suggests adding `getCandidateById` to service.
        */

        // I'll call `getCandidates` with an ID filter? But `getCandidates` service only filters by name/job/status.
        // I should add `getCandidateById` to `candidate.service.js` first.
        // But wait, I'm editing controller first.

        // I'll assume `recruitmentService.getCandidateInternal` exists or I'll add `getCandidateById` to service.
        // Let's modify the service FIRST then.

        // Wait, I am already in the middle of editing the controller in this thought process.
        // I'll pause controller edit and edit service first? 
        // No, I can replace `req.params.id` usage with a service call that I WILL implement.

        const candidate = await recruitmentService.getCandidateById(req.params.id, resolveTenantId(req));

        if (!candidate || !candidate.resume_url) {
            return res.status(404).send('Resume not found');
        }

        const client = await getOSSClientForTenant(resolveTenantId(req));
        if (!client) return res.status(500).send('Storage configuration error');

        // Extract OSS Key from URL
        // Format: https://bucket.endpoint/key
        // OR: http://bucket.endpoint/key
        // We need to strip the domain.

        let ossPath = null;
        try {
            const urlObj = new URL(candidate.resume_url);
            ossPath = urlObj.pathname.substring(1); // remove leading /
            // Decode URI component in case it's encoded
            ossPath = decodeURIComponent(ossPath);
        } catch {
            console.error('Failed to parse resume URL:', candidate.resume_url);
            return res.status(400).send('Invalid resume URL');
        }

        console.log(`[ResumePreview] Fetching from OSS: ${ossPath}`);
        const result = await client.get(ossPath);

        const ext = ossPath.split('.').pop().toLowerCase();
        let mimeType = 'application/octet-stream';
        if (ext === 'pdf') mimeType = 'application/pdf';
        // ... other types ...

        res.set('Content-Type', mimeType);
        res.set('Content-Disposition', `inline; filename="resume.${ext}"`);
        res.send(result.content);

    } catch (err) {
        console.error('Resume preview error:', err);
        res.status(500).send('Failed to preview resume');
    }
};

export const createCandidate = async (req, res) => {
    try {
        const candidate = await recruitmentService.createCandidate(req.body, req.user, resolveTenantId(req));
        res.json(candidate);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to create candidate' });
    }
};

export const updateCandidate = async (req, res) => {
    try {
        const candidate = await recruitmentService.updateCandidate(req.params.id, req.body, req.user, resolveTenantId(req));
        res.json(candidate);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update candidate' });
    }
};

export const deleteCandidate = async (req, res) => {
    try {
        await recruitmentService.deleteCandidate(req.params.id, req.user, resolveTenantId(req));
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to delete candidate' });
    }
};

// --- RESUME PARSING ---

export const parseResume = async (req, res) => {
    try {
        const result = await parseResumeService(req.file, resolveTenantId(req));
        res.json(result);
    } catch (err) {
        console.error("Resume Parsing Error:", err);
        if (err?.code === 'STORAGE_QUOTA_EXCEEDED') {
            return res.status(403).json({ error: err.message || 'Storage quota exceeded', code: 'STORAGE_QUOTA_EXCEEDED' });
        }
        res.status(err.message === 'No file uploaded' || err.message === 'Only PDF parsing is currently supported' ? 400 : 500)
            .json({ error: 'Failed to parse resume', details: err.message });
    }
};

// --- CANDIDATE EVALUATION ---

export const evaluateCandidate = async (req, res) => {
    try {
        const evaluation = await evaluateCandidateService(req.params.id, resolveTenantId(req));
        res.json(evaluation);
    } catch (err) {
        console.error("Candidate Evaluation Error:", err);
        res.status(err.message.includes('not found') ? 404 : 500)
            .json({ error: 'Failed to evaluate candidate', details: err.message });
    }
};

// --- SETTINGS ---

export const getSettings = async (req, res) => {
    try {
        const settings = await recruitmentSettings.getSettings(resolveTenantId(req));
        res.json(settings);
    } catch (err) {
        console.error(err);
        if (err?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: err.message });
        }
        res.status(500).json({ error: 'Failed to fetch settings' });
    }
};

export const updateSettings = async (req, res) => {
    try {
        const settings = await recruitmentSettings.updateSettings(req.body, resolveTenantId(req));
        res.json(settings);
    } catch (err) {
        console.error(err);
        if (err?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: err.message });
        }
        if (err?.code === 'TENANT_SCHEMA_REQUIRED') {
            return res.status(409).json({ error: err.message });
        }
        res.status(500).json({ error: 'Failed to update settings' });
    }
};

export const testConnection = async (req, res) => {
    try {
        const result = await recruitmentSettings.testConnection(req.body);
        res.json(result);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Connection test failed', details: err.message });
    }
};

// --- INTERVIEWS ---

export const getMyInterviews = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) {
            return res.status(401).json({ error: 'User not authenticated' });
        }

        const interviews = await recruitmentService.getMyInterviews(userId, resolveTenantId(req));
        res.json(interviews);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch my interviews' });
    }
};

export const getCandidateInterviews = async (req, res) => {
    try {
        const interviews = await recruitmentService.getCandidateInterviews(req.params.candidateId, resolveTenantId(req));
        res.json(interviews);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch interviews' });
    }
};

export const createInterview = async (req, res) => {
    try {
        const interview = await recruitmentService.createInterview(req.body, req.user, resolveTenantId(req));
        res.json(interview);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to create interview' });
    }
};

export const updateInterview = async (req, res) => {
    try {
        const interview = await recruitmentService.updateInterview(req.params.id, req.body, req.user, resolveTenantId(req));
        res.json(interview);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update interview' });
    }
};

export const deleteInterview = async (req, res) => {
    try {
        await recruitmentService.deleteInterview(req.params.id, req.user, resolveTenantId(req));
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to delete interview' });
    }
};

// --- INTERVIEW FEEDBACK ---

export const createInterviewFeedback = async (req, res) => {
    try {
        // Extract user info from headers
        const user = {
            id: req.headers['x-user-id'],
            name: req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown',
            ip: req.ip || req.connection?.remoteAddress
        };

        const feedback = await recruitmentService.createInterviewFeedback(req.body, user, resolveTenantId(req));
        res.json(feedback);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to create interview feedback', details: err.message });
    }
};

export const getInterviewFeedback = async (req, res) => {
    try {
        const feedback = await recruitmentService.getInterviewFeedback(req.params.interviewId, resolveTenantId(req));
        res.json(feedback);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch interview feedback' });
    }
};

export const getCandidateFeedback = async (req, res) => {
    try {
        const feedback = await recruitmentService.getCandidateFeedback(req.params.candidateId, resolveTenantId(req));
        res.json(feedback);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch candidate feedback' });
    }
};
