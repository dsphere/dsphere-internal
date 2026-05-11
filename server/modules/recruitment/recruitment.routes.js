import express from 'express';
import multer from 'multer';
import * as recruitmentController from './recruitment.controller.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// --- JOBS (Job Postings) ---
router.get('/jobs', recruitmentController.getJobs);
router.post('/jobs', recruitmentController.createJob);
router.put('/jobs/:id', recruitmentController.updateJob);
router.delete('/jobs/:id', recruitmentController.deleteJob);

// --- CANDIDATES ---
router.get('/candidates/:id/resume', recruitmentController.previewResume);
router.get('/candidates', recruitmentController.getCandidates);
router.post('/candidates', recruitmentController.createCandidate);
router.put('/candidates/:id', recruitmentController.updateCandidate);
router.delete('/candidates/:id', recruitmentController.deleteCandidate);

// --- RESUME PARSING ---
router.post('/parse-resume', upload.single('file'), recruitmentController.parseResume);

// --- CANDIDATE EVALUATION ---
router.post('/candidates/:id/evaluate', recruitmentController.evaluateCandidate);

// --- SETTINGS ---
router.get('/settings', recruitmentController.getSettings);
router.put('/settings', recruitmentController.updateSettings);
router.post('/settings/test-connection', recruitmentController.testConnection);

// --- INTERVIEWS ---
router.get('/my-interviews', recruitmentController.getMyInterviews);
router.get('/candidates/:candidateId/interviews', recruitmentController.getCandidateInterviews);
router.post('/candidates/:candidateId/interviews', recruitmentController.createInterview);
router.put('/interviews/:id', recruitmentController.updateInterview);
router.delete('/interviews/:id', recruitmentController.deleteInterview);

// --- INTERVIEW FEEDBACK ---
router.post('/interview-feedback', recruitmentController.createInterviewFeedback);
router.get('/interviews/:interviewId/feedback', recruitmentController.getInterviewFeedback);
router.get('/candidates/:candidateId/feedback', recruitmentController.getCandidateFeedback);

export default router;
