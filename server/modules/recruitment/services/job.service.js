import prisma from '../../../utils/prisma.js';
import { logAction } from '../../../auditService.js';
import { requireTenantId, withTenantId } from '../../../utils/tenantScope.js';

const jobWhere = (base = {}, tenantId) => ({
    ...base,
    tenant_id: requireTenantId(tenantId, 'recruitment.jobWhere'),
});

// --- JOBS (Job Postings) ---

export const getJobs = async (tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.getJobs');
    const jobs = await prisma.job_postings.findMany({
        where: jobWhere({}, tid),
        orderBy: [
            { status: 'asc' },
            { posted_date: 'desc' }
        ]
    });

    return jobs.map(job => ({
        id: job.id,
        title: job.title,
        department: job.department,
        location: job.location,
        type: job.type,
        description: job.description,
        requirements: job.requirements,
        postedDate: job.posted_date,
        status: job.status
    }));
};

// Helper function to map frontend values to Prisma Enums
const mapJobType = (type) => {
    if (!type) return undefined;
    const mapping = {
        'Full-time': 'Full_time',
        'Part-time': 'Part_time',
        'Full_time': 'Full_time',
        'Part_time': 'Part_time',
        'Contract': 'Contract',
        'Internship': 'Internship'
    };
    return mapping[type] || type;
};

const mapJobStatus = (status) => {
    if (!status) return undefined;
    const mapping = {
        'On Hold': 'On_Hold',
        'On_Hold': 'On_Hold',
        'Open': 'Open',
        'Closed': 'Closed',
        'Draft': 'Draft'
    };
    return mapping[status] || status;
};

export const createJob = async (data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.createJob');
    const {
        title,
        department,
        location,
        type,
        description,
        requirements,
        postedDate,
        status
    } = data;

    const result = await prisma.job_postings.create({
        data: withTenantId({
            title,
            department,
            location,
            type: mapJobType(type) || 'Full_time',
            description,
            requirements,
            posted_date: postedDate ? new Date(postedDate) : new Date(),
            status: mapJobStatus(status) || 'Open'
        }, tid),
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Create',
        'JobPosting',
        String(result.id),
        `Created job posting: ${title}`,
        user?.ip
    );

    return result;
};

export const updateJob = async (id, data, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.updateJob');
    const updateData = {};

    if (data.title !== undefined) updateData.title = data.title;
    if (data.department !== undefined) updateData.department = data.department;
    if (data.location !== undefined) updateData.location = data.location;
    if (data.type !== undefined) updateData.type = mapJobType(data.type);
    if (data.description !== undefined) updateData.description = data.description;
    if (data.requirements !== undefined) updateData.requirements = data.requirements;
    if (data.status !== undefined) updateData.status = mapJobStatus(data.status);
    if (data.postedDate !== undefined) updateData.posted_date = new Date(data.postedDate);

    const existing = await prisma.job_postings.findFirst({
        where: jobWhere({ id: parseInt(id) }, tid),
        select: { id: true },
    });
    if (!existing) {
        throw Object.assign(new Error('Job not found'), { status: 404 });
    }
    const result = await prisma.job_postings.update({
        where: { id: parseInt(id) },
        data: updateData
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Update',
        'JobPosting',
        String(id),
        `Updated job posting: ${data.title || id}`,
        user?.ip
    );

    return result;
};

export const deleteJob = async (id, user, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'recruitment.deleteJob');
    const existing = await prisma.job_postings.findFirst({
        where: jobWhere({ id: parseInt(id) }, tid),
        select: { id: true },
    });
    if (!existing) {
        throw Object.assign(new Error('Job not found'), { status: 404 });
    }
    await prisma.job_postings.delete({
        where: { id: parseInt(id) }
    });

    await logAction(
        user?.id || 'system',
        user?.name || 'System',
        'Delete',
        'JobPosting',
        String(id),
        `Deleted job posting`,
        user?.ip
    );
};
