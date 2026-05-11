import prisma from '../../utils/prisma.js';
import { encryptApiKey } from '../../utils/apiKeyEncryption.js';
import { logAction } from '../../modules/audit/audit.service.js';
import { tenantWhere, withTenantId } from '../../utils/tenantScope.js';



/** Returns customer ids that have at least one cloud credential (for billing page dropdown). */
export const getCustomerIdsWithCredentials = async (tenantId = null) => {
    const tw = tenantWhere(tenantId, 'c');
    const rows = await prisma.$queryRawUnsafe(
        `SELECT DISTINCT cc.customer_id AS customer_id
         FROM cloud_credentials cc
         INNER JOIN customers c ON c.id = cc.customer_id
         WHERE ${tw.whereClause}`,
        ...tw.params
    );
    const ids = [...new Set(rows.map((r) => r.customer_id))];
    if (ids.length === 0) return [];
    const custTw = tenantWhere(tenantId);
    const customers = await prisma.$queryRawUnsafe(
        `SELECT id, company_name, short_name FROM customers WHERE id IN (${ids.map(() => '?').join(',')}) AND ${custTw.whereClause}`,
        ...ids,
        ...custTw.params
    );
    return customers.map((c) => ({
        id: String(c.id),
        companyName: c.company_name,
        shortName: c.short_name || null
    }));
};

export const ensureCustomerInTenant = async (customerId, tenantId = null) => {
    const tw = tenantWhere(tenantId);
    const rows = await prisma.$queryRawUnsafe(
        `SELECT id FROM customers WHERE id = ? AND ${tw.whereClause} LIMIT 1`,
        parseInt(customerId, 10),
        ...tw.params
    );
    if (!rows || rows.length === 0) {
        throw new Error('Customer not found');
    }
    return true;
};

export const getCredentials = async (customerId, tenantId = null) => {
    const tw = tenantWhere(tenantId, 'c');
    return prisma.$queryRawUnsafe(
        `SELECT cc.id, cc.customer_id, cc.provider, cc.access_key_id, cc.region, cc.remark, cc.created_at
         FROM cloud_credentials cc
         INNER JOIN customers c ON c.id = cc.customer_id
         WHERE cc.customer_id = ? AND ${tw.whereClause}`,
        parseInt(customerId, 10),
        ...tw.params
    );
};

export const saveCredential = async (customerId, data, userId, userName, tenantId = null) => {
    const { provider, accessKeyId, accessKeySecret, region, remark } = data;

    if (!provider || !accessKeyId || !accessKeySecret) {
        throw new Error('Missing required fields');
    }

    const custTw = tenantWhere(tenantId);
    const custRows = await prisma.$queryRawUnsafe(
        `SELECT id FROM customers WHERE id = ? AND ${custTw.whereClause}`,
        parseInt(customerId, 10),
        ...custTw.params
    );
    if (!custRows || custRows.length === 0) {
        throw new Error('Customer not found');
    }

    const encryptedSecret = await encryptApiKey(accessKeySecret);

    await prisma.cloud_credentials.create({
        data: {
            customer_id: parseInt(customerId, 10),
            provider,
            access_key_id: accessKeyId,
            access_key_secret: encryptedSecret,
            region,
            remark
        }
    });

    await logAction(userId, userName, 'CREATE', 'CloudCredential', customerId, `Added ${provider} credentials`, null, tenantId);

    return { success: true };
};

export const deleteCredential = async (customerId, credentialId, userId, userName, tenantId = null) => {
    const tw = tenantWhere(tenantId, 'c');
    const rows = await prisma.$queryRawUnsafe(
        `SELECT cc.id, cc.provider, cc.access_key_id
         FROM cloud_credentials cc
         INNER JOIN customers c ON c.id = cc.customer_id
         WHERE cc.id = ? AND cc.customer_id = ? AND ${tw.whereClause}`,
        parseInt(credentialId, 10),
        parseInt(customerId, 10),
        ...tw.params
    );
    const existing = rows && rows[0];

    if (!existing) {
        throw new Error('Credential not found');
    }

    await prisma.cloud_credentials.delete({
        where: { id: parseInt(credentialId, 10) }
    });

    await logAction(userId, userName, 'DELETE', 'CloudCredential', customerId, `Deleted ${existing.provider} credential ${existing.access_key_id}`, null, tenantId);

    return { success: true };
};

