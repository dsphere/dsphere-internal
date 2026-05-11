import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';

const qaModuleWhere = (base, tenantId) => ({
    ...base,
    tenant_id: tenantId,
});

const requireQaModuleTenantId = (tenantId, operation) =>
    requireTenantId(tenantId, `qaModule.service.${operation}`);

/**
 * Recursively flatten a menu_json tree into a flat list of nodes.
 * Each node gets { uid, name, parentUid, sortOrder }.
 */
function flattenMenuJson(menuJson) {
    const nodes = [];
    if (!menuJson || typeof menuJson !== 'object') return nodes;

    const walk = (children, parentUid, baseOrder) => {
        if (!Array.isArray(children)) return;
        children.forEach((child, idx) => {
            if (!child || !child.uid) return;
            nodes.push({
                uid: child.uid,
                name: child.name || child.uid,
                parentUid,
                sortOrder: baseOrder + idx,
            });
            if (Array.isArray(child.children)) {
                walk(child.children, child.uid, 0);
            }
        });
    };

    const topKeys = Object.keys(menuJson);
    topKeys.forEach((key, idx) => {
        const root = menuJson[key];
        if (!root) return;
        const uid = root.uid || key;
        const name = root.name || key;
        nodes.push({ uid, name, parentUid: null, sortOrder: idx });
        if (Array.isArray(root.children)) {
            walk(root.children, uid, 0);
        }
    });

    return nodes;
}

class QaModuleService {
    async getModuleTree(productLineId, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, 'getModuleTree');
        const rows = await prisma.qa_modules.findMany({
            where: qaModuleWhere({ product_line_id: productLineId, is_deleted: false }, safeTenantId),
            orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
        });

