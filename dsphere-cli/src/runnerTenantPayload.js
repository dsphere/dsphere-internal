import { getSessionTenantId } from './sessionStore.js';

/**
 * Attach `tenantId` from the signed-in session when the payload omits it.
 * Used by WsClient so every server `resolveWsTenantContext` path gets tenant context.
 */
export const mergeRunnerTenantIntoPayload = (payload = {}) => {
    const tid = getSessionTenantId();
    if (!tid) return { ...payload };
    const existing = payload?.tenantId != null ? String(payload.tenantId).trim() : '';
    if (existing) return { ...payload };
    return { ...payload, tenantId: tid };
};
