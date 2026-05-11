import prisma from '../../utils/prisma.js';
import { logAction } from '../../modules/audit/audit.service.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

export const getAllPriceRules = async (tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const where = { tenant_id: tid };
    const rows = await prisma.price_rules.findMany({ where });

    const agentRules = {};
    const tieredRules = [];
    const oneTimeRules = {
        firstYearMultiplier: 0,
        secondYearMaintenance: 0
    };

    rows.forEach(row => {
        // Handle Decimal type by converting to number
        const discount = row.discount ? Number(row.discount) : 0;

        if (row.rule_type === 'Agent') {
            if (row.level_name) {
                agentRules[row.level_name] = discount;
            }
        } else if (row.rule_type === 'Tiered') {
            tieredRules.push({
                min: row.min_qty,
                max: row.max_qty,
                discount: discount
            });
        } else if (row.rule_type === 'OneTime') {
            if (row.level_name === 'FirstYearMultiplier') {
                oneTimeRules.firstYearMultiplier = discount;
            } else if (row.level_name === 'SecondYearMaintenance') {
                oneTimeRules.secondYearMaintenance = discount;
            }
        }
    });

    // Sort tiered rules just in case
    tieredRules.sort((a, b) => (a.min || 0) - (b.min || 0));

    return { agentRules, tieredRules, oneTimeRules };
};

export const savePriceRules = async (data, userId, userName, tenantId) => {
    const tid = requireTenantId(tenantId);
    const { agentRules, tieredRules, oneTimeRules } = data;

    // Prepare data for bulk insert
    const newRules = [];

    // Agent Rules
    if (agentRules) {
        for (const [level, discount] of Object.entries(agentRules)) {
            newRules.push({
                rule_type: 'Agent',
                level_name: level,
                discount: discount,
                min_qty: null,
                max_qty: null,
                tenant_id: tid
            });
        }
    }

    // Tiered Rules
    if (Array.isArray(tieredRules)) {
        for (const rule of tieredRules) {
            newRules.push({
                rule_type: 'Tiered',
                min_qty: rule.min,
                max_qty: rule.max || null,
                discount: rule.discount,
                level_name: null,
                tenant_id: tid
            });
        }
    }

    // OneTime Rules
    if (oneTimeRules) {
        if (oneTimeRules.firstYearMultiplier !== undefined) {
            newRules.push({
                rule_type: 'OneTime',
                level_name: 'FirstYearMultiplier',
                discount: oneTimeRules.firstYearMultiplier,
                min_qty: null,
                max_qty: null,
                tenant_id: tid
            });
        }
        if (oneTimeRules.secondYearMaintenance !== undefined) {
            newRules.push({
                rule_type: 'OneTime',
                level_name: 'SecondYearMaintenance',
                discount: oneTimeRules.secondYearMaintenance,
                min_qty: null,
                max_qty: null,
                tenant_id: tid
            });
        }
    }

    // Execute transaction: Delete all then create all
    await prisma.$transaction([
        prisma.price_rules.deleteMany({
            where: { tenant_id: tid }
        }),
        prisma.price_rules.createMany({
            data: newRules
        })
    ]);

    await logAction(userId, userName, 'UPDATE', 'System', '0', 'Updated price configuration rules', null, tid);
    
    return { message: 'Price rules saved successfully' };
};
