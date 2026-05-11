import { randomUUID } from 'crypto';
import {
    createOrganization,
    findOrganizationById,
    listOrganizations,
    updateOrganization
} from './hrm.repository.js';
import {
    ensureHrmFeatureEnabled,
    ensureHrmMasterReadAccess,
    ensureHrmMasterWriteAccess
} from './hrm.acl.js';
import {
    mapOrganization,
    normalizeStatus,
    ORG_STATUSES,
    toPagedData
} from './hrm.service.utils.js';
import { requireTenantId } from '../../utils/tenantScope.js';

export const listHrmOrganizations = async (ctx, query = {}, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'hrm.listHrmOrganizations');
    ensureHrmFeatureEnabled();
    ensureHrmMasterReadAccess(ctx);
    const status = query.status ? normalizeStatus(query.status, ORG_STATUSES, 'ACTIVE') : null;
    const result = await listOrganizations({ status, page: query.page, limit: query.limit, tenantId: tid });
    return toPagedData(result, mapOrganization);
};

export const createHrmOrganization = async (ctx, payload, tenantId = null) => {
    requireTenantId(tenantId, 'hrm.createHrmOrganization');
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const code = String(payload.code || '').trim();
    const name = String(payload.name || '').trim();
    if (!code) throw new Error('Organization code is required');
    if (!name) throw new Error('Organization name is required');
    const status = normalizeStatus(payload.status || 'ACTIVE', ORG_STATUSES, 'ACTIVE');
    const id = randomUUID();
    await createOrganization({
        id,
        code,
        name,
        parentOrgId: payload.parentOrgId || null,
        status,
        managerUserId: payload.managerUserId || null,
        description: payload.description || null,
        createdBy: ctx.id
    });
    // New orgs have no users yet; tenant EXISTS filter would hide the row until org_id is assigned.
    const row = await findOrganizationById(id, null, { allowUnscoped: true });
    return mapOrganization(row);
};

export const updateHrmOrganization = async (ctx, id, payload, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'hrm.updateHrmOrganization');
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const existing = await findOrganizationById(id, tid);
    if (!existing) {
        const error = new Error('Organization not found');
        error.statusCode = 404;
        throw error;
    }
    const status = normalizeStatus(payload.status || existing.status, ORG_STATUSES, 'ACTIVE');
    await updateOrganization(
        id,
        {
            code: String(payload.code || existing.code || '').trim(),
            name: String(payload.name || existing.name || '').trim(),
            parentOrgId: payload.parentOrgId !== undefined ? payload.parentOrgId : existing.parent_org_id,
            status,
            managerUserId: payload.managerUserId !== undefined ? payload.managerUserId : existing.manager_user_id,
            description: payload.description !== undefined ? payload.description : existing.description
        },
        tid
    );
    const updated = await findOrganizationById(id, tid);
    return mapOrganization(updated);
};
