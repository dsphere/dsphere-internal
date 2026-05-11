import * as memoryService from './memory.service.js';

export const ingestCliMemoryItems = async (payload = {}, userId = null, tenantId = null) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    return memoryService.ingestMemoryItems({
        workspaceId: body.workspaceId,
        userId: body.userId || userId,
        callerId: body.callerId,
        items: Array.isArray(body.items) ? body.items : []
    }, tenantId);
};

export const queryCliMemoryItems = async (payload = {}, userId = null, tenantId = null) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    return memoryService.queryMemoryItems({
        workspaceId: body.workspaceId,
        userId: body.userId || userId,
        commandName: body.commandName,
        callerType: body.callerType,
        category: body.category,
        goalKey: body.goalKey,
        limit: body.limit,
        offset: body.offset,
        searchText: body.searchText
    }, tenantId);
};

export const queryCliMemoryHints = async (payload = {}, tenantId = null) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    return memoryService.buildMemoryHintsForGoal({
        workspaceId: body.workspaceId,
        goal: body.goal,
        commandName: body.commandName,
        callerType: body.callerType,
        automationProfile: body.automationProfile,
        userId: body.userId,
        limit: body.limit
    }, tenantId);
};

export const upsertCliMemoryFeedback = async (payload = {}, userId = null, tenantId = null) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    return memoryService.upsertMemoryFeedback({
        workspaceId: body.workspaceId,
        targetInteractionId: body.targetInteractionId,
        feedbackType: body.feedbackType,
        scoreDelta: body.scoreDelta,
        reasonCode: body.reasonCode,
        reviewerId: body.reviewerId || userId
    }, tenantId);
};

export const syncCliMemoryBatch = async (payload = {}, userId = null, tenantId = null) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    return memoryService.syncMemoryBatch({
        workspaceId: body.workspaceId,
        userId: body.userId || userId,
        callerId: body.callerId,
        items: Array.isArray(body.items) ? body.items : [],
        syncScope: body.syncScope
    }, tenantId);
};

export const requestCliMemoryErase = async (payload = {}) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    return memoryService.requestMemoryErase({
        userId: body.userId
    });
};

export const confirmCliMemoryErase = async (payload = {}, tenantId = null) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    return memoryService.confirmMemoryErase({
        userId: body.userId,
        workspaceId: body.workspaceId,
        code: body.code
    }, tenantId);
};
