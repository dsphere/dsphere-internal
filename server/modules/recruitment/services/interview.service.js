import { Prisma } from '@prisma/client';
import prisma from '../../../utils/prisma.js';
import { logAction } from '../../../auditService.js';
import { requireTenantId, withTenantId } from '../../../utils/tenantScope.js';

const interviewWhere = (base = {}, tenantId) => ({
    ...base,
    tenant_id: requireTenantId(tenantId, 'recruitment.interviewWhere'),
});

// ==================== Interview Management ====================

export const getMyInterviews = async (userId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.getMyInterviews');
    const userIdInt = parseInt(userId);

    try {
        const tenantSql = Prisma.sql`AND i.tenant_id = ${tid}`;
        // Use raw query to check if user is in the interviewers JSON array or is the primary interviewer
        // Also join with interview_feedback to get rating and feedback
        const interviews = await prisma.$queryRaw`
            SELECT 
                i.*,
                c.name as candidate_name,
                u.name as interviewer_name,
                ifb.rating as feedback_rating,
                ifb.result as feedback_result,
                ifb.feedback as feedback_text
            FROM interviews i
            LEFT JOIN candidates c ON i.candidate_id = c.id
            LEFT JOIN users u ON i.interviewer_id = u.id
            LEFT JOIN interview_feedback ifb ON i.id = ifb.interview_id AND ifb.interviewer_id = ${userIdInt}
            WHERE (i.interviewer_id = ${userIdInt}
               OR (i.interviewers IS NOT NULL AND JSON_CONTAINS(i.interviewers, CAST(${userIdInt} AS JSON))))
            ${tenantSql}
            ORDER BY i.scheduled_at DESC
        `;

        return interviews.map(interview => {
            const scheduledDate = interview.scheduled_at ? new Date(interview.scheduled_at) : null;
            return {
                id: interview.id,
                candidateId: interview.candidate_id,
                candidateName: interview.candidate_name || '',
                interviewDate: scheduledDate ? scheduledDate.toISOString().split('T')[0] : '',
                interviewTime: scheduledDate ? scheduledDate.toTimeString().slice(0, 5) : '',
                type: interview.type,
                interviewer: interview.interviewer_name || '',
                interviewerId: interview.interviewer_id,
                status: interview.status,
                feedback: interview.feedback_text || interview.feedback,
                rating: interview.feedback_rating || interview.rating,
                result: interview.feedback_result,
                durationMinutes: interview.duration_minutes,
                comments: interview.comments
            };
        });
    } catch (error) {
        // Fallback if interviewers column doesn't exist yet
        console.warn('Error querying with interviewers column, falling back to interviewer_id only:', error.message);

        const interviews = await prisma.interviews.findMany({
            where: interviewWhere({ interviewer_id: userIdInt }, tid),
            include: {
                candidates: { select: { name: true } },
                users: { select: { name: true } }
            },
            orderBy: [{ scheduled_at: 'desc' }]
        });

        return interviews.map(interview => {
            const scheduledDate = interview.scheduled_at ? new Date(interview.scheduled_at) : null;
            return {
                id: interview.id,
                candidateId: interview.candidate_id,
                candidateName: interview.candidates?.name || '',
                interviewDate: scheduledDate ? scheduledDate.toISOString().split('T')[0] : '',
                interviewTime: scheduledDate ? scheduledDate.toTimeString().slice(0, 5) : '',
                type: interview.type,
                interviewer: interview.users?.name || '',
                interviewerId: interview.interviewer_id,
                status: interview.status,
                feedback: interview.feedback,
                rating: interview.rating,
                durationMinutes: interview.duration_minutes
            };
        });
    }
};

export const getCandidateInterviews = async (candidateId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.getCandidateInterviews');
    const interviews = await prisma.interviews.findMany({
        where: interviewWhere({ candidate_id: parseInt(candidateId) }, tid),
        include: {
            candidates: { select: { name: true } },
            users: { select: { name: true } }
        },
        orderBy: [{ scheduled_at: 'desc' }]
    });

    return interviews.map(interview => {
        const scheduledDate = interview.scheduled_at ? new Date(interview.scheduled_at) : null;
        return {
            id: interview.id,
            candidateId: interview.candidate_id,
            candidateName: interview.candidates?.name || '',
            interviewDate: scheduledDate ? scheduledDate.toISOString().split('T')[0] : '',
            interviewTime: scheduledDate ? scheduledDate.toTimeString().slice(0, 5) : '',
            type: interview.type,
            interviewer: interview.users?.name || '',
            interviewerId: interview.interviewer_id,
            status: interview.status,
            feedback: interview.feedback,
            rating: interview.rating,
            durationMinutes: interview.duration_minutes
        };
    });
};

