
import * as recruitmentService from './recruitment.service.js';
import prisma from '../../utils/prisma.js';

export const tools = [
    {
        type: "function",
        function: {
            name: "list_jobs",
            description: "List all job postings. Use this to find available job positions and their IDs.",
            parameters: {
                type: "object",
                properties: {}
            }
        }
    },
    {
        type: "function",
        function: {
            name: "search_candidates",
            description: "Search for candidates using various filters including name, skills, college, and evaluation score.",
            parameters: {
                type: "object",
                properties: {
                    job_id: {
                        type: "integer",
                        description: "Filter by job posting ID."
                    },
                    status: {
                        type: "string",
                        description: "Filter by candidate status (e.g., 'New', 'Screening', 'Interview')."
                    },
                    name: {
                        type: "string",
                        description: "Filter by candidate name."
                    },
                    college: {
                        type: "string",
                        description: "Filter by college or university name in education history."
                    },
                    min_score: {
                        type: "integer",
                        description: "Filter by minimum AI evaluation overall score (0-100)."
                    },
                    skills: {
                        type: "string",
                        description: "Filter by skills (text match)."
                    }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "get_candidate_details",
            description: "Get comprehensive details about a specific candidate, including resume data, education, experience, and AI evaluations.",
            parameters: {
                type: "object",
                properties: {
                    candidate_id: {
                        type: "integer",
                        description: "The ID of the candidate."
                    }
                },
                required: ["candidate_id"]
            }
        }
    }
];

export const handlers = {
    list_jobs: async () => {
        try {
            const jobs = await recruitmentService.getJobs();
            return { success: true, jobs };
        } catch (error) {
            console.error('Tool Execution Error (list_jobs):', error);
            return { success: false, error: error.message };
        }
    },

    search_candidates: async (args) => {
        try {
            const { job_id, status, name, college, min_score, skills } = args;
            // recruitmentService.getCandidates accepts { jobId, status, name, college, minScore, skills }
            const filters = { jobId: job_id, status, name, college, minScore: min_score, skills };
            const candidates = await recruitmentService.getCandidates(filters);
            return { success: true, candidates };
        } catch (error) {
            console.error('Tool Execution Error (search_candidates):', error);
            return { success: false, error: error.message };
        }
    },

    get_candidate_details: async (args) => {
        try {
            const { candidate_id } = args;
            const candidate = await prisma.candidates.findUnique({
                where: { id: parseInt(candidate_id) },
                include: {
                    job_postings: true,
                    candidate_evaluations: {
                        orderBy: { created_at: 'desc' }
                    }
                }
            });

            if (!candidate) {
                return { success: false, error: 'Candidate not found' };
            }

            return { success: true, candidate };
        } catch (error) {
            console.error('Tool Execution Error (get_candidate_details):', error);
            return { success: false, error: error.message };
        }
    }
};