export const getCostAnalytics = async (customerId, query, tenantId = null) => {
    const { period, service } = query;
    const customerIdInt = parseInt(customerId, 10);

    const today = new Date();
    let dateStart = null;
    if (period === 'month' || !period) {
        const last30Days = new Date();
        last30Days.setDate(today.getDate() - 30);
        dateStart = last30Days;
    } else if (period === 'year') {
        const lastYear = new Date();
        lastYear.setDate(today.getDate() - 365);
        dateStart = lastYear;
    }

    const tw = tenantWhere(tenantId, 'cc');
    const sqlParams = [customerIdInt, ...tw.params];
    let sql = `SELECT cc.* FROM customer_costs cc WHERE cc.customer_id = ? AND ${tw.whereClause}`;
    if (dateStart) {
        sql += ' AND cc.date >= ?';
        sqlParams.push(dateStart);
    }
    if (service && service !== 'all') {
        sql += ' AND cc.service_type = ?';
        sqlParams.push(service);
    }
    sql += ' ORDER BY cc.date ASC';

    const costs = await prisma.$queryRawUnsafe(sql, ...sqlParams);

    // Aggregate
    let totalCost = 0;
    const trends = {}; // date -> total
    const breakdown = {}; // service -> total

    costs.forEach(row => {
        const val = Number(row.amount);
        totalCost += val;

        // Trends
        const d = new Date(row.date);
        d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        const dateStr = d.toISOString().split('T')[0];
        trends[dateStr] = (trends[dateStr] || 0) + val;

        // Breakdown
        const serviceName = row.service_type ? row.service_type.toUpperCase() : 'UNKNOWN';
        breakdown[serviceName] = (breakdown[serviceName] || 0) + val;
    });

    const trendData = Object.entries(trends).map(([date, amount]) => ({
        date,
        amount: Number(amount.toFixed(2))
    }));

    const breakdownData = Object.entries(breakdown)
        .map(([name, value], idx) => ({
            name,
            value: Number(value.toFixed(2)),
            color: ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'][idx % 5]
        }))
        .sort((a, b) => b.value - a.value);

    // Mock projected and previous period
    const projectedCost = totalCost * 1.15;
    const prevPeriodCost = totalCost * 0.9;

    // Top Resources (List limit 50)
    const topResources = [...costs]
        .sort((a, b) => Number(b.amount) - Number(a.amount))
        .slice(0, 50)
        .map(r => {
            const rd = new Date(r.date);
            rd.setMinutes(rd.getMinutes() - rd.getTimezoneOffset());
            return {
                id: r.id.toString(),
                date: rd.toISOString().split('T')[0],
                serviceType: r.service_type ? r.service_type.toUpperCase() : 'UNKNOWN',
                resourceName: r.resource_name,
                productName: r.product_name,
                provider: r.provider,
                amount: Number(r.amount),
                region: r.region
            };
        });

    return {
        totalCost,
        projectedCost,
        previousPeriodCost: prevPeriodCost,
        trends: trendData,
        breakdown: breakdownData,
        topResources
    };
};

export const importCosts = async (customerId, data, userId, userName, tenantId = null) => {
    const { items, provider, date, region } = data;

    if (!items || !Array.isArray(items) || items.length === 0) {
        throw new Error('No items to import');
    }

    const customerIdInt = parseInt(customerId, 10);
    const dateToUse = date ? new Date(date) : new Date();

    const costRecords = items.map(item =>
        withTenantId(
            {
                customer_id: customerIdInt,
                date: item.date ? new Date(item.date) : dateToUse,
                service_type: item.service_type || 'Computing',
                resource_name: item.resource_name,
                product_name: item.product_name,
                provider: provider || 'Aliyun',
                amount: item.amount,
                region: region || 'Global'
            },
            tenantId
        )
    );

    await prisma.$transaction(async (tx) => {
        if (!tenantId) {
            await tx.customer_costs.createMany({
                data: costRecords
            });
        } else {
            for (const row of costRecords) {
                const cols = Object.keys(row);
                const placeholders = cols.map(() => '?').join(', ');
                await tx.$executeRawUnsafe(
                    `INSERT INTO customer_costs (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${placeholders})`,
                    ...cols.map((c) => row[c])
                );
            }
        }
    });

    await logAction(userId, userName, 'IMPORT', 'CustomerCosts', customerId, `Imported ${items.length} cost records`, null, tenantId);

    return { success: true, count: items.length };
};