// Helper function to map frontend type to database enum
const mapInterviewType = (type) => {
    if (type === 'On-site') return 'On_site';
    return type; // Phone, Video remain the same
};

export const createInterview = async (data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.createInterview');
    const {
        candidateId,
        candidateName,
        interviewDate,
        interviewTime,
        type,
        status,
        durationMinutes,
        interviewerIds,
        comments
    } = data;

    const scheduledAt = interviewDate && interviewTime
        ? new Date(`${interviewDate}T${interviewTime}:00`)
        : null;

    // Determine the primary interviewer_id (as integer)
    let primaryInterviewerId = null;
    if (user?.id) {
        primaryInterviewerId = parseInt(user.id);
    } else if (interviewerIds && interviewerIds.length > 0) {
        primaryInterviewerId = parseInt(interviewerIds[0]);
    }

    const result = await prisma.interviews.create({
        data: withTenantId({
            candidate_id: parseInt(candidateId),
            scheduled_at: scheduledAt,
            type: mapInterviewType(type) || 'Video',
            status: status || 'Scheduled',
            duration_minutes: durationMinutes || 30,
            interviewer_id: primaryInterviewerId,
            interviewers: interviewerIds && interviewerIds.length > 0 ? interviewerIds : null,
            comments: comments || null
        }, tid),
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Create',
        'Interview',
        String(result.id),
        `Scheduled ${type} interview`,
        user?.ip
    );

    // Send notifications to assigned interviewers
    if (interviewerIds && interviewerIds.length > 0) {
        try {
            const { notifyInterviewAssignment } = await import('../recruitment.notifications.js');

            const interviewData = {
                id: result.id,
                candidateId: parseInt(candidateId),
                candidateName: candidateName || 'Unknown Candidate',
                interviewDate: interviewDate,
                interviewTime: interviewTime,
                type: type || 'Video',
                status: status || 'Scheduled',
                durationMinutes: durationMinutes || 30,
                scheduledAt: scheduledAt
            };

            await notifyInterviewAssignment(interviewData, interviewerIds);
        } catch (error) {
            console.error('Error sending interview assignment notifications:', error);
            // Don't fail the interview creation if notifications fail
        }
    }

    return result;
};

export const updateInterview = async (id, data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.updateInterview');
    const scheduledAt = data.interviewDate && data.interviewTime
        ? new Date(`${data.interviewDate}T${data.interviewTime}:00`)
        : undefined;

    const updateData = {
        scheduled_at: scheduledAt,
        type: data.type ? mapInterviewType(data.type) : undefined,
        status: data.status,
        feedback: data.feedback,
        rating: data.rating ? parseInt(data.rating) : undefined,
        duration_minutes: data.durationMinutes ? parseInt(data.durationMinutes) : undefined
    };

    // Add interviewers if provided
    if (data.interviewerIds !== undefined) {
        updateData.interviewers = data.interviewerIds && data.interviewerIds.length > 0 ? data.interviewerIds : null;
        updateData.interviewer_id = data.interviewerIds && data.interviewerIds.length > 0 ? parseInt(data.interviewerIds[0]) : null;
    }

    // Add comments if provided
    if (data.comments !== undefined) {
        updateData.comments = data.comments || null;
    }

    const existing = await prisma.interviews.findFirst({
        where: interviewWhere({ id: parseInt(id) }, tid),
        select: { id: true },
    });
    if (!existing) {
        throw Object.assign(new Error('Interview not found'), { status: 404 });
    }
    const result = await prisma.interviews.update({
        where: { id: parseInt(id) },
        data: updateData
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Update',
        'Interview',
        String(id),
        `Updated interview`,
        user?.ip
    );

    return result;
};

export const deleteInterview = async (id, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.deleteInterview');
    const interview = await prisma.interviews.findFirst({
        where: interviewWhere({ id: parseInt(id) }, tid),
        include: {
            candidates: { select: { name: true } }
        }
    });
    if (!interview) {
        throw Object.assign(new Error('Interview not found'), { status: 404 });
    }

    await prisma.interviews.delete({
        where: { id: parseInt(id) }
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Delete',
        'Interview',
        String(id),
        `Deleted interview for ${interview?.candidates?.name || 'unknown'}`,
        user?.ip
    );

    return { success: true };
};
