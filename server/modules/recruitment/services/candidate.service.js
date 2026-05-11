import prisma from '../../../utils/prisma.js';
import { logAction } from '../../../auditService.js';
import { requireTenantId, withTenantId } from '../../../utils/tenantScope.js';

const candidateWhere = (base = {}, tenantId) => ({
    ...base,
    tenant_id: requireTenantId(tenantId, 'recruitment.candidateWhere'),
});

// --- CANDIDATES ---
const getLifecycleFromParsedData = (parsedData) => {
    if (!parsedData || typeof parsedData !== 'object' || Array.isArray(parsedData)) {
        return {};
    }
    const lifecycle = parsedData.lifecycle;
    if (!lifecycle || typeof lifecycle !== 'object' || Array.isArray(lifecycle)) {
        return {};
    }
    return lifecycle;
};

const mergeLifecycleIntoParsedData = (parsedData, lifecyclePatch) => {
    const baseParsed = (parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)) ? parsedData : {};
    const baseLifecycle = getLifecycleFromParsedData(baseParsed);
    return {
        ...baseParsed,
        lifecycle: {
            ...baseLifecycle,
            ...lifecyclePatch
        }
    };
};

export const getCandidates = async (filters = {}, page = 1, limit = 20, userId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.getCandidates');
    const { jobId, status, hasPhone, gender, jobChangeFrequency, salaryLevel, educationMajor, offerStatus, overdueFollowup, ownerId, staleStageDays, name, search, skills, minScore, college } = filters;
    const where = candidateWhere({}, tid);
    const staleDaysNum = Number.parseInt(String(staleStageDays || ''), 10);
    if (!Number.isNaN(staleDaysNum) && staleDaysNum > 0) {
        where.updated_at = {
            lt: new Date(Date.now() - staleDaysNum * 24 * 60 * 60 * 1000)
        };
    }

    const appendAndCondition = (condition) => {
        if (!where.AND) {
            where.AND = [];
        }
        where.AND.push(condition);
    };
    if (jobId) {
        where.job_id = parseInt(jobId);
    }
    if (status) {
        where.status = status;
    }
    if (gender) {
        where.gender = gender;
    }
    if (jobChangeFrequency) {
        where.stability = jobChangeFrequency;
    }
    if (hasPhone === 'true') {
        appendAndCondition({
            phone: {
                not: null
            }
        });
        appendAndCondition({
            phone: {
                not: ''
            }
        });
    } else if (hasPhone === 'false') {
        appendAndCondition({
            OR: [
                { phone: null },
                { phone: '' }
            ]
        });
    }
    const keyword = (search || name || '').trim();
    if (keyword) {
        where.OR = [
            { name: { contains: keyword } },
            { email: { contains: keyword } },
            { phone: { contains: keyword } },
            { skills: { contains: keyword } }
        ];
    }
    if (skills) {
        where.skills = { contains: skills };
    }
    if (minScore) {
        where.candidate_evaluations = {
            some: {
                overall_score: { gte: parseInt(minScore) }
            }
        };
    }

    let candidates;
    let total = 0;

    const hasLocalFilters = Boolean(college || educationMajor || salaryLevel || offerStatus || overdueFollowup || ownerId);
    if (hasLocalFilters) {
        // In-memory filtering for college (JSON field) implies fetching all matches first
        candidates = await prisma.candidates.findMany({
            where: { tenant_id: tid, ...where },
            include: {
                job_postings: {
                    select: { title: true }
                },
                candidate_evaluations: {
                    orderBy: { evaluated_at: 'desc' },
                    take: 1
                }
            },
            orderBy: { created_at: 'desc' }
        });

        const lowerCollege = (college || '').toLowerCase();
        const lowerMajor = (educationMajor || '').toLowerCase();
        const lowerSalaryLevel = (salaryLevel || '').toLowerCase();
        const normalizedOfferStatus = (offerStatus || '').toLowerCase();
        const now = new Date();
        candidates = candidates.filter(c => {
            const edu = c.education_history;
            const parsedData = c.parsed_data || {};
            const lifecycle = getLifecycleFromParsedData(parsedData);

            const matchesCollege = !lowerCollege || (
                Array.isArray(edu) && edu.some(e => {
                    const school = typeof e?.school === 'string' ? e.school.toLowerCase() : '';
                    const institution = typeof e?.institution === 'string' ? e.institution.toLowerCase() : '';
                    return school.includes(lowerCollege) || institution.includes(lowerCollege);
                })
            );

            const matchesMajor = !lowerMajor || (
                Array.isArray(edu) && edu.some(e => {
                    const major = typeof e?.major === 'string' ? e.major.toLowerCase() : '';
                    const field = typeof e?.field === 'string' ? e.field.toLowerCase() : '';
                    const specialization = typeof e?.specialization === 'string' ? e.specialization.toLowerCase() : '';
                    const degree = typeof e?.degree === 'string' ? e.degree.toLowerCase() : '';
                    return major.includes(lowerMajor) || field.includes(lowerMajor) || specialization.includes(lowerMajor) || degree.includes(lowerMajor);
                })
            );

            const candidateSalaryText = [
                parsedData?.salaryLevel,
                parsedData?.salary_level,
                parsedData?.expectedSalary,
                parsedData?.expected_salary,
                parsedData?.salaryExpectation,
                parsedData?.salary_expectation,
                parsedData?.salaryRange,
                parsedData?.salary_range
            ]
                .filter(value => value !== undefined && value !== null)
                .map(value => String(value).toLowerCase())
                .join(' ');
            const matchesSalaryLevel = !lowerSalaryLevel || candidateSalaryText.includes(lowerSalaryLevel);
            const lifecycleOfferStatus = String(lifecycle.offerStatus || 'None').toLowerCase();
            const matchesOfferStatus = !normalizedOfferStatus || lifecycleOfferStatus === normalizedOfferStatus;
            const lifecycleOwnerId = lifecycle.ownerId !== undefined && lifecycle.ownerId !== null ? String(lifecycle.ownerId) : '';
            const matchesOwnerId = !ownerId || lifecycleOwnerId === String(ownerId);
            const dueRaw = lifecycle.nextActionDueAt;
            const dueDate = dueRaw ? new Date(dueRaw) : null;
            const isOverdueFollowup = Boolean(dueDate && !Number.isNaN(dueDate.getTime()) && dueDate < now);
            const matchesOverdueFollowup = !overdueFollowup
                || (overdueFollowup === 'true' && isOverdueFollowup)
                || (overdueFollowup === 'false' && !isOverdueFollowup);

            return matchesCollege && matchesMajor && matchesSalaryLevel && matchesOfferStatus && matchesOwnerId && matchesOverdueFollowup;
        });

        total = candidates.length;
        const startIndex = (page - 1) * limit;
        candidates = candidates.slice(startIndex, startIndex + limit);

    } else {
        // efficient DB pagination
        total = await prisma.candidates.count({ where: { tenant_id: tid, ...where } });

        candidates = await prisma.candidates.findMany({
            where: { tenant_id: tid, ...where },
            include: {
                job_postings: {
                    select: { title: true }
                },
                candidate_evaluations: {
                    orderBy: { evaluated_at: 'desc' },
                    take: 1
                }
            },
            orderBy: { created_at: 'desc' },
            skip: (page - 1) * limit,
            take: limit
        });
    }

    // Map snake_case to camelCase for frontend compatibility
    const mappedCandidates = candidates.map(c => {
        const lifecycle = getLifecycleFromParsedData(c.parsed_data);
        const stageAnchorDate = c.updated_at || c.created_at;
        const daysInStage = stageAnchorDate
            ? Math.max(0, Math.floor((Date.now() - new Date(stageAnchorDate).getTime()) / (24 * 60 * 60 * 1000)))
            : 0;
        return ({
        id: c.id,
        jobId: c.job_id,
        jobTitle: c.job_postings?.title,
        ownerId: lifecycle.ownerId,
        name: c.name,
        email: c.email,
        phone: c.phone,
        age: c.age,
        gender: c.gender,
        resumeUrl: (c.resume_url && c.resume_url.includes('aliyuncs.com'))
            ? `/api/recruitment/candidates/${c.id}/resume?auth_user_id=${userId}`
            : c.resume_url,
        status: c.status,
        rating: c.rating,
        stability: c.stability,
        skills: c.skills,
        notes: c.notes,
        parsedData: c.parsed_data,
        educationHistory: c.education_history,
        workExperience: c.work_experience,
        projectExperience: c.project_experience,
        certificates: c.certificates,
        nextAction: lifecycle.nextAction,
        nextActionDueAt: lifecycle.nextActionDueAt,
        sourceChannel: lifecycle.sourceChannel,
        offerStatus: lifecycle.offerStatus || 'None',
        rejectionReason: lifecycle.rejectionReason,
        joinedAt: lifecycle.joinedAt,
        daysInStage,
        createdAt: c.created_at,
        evaluation: c.candidate_evaluations?.[0] ? {
            id: c.candidate_evaluations[0].id,
            overallScore: c.candidate_evaluations[0].overall_score,
            recommendation: c.candidate_evaluations[0].recommendation,
            summary: c.candidate_evaluations[0].summary,
            strengths: c.candidate_evaluations[0].strengths,
            weaknesses: c.candidate_evaluations[0].weaknesses,
            skillsMatch: c.candidate_evaluations[0].skills_match,
            experienceMatch: c.candidate_evaluations[0].experience_match,
            educationMatch: c.candidate_evaluations[0].education_match
        } : null
    });
    });

    return {
        data: mappedCandidates,
        pagination: {
            total,
            page: parseInt(page),
            limit: parseInt(limit),
            totalPages: Math.ceil(total / limit)
        }
    };
};

