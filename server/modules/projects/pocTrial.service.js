import prisma from '../../utils/prisma.js';

/**
 * POC Trials Service
 * Manages proof-of-concept trial records for sales projects
 */

const unmapStage = (stage) => {
    const stageMap = {
        'Product_Introduction': 'Product Introduction',
        'User_Onboarding': 'User Onboarding',
        'Deployment': 'Deployment',
        'Evaluation_Review': 'Evaluation Review',
        'Commercial_Discussion': 'Commercial Discussion'
    };
    return stageMap[stage] || stage;
};

const mapStage = (stage) => {
    const allowedStages = {
        'Product Introduction': 'Product_Introduction',
        'User Onboarding': 'User_Onboarding',
        'Deployment': 'Deployment',
        'Evaluation Review': 'Evaluation_Review',
        'Commercial Discussion': 'Commercial_Discussion'
    };
    return allowedStages[stage] || 'Product_Introduction';
};

const formatPOCTrial = (trial) => {
    return {
        id: trial.id.toString(),
        projectId: trial.project_id.toString(),
        stage: unmapStage(trial.stage),
        date: trial.date ? trial.date.toISOString().split('T')[0] : null,
        members: trial.members || [],
        comments: trial.comments || '',
        createdAt: trial.created_at,
        updatedAt: trial.updated_at
    };
};

/**
 * Get all POC trials for a specific project
 */
export const getPOCTrialsByProject = async (projectId, tenantId) => {
    const trials = await prisma.poc_trials.findMany({
        where: { project_id: parseInt(projectId), tenant_id: tenantId, },
        orderBy: [
            { date: 'asc' },
            { created_at: 'asc' }
        ]
    });

    return trials.map(formatPOCTrial);
};

/**
 * Get a single POC trial by ID
 */
export const getPOCTrialById = async (id, tenantId) => {
    const trial = await prisma.poc_trials.findUnique({
        where: { id: parseInt(id), tenant_id: tenantId, }
    });

    if (!trial) {
        throw new Error('POC trial not found');
    }

    return formatPOCTrial(trial);
};

/**
 * Create a new POC trial record
 */
export const createPOCTrial = async (data) => {
    const { projectId, stage, date, members, comments } = data;

    const trial = await prisma.poc_trials.create({
        data: {
            project_id: parseInt(projectId),
            stage: mapStage(stage),
            date: date ? new Date(date) : null,
            members: members || [],
            comments: comments || ''
        }
    });

    return formatPOCTrial(trial);
};

/**
 * Update an existing POC trial record
 */
export const updatePOCTrial = async (id, data) => {
    const { stage, date, members, comments } = data;

    const updateData = {};

    if (stage !== undefined) {
        updateData.stage = mapStage(stage);
    }
    if (date !== undefined) {
        updateData.date = date ? new Date(date) : null;
    }
    if (members !== undefined) {
        updateData.members = members || [];
    }
    if (comments !== undefined) {
        updateData.comments = comments || '';
    }

    const trial = await prisma.poc_trials.update({
        where: { id: parseInt(id) },
        data: updateData
    });

    return formatPOCTrial(trial);
};

/**
 * Delete a POC trial record
 */
export const deletePOCTrial = async (id, tenantId) => {
    const trial = await prisma.poc_trials.findUnique({
        where: { id: parseInt(id), tenant_id: tenantId, }
    });

    if (!trial) {
        throw new Error('POC trial not found');
    }

    await prisma.poc_trials.delete({
        where: { id: parseInt(id), tenant_id: tenantId, }
    });

    return { message: 'POC trial deleted successfully' };
};
