import prisma from '../../../utils/prisma.js';
import { logAction } from '../../../auditService.js';
import { requireTenantId } from '../../../utils/tenantScope.js';

const interviewWhere = (base = {}, tenantId) => ({
    ...base,
    tenant_id: requireTenantId(tenantId, 'recruitment.feedback.interviewWhere'),
});

const candidateWhere = (base = {}, tenantId) => ({
    ...base,
    tenant_id: requireTenantId(tenantId, 'recruitment.feedback.candidateWhere'),
});

// ==================== Interview Feedback Management ====================

export const createInterviewFeedback = async (data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.createInterviewFeedback');
    const {
        interviewId,
        candidateId,
        result,
        rating,
        feedback,
        strengths,
        weaknesses
    } = data;

    console.log('[createInterviewFeedback] User object:', user);
    console.log('[createInterviewFeedback] User ID:', user?.id);

    const interviewerIdInt = parseInt(user?.id);

    if (!interviewerIdInt || isNaN(interviewerIdInt)) {
        throw new Error('Interviewer ID is required and must be a valid number');
    }

    console.log('[createInterviewFeedback] Parsed interviewer ID:', interviewerIdInt);

    const interviewRow = await prisma.interviews.findFirst({
        where: interviewWhere({ id: parseInt(interviewId) }, tid),
        select: { id: true },
    });
    if (!interviewRow) {
        throw new Error('Interview not found');
    }

    // Use raw query to avoid Prisma relation issues
    await prisma.$queryRaw`
        INSERT INTO interview_feedback 
        (interview_id, interviewer_id, candidate_id, result, rating, feedback, strengths, weaknesses, tenant_id)
        VALUES (
            ${parseInt(interviewId)},
            ${interviewerIdInt},
            ${parseInt(candidateId)},
            ${result},
            ${rating ? parseInt(rating) : null},
            ${feedback || null},
            ${strengths || null},
            ${weaknesses || null},
            ${tid}
        )
    `;

    // Get the created record
    const created = await prisma.$queryRaw`
        SELECT * FROM interview_feedback 
        WHERE id = LAST_INSERT_ID() AND tenant_id = ${tid}
    `;

    // Also update the interview status to Completed
    await prisma.interviews.updateMany({
        where: interviewWhere({ id: parseInt(interviewId) }, tid),
        data: { status: 'Completed' },
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Create',
        'InterviewFeedback',
        String(created[0]?.id || 'unknown'),
        `Submitted feedback for interview #${interviewId}: ${result}`,
        user?.ip
    );

    return created[0];
};

export const getInterviewFeedback = async (interviewId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.getInterviewFeedback');
    const interviewRow = await prisma.interviews.findFirst({
        where: interviewWhere({ id: parseInt(interviewId) }, tid),
        select: { id: true },
    });
    if (!interviewRow) {
        return [];
    }
    const feedback = await prisma.interview_feedback.findMany({
        where: { interview_id: parseInt(interviewId), tenant_id: tid },
        include: {
            interviewers: {
                select: {
                    id: true,
                    name: true,
                    avatar_url: true
                }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    return feedback;
};

export const getCandidateFeedback = async (candidateId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.getCandidateFeedback');
    const candidateRow = await prisma.candidates.findFirst({
        where: candidateWhere({ id: parseInt(candidateId) }, tid),
        select: { id: true },
    });
    if (!candidateRow) {
        return [];
    }
    const feedback = await prisma.interview_feedback.findMany({
        where: { candidate_id: parseInt(candidateId), tenant_id: tid },
        include: {
            interviewers: {
                select: {
                    id: true,
                    name: true
                }
            },
            interviews: {
                select: {
                    id: true,
                    scheduled_at: true,
                    type: true
                }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    return feedback;
};

export const updateInterviewFeedback = async (id, data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.updateInterviewFeedback');
    const updateData = {
        result: data.result,
        rating: data.rating ? parseInt(data.rating) : null,
        feedback: data.feedback || null,
        strengths: data.strengths || null,
        weaknesses: data.weaknesses || null
    };

    const existing = await prisma.interview_feedback.findFirst({
        where: { id: parseInt(id), tenant_id: tid },
        select: { id: true }
    });
    if (!existing) {
        throw new Error('Interview feedback not found');
    }
    const feedbackRecord = await prisma.interview_feedback.update({
        where: { id: parseInt(id) },
        data: updateData
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Update',
        'InterviewFeedback',
        String(id),
        `Updated interview feedback: ${data.result}`,
        user?.ip
    );

    return feedbackRecord;
};

export const deleteInterviewFeedback = async (id, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.deleteInterviewFeedback');
    const existing = await prisma.interview_feedback.findFirst({
        where: { id: parseInt(id), tenant_id: tid },
        select: { id: true }
    });
    if (!existing) {
        throw new Error('Interview feedback not found');
    }
    await prisma.interview_feedback.delete({
        where: { id: parseInt(id) }
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Delete',
        'InterviewFeedback',
        String(id),
        'Deleted interview feedback',
        user?.ip
    );

    return { success: true };
};
