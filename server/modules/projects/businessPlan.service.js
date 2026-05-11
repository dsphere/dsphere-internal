import prisma from '../../utils/prisma.js';
import { validateStageGate } from './stageGate.service.js';

/**
 * Business Plan Records Service
 * Manages business plan stage records for sales projects
 */

const unmapStage = (stage) => {
    const stageMap = {
        'Sending_Quotes': 'Sending Quotes',
        'Finalization_Order': 'Finalization Order',
        'Signing_Contract': 'Signing Contract'
    };
    return stageMap[stage] || stage;
};

const mapStage = (stage) => {
    const allowedStages = {
        'Proposing': 'Proposing',
        'Sending Quotes': 'Sending_Quotes',
        'Finalization Order': 'Finalization_Order',
        'Signing Contract': 'Signing_Contract',
        'Closed': 'Closed'
    };
    return allowedStages[stage] || 'Proposing';
};

const formatBusinessPlanRecord = (record) => {
    return {
        id: record.id.toString(),
        projectId: record.project_id.toString(),
        stage: unmapStage(record.stage),
        date: record.date ? record.date.toISOString().split('T')[0] : null,
        member: record.member || '',
        comments: record.comments || '',
        createdAt: record.created_at,
        updatedAt: record.updated_at
    };
};

const attachStageGateMeta = (record, gate) => {
    if (!gate) return record;
    if (!gate.warning && gate.valid) return record;
    return {
        ...record,
        stageGate: {
            mode: gate.mode,
            threshold: gate.threshold,
            score: gate.score,
            warning: gate.warning,
            missing: gate.missing || [],
            missingFields: gate.missingFields || []
        }
    };
};

/**
 * Get all business plan records for a specific project
 */
export const getBusinessPlanRecordsByProject = async (projectId, _tenantId) => {
    const project = await prisma.projects.findUnique({
        where: { id: parseInt(projectId, 10) },
        select: { tenant_id: true }
    });
    if (!project) return [];

    const records = await prisma.business_plan_records.findMany({
        where: {
            project_id: parseInt(projectId, 10),
            tenant_id: project.tenant_id
        },
        orderBy: [
            { date: 'asc' },
            { created_at: 'asc' }
        ]
    });

    return records.map(formatBusinessPlanRecord);
};

/**
 * Get a single business plan record by ID
 */
export const getBusinessPlanRecordById = async (id, tenantId) => {
    const record = await prisma.business_plan_records.findUnique({
        where: { id: parseInt(id), tenant_id: tenantId }
    });

    if (!record) {
        throw new Error('Business plan record not found');
    }

    return formatBusinessPlanRecord(record);
};

/**
 * Create a new business plan record
 */
export const createBusinessPlanRecord = async (data) => {
    const { projectId, stage, date, member, comments } = data;
    const gate = await validateStageGate(projectId, stage);
    if (!gate.valid) {
        const error = new Error('Stage gate validation failed');
        error.code = 'STAGE_GATE_BLOCKED';
        error.details = gate;
        throw error;
    }

    const record = await prisma.business_plan_records.create({
        data: {
            project_id: parseInt(projectId),
            stage: mapStage(stage),
            date: new Date(date),
            member: member || null,
            comments: comments || null
        }
    });

    return attachStageGateMeta(formatBusinessPlanRecord(record), gate);
};

/**
 * Update an existing business plan record
 */
export const updateBusinessPlanRecord = async (id, data, tenantId) => {
    const { stage, date, member, comments } = data;
    let gate = null;
    if (stage !== undefined) {
        const existing = await prisma.business_plan_records.findUnique({
            where: { id: parseInt(id), tenant_id: tenantId },
            select: { project_id: true }
        });
        if (existing?.project_id) {
            gate = await validateStageGate(existing.project_id, stage);
            if (!gate.valid) {
                const error = new Error('Stage gate validation failed');
                error.code = 'STAGE_GATE_BLOCKED';
                error.details = gate;
                throw error;
            }
        }
    }

    const updateData = {};
    if (stage !== undefined) updateData.stage = mapStage(stage);
    if (date !== undefined) updateData.date = new Date(date);
    if (member !== undefined) updateData.member = member || null;
    if (comments !== undefined) updateData.comments = comments || null;

    const record = await prisma.business_plan_records.update({
        where: { id: parseInt(id), tenant_id: tenantId },
        data: updateData
    });

    return attachStageGateMeta(formatBusinessPlanRecord(record), gate);
};

/**
 * Delete a business plan record
 */
export const deleteBusinessPlanRecord = async (id) => {
    await prisma.business_plan_records.delete({
        where: { id: parseInt(id) }
    });

    return { success: true };
};