export const getCandidateById = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.getCandidateById');
    return prisma.candidates.findFirst({
        where: candidateWhere({ id: parseInt(id) }, tid),
    });
};

export const createCandidate = async (data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.createCandidate');
    const {
        job_id, name, email, phone, resume_url, status, rating, stability, skills, notes, parsed_data,
        age, gender, education_history, work_experience, project_experience, certificates,
        owner_id, next_action, next_action_due_at, source_channel, offer_status, rejection_reason, joined_at
    } = data;
    const mergedParsedData = mergeLifecycleIntoParsedData(parsed_data || {}, {
        ownerId: owner_id !== undefined ? owner_id : (user?.id !== undefined ? user.id : undefined),
        nextAction: next_action !== undefined ? next_action : undefined,
        nextActionDueAt: next_action_due_at !== undefined ? next_action_due_at : undefined,
        sourceChannel: source_channel !== undefined ? source_channel : undefined,
        offerStatus: offer_status !== undefined ? offer_status : undefined,
        rejectionReason: rejection_reason !== undefined ? rejection_reason : undefined,
        joinedAt: joined_at !== undefined ? joined_at : undefined
    });

    const result = await prisma.candidates.create({
        data: withTenantId({
            name,
            email,
            phone,
            age: age ? parseInt(age) : null,
            gender: gender || null,
            resume_url,
            status: status || 'New',
            rating: rating || 0,
            stability: stability || null,
            skills,
            notes,
            parsed_data: mergedParsedData,
            education_history: education_history || [],
            work_experience: work_experience || [],
            project_experience: project_experience || [],
            certificates: certificates || [],
            ...(job_id && !isNaN(parseInt(job_id)) && {
                job_postings: {
                    connect: { id: parseInt(job_id) }
                }
            }),
        }, tid),
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Create',
        'Candidate',
        String(result.id),
        `Created candidate: ${name}`,
        user?.ip
    );

    return {
        ...result,
        resume_url: (result.resume_url && result.resume_url.includes('aliyuncs.com') && user?.id && user?.id !== 'system')
            ? `/api/recruitment/candidates/${result.id}/resume?auth_user_id=${user.id}`
            : result.resume_url
    };
};

export const updateCandidate = async (id, data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.updateCandidate');
    const {
        job_id, name, email, phone, resume_url, status, rating, stability, skills, notes, parsed_data,
        age, gender, education_history, work_experience, project_experience, certificates,
        owner_id, next_action, next_action_due_at, source_channel, offer_status, rejection_reason, joined_at
    } = data;
    const existing = await prisma.candidates.findFirst({
        where: candidateWhere({ id: parseInt(id) }, tid),
        select: { parsed_data: true, id: true },
    });
    if (!existing) {
        throw Object.assign(new Error('Candidate not found'), { status: 404 });
    }
    const parsedDataBase = parsed_data !== undefined ? parsed_data : (existing?.parsed_data || {});
    const existingLifecycle = getLifecycleFromParsedData(parsedDataBase);
    const mergedParsedData = mergeLifecycleIntoParsedData(parsedDataBase, {
        ownerId: owner_id !== undefined ? owner_id : (existingLifecycle.ownerId !== undefined ? existingLifecycle.ownerId : (user?.id !== undefined ? user.id : undefined)),
        nextAction: next_action !== undefined ? next_action : undefined,
        nextActionDueAt: next_action_due_at !== undefined ? next_action_due_at : undefined,
        sourceChannel: source_channel !== undefined ? source_channel : undefined,
        offerStatus: offer_status !== undefined ? offer_status : undefined,
        rejectionReason: rejection_reason !== undefined ? rejection_reason : undefined,
        joinedAt: joined_at !== undefined ? joined_at : undefined
    });

    const result = await prisma.candidates.update({
        where: { id: parseInt(id) },
        data: {
            job_id: (job_id && !isNaN(parseInt(job_id))) ? parseInt(job_id) : null,
            name,
            email,
            phone,
            age: age !== undefined ? (age ? parseInt(age) : null) : undefined,
            gender: gender !== undefined ? gender : undefined,
            resume_url,
            status,
            rating,
            stability: stability !== undefined ? stability : undefined,
            skills,
            notes,
            parsed_data: mergedParsedData,
            education_history: education_history !== undefined ? education_history : undefined,
            work_experience: work_experience !== undefined ? work_experience : undefined,
            project_experience: project_experience !== undefined ? project_experience : undefined,
            certificates: certificates !== undefined ? certificates : undefined
        }
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Update',
        'Candidate',
        String(id),
        `Updated candidate: ${name}`,
        user?.ip
    );

    return {
        ...result,
        resume_url: (result.resume_url && result.resume_url.includes('aliyuncs.com') && user?.id && user?.id !== 'system')
            ? `/api/recruitment/candidates/${result.id}/resume?auth_user_id=${user.id}`
            : result.resume_url
    };
};

export const deleteCandidate = async (id, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.deleteCandidate');
    const scoped = await prisma.candidates.findFirst({
        where: candidateWhere({ id: parseInt(id) }, tid),
        select: { id: true },
    });
    if (!scoped) {
        throw Object.assign(new Error('Candidate not found'), { status: 404 });
    }
    const result = await prisma.candidates.delete({
        where: { id: parseInt(id) }
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Delete',
        'Candidate',
        String(id),
        `Deleted candidate ${id}`,
        user?.ip
    );

    return result;
};