        const map = new Map();
        const roots = [];
        for (const r of rows) {
            map.set(r.id, { ...this._toDto(r), children: [] });
        }
        for (const node of map.values()) {
            if (node.parentId && map.has(node.parentId)) {
                map.get(node.parentId).children.push(node);
            } else {
                roots.push(node);
            }
        }
        return roots;
    }

    async getModules(productLineId, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, 'getModules');
        const modules = await this.getModuleTree(productLineId, safeTenantId);
        const syncStatus = await this._getSyncStatus(productLineId, safeTenantId);
        return { modules, ...syncStatus };
    }

    async createModule({ productLineId, parentId, name, description, sortOrder }, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, 'createModule');
        if (parentId) {
            const parent = await prisma.qa_modules.findFirst({
                where: qaModuleWhere({ id: parentId }, safeTenantId),
            });
            if (!parent || parent.product_line_id !== productLineId) {
                throw Object.assign(new Error('Parent module not found in this product line'), { status: 400 });
            }
        }
        const id = randomUUID();
        const moduleNo = await this._nextModuleNo(productLineId, safeTenantId);
        await prisma.qa_modules.create({
            data: withTenantId({
                id,
                product_line_id: productLineId,
                parent_id: parentId || null,
                name,
                description: description || null,
                sort_order: sortOrder ?? 0,
                is_local: true,
                is_deleted: false,
                module_no: moduleNo,
            }, safeTenantId),
        });
        return this.getModules(productLineId, safeTenantId);
    }

    async updateModule(id, { name, description, sortOrder, parentId }, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, 'updateModule');
        const existing = await prisma.qa_modules.findFirst({
            where: qaModuleWhere({ id }, safeTenantId),
        });
        if (!existing) {
            throw Object.assign(new Error('Module not found'), { status: 404 });
        }

        const data = {};
        if (name !== undefined) data.name = name;
        if (description !== undefined) data.description = description;
        if (sortOrder !== undefined) data.sort_order = sortOrder;
        if (parentId !== undefined) data.parent_id = parentId || null;

        await prisma.qa_modules.updateMany({
            where: qaModuleWhere({ id }, safeTenantId),
            data,
        });
        return this.getModules(existing.product_line_id, safeTenantId);
    }

    async deleteModule(id, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, 'deleteModule');
        const existing = await prisma.qa_modules.findFirst({
            where: qaModuleWhere({ id }, safeTenantId),
        });
        if (!existing) {
            throw Object.assign(new Error('Module not found'), { status: 404 });
        }

        if (existing.is_local) {
            await prisma.qa_modules.deleteMany({
                where: qaModuleWhere({ id }, safeTenantId),
            });
        } else {
            await prisma.qa_modules.updateMany({
                where: qaModuleWhere({ id }, safeTenantId),
                data: { is_deleted: true },
            });
        }
        return this.getModules(existing.product_line_id, safeTenantId);
    }

    async syncModules(productLineId, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, 'syncModules');
        const baseline = await prisma.license_resource_versions.findFirst({
            where: { product_line_id: productLineId, iteration_id: null },
            orderBy: { created_at: 'desc' },
            select: { id: true, menu_json: true },
        });

        if (!baseline || !baseline.menu_json) {
            return { synced: false, reason: 'No baseline resource version found' };
        }

        const sourceNodes = flattenMenuJson(baseline.menu_json);
        const sourceByUid = new Map(sourceNodes.map((n) => [n.uid, n]));

        const localRows = await prisma.qa_modules.findMany({
            where: qaModuleWhere({ product_line_id: productLineId }, safeTenantId),
        });
        const localBySourceUid = new Map();
        for (const row of localRows) {
            if (row.source_uid) localBySourceUid.set(row.source_uid, row);
        }

        const uidToId = new Map();
        for (const row of localRows) {
            if (row.source_uid) uidToId.set(row.source_uid, row.id);
        }

        const creates = [];
        const updates = [];

        for (const src of sourceNodes) {
            const local = localBySourceUid.get(src.uid);
            if (!local) {
                const newId = randomUUID();
                uidToId.set(src.uid, newId);
                creates.push(
                    withTenantId({
                        id: newId,
                        product_line_id: productLineId,
                        parent_id: null,
                        source_uid: src.uid,
                        name: src.name,
                        original_name: src.name,
                        sort_order: src.sortOrder,
                        is_local: false,
                        is_deleted: false,
                        synced_version_id: baseline.id,
                    }, safeTenantId)
                );
                continue;
            }

            if (local.is_deleted) continue;

            const nameModified = local.original_name && local.name !== local.original_name;
            const data = { synced_version_id: baseline.id };
            if (!nameModified) {
                data.name = src.name;
                data.original_name = src.name;
            }
            data.sort_order = src.sortOrder;
            updates.push({ id: local.id, data });
        }

        // Resolve parent_id for creates after all IDs are determined
        for (const c of creates) {
            const srcNode = sourceByUid.get(c.source_uid);
            if (srcNode && srcNode.parentUid) {
                c.parent_id = uidToId.get(srcNode.parentUid) || null;
            }
        }

        // Resolve parent_id changes for updates
        for (const u of updates) {
            const local = localBySourceUid.get(
                localRows.find((r) => r.id === u.id)?.source_uid
            );
            if (!local) continue;
            const srcNode = sourceByUid.get(local.source_uid);
            if (srcNode) {
                const expectedParentId = srcNode.parentUid ? (uidToId.get(srcNode.parentUid) || null) : null;
                if (expectedParentId !== local.parent_id) {
                    u.data.parent_id = expectedParentId;
                }
            }
        }

        // Orphan handling: source nodes no longer in menu_json → soft delete
        for (const row of localRows) {
            if (row.is_local || row.is_deleted || !row.source_uid) continue;
            if (!sourceByUid.has(row.source_uid)) {
                updates.push({ id: row.id, data: { is_deleted: true, synced_version_id: baseline.id } });
            }
        }

        if (creates.length > 0) {
            let nextNo = await this._nextModuleNo(productLineId, safeTenantId);
            for (const c of creates) {
                c.module_no = nextNo++;
            }
        }

        await prisma.$transaction(async (tx) => {
            if (creates.length > 0) {
                await tx.qa_modules.createMany({ data: creates });
            }
            for (const u of updates) {
                await tx.qa_modules.updateMany({
                    where: qaModuleWhere({ id: u.id }, safeTenantId),
                    data: u.data
                });
            }
        });

        return {
            synced: true,
            syncedVersionId: baseline.id,
            created: creates.length,
            updated: updates.filter((u) => !u.data.is_deleted).length,
            orphaned: updates.filter((u) => u.data.is_deleted).length,
        };
    }

    async getSyncStatus(productLineId, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, 'getSyncStatus');
        return this._getSyncStatus(productLineId, safeTenantId);
    }

    async _getSyncStatus(productLineId, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, '_getSyncStatus');
        const latestSynced = await prisma.qa_modules.findFirst({
            where: qaModuleWhere({ product_line_id: productLineId, source_uid: { not: null } }, safeTenantId),
            orderBy: { updated_at: 'desc' },
            select: { synced_version_id: true },
        });

        const latestBaseline = await prisma.license_resource_versions.findFirst({
            where: { product_line_id: productLineId, iteration_id: null },
            orderBy: { created_at: 'desc' },
            select: { id: true },
        });

        const syncedVersionId = latestSynced?.synced_version_id || null;
        const latestBaselineVersionId = latestBaseline?.id || null;
        const needsSync = !syncedVersionId || syncedVersionId !== latestBaselineVersionId;

        return { syncedVersionId, latestBaselineVersionId, needsSync };
    }

    async _nextModuleNo(productLineId, tenantId = null) {
        const safeTenantId = requireQaModuleTenantId(tenantId, '_nextModuleNo');
        const result = await prisma.qa_modules.aggregate({
            where: qaModuleWhere({ product_line_id: productLineId }, safeTenantId),
            _max: { module_no: true },
        });
        return (result._max.module_no || 0) + 1;
    }

    _toDto(row) {
        return {
            id: row.id,
            productLineId: row.product_line_id,
            parentId: row.parent_id,
            sourceUid: row.source_uid,
            moduleNo: row.module_no ?? null,
            name: row.name,
            originalName: row.original_name,
            description: row.description,
            sortOrder: row.sort_order,
            isLocal: row.is_local,
            isDeleted: row.is_deleted,
            syncedVersionId: row.synced_version_id,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        };
    }
}

export default new QaModuleService();
