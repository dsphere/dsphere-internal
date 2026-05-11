import prisma from '../../utils/prisma.js';

const mapEnvironment = (value) => {
    if (value === 'Customer_IDC' || value === 'Dsphere_Cloud') return value;
    return 'Customer_IDC';
};

const mapRequiredLevel = (value) => {
    if (value === 'Required' || value === 'Optional') return value;
    return 'Required';
};

const buildMaps = async (records, tenantId) => {
    const customerIds = [...new Set(records.map((r) => r.customer_id))];
    const productLineIds = [...new Set(records.map((r) => r.product_line_id))];

    const [customers, productLines] = await Promise.all([
        customerIds.length
            ? prisma.customers.findMany({ where: { id: { in: customerIds }, tenant_id: tenantId, }, select: { id: true, company_name: true, short_name: true } })
            : Promise.resolve([]),
        productLineIds.length
            ? prisma.product_lines.findMany({ where: { id: { in: productLineIds }, tenant_id: tenantId, }, select: { id: true, name: true } })
            : Promise.resolve([])
    ]);

    return {
        customerMap: new Map(customers.map((c) => [c.id, c.short_name || c.company_name])),
        productLineMap: new Map(productLines.map((p) => [p.id, p.name]))
    };
};

const formatRecord = (record, maps) => {
    return {
        id: String(record.id),
        customerId: String(record.customer_id),
        customerName: maps.customerMap.get(record.customer_id) || '',
        productLineId: record.product_line_id,
        productLineName: maps.productLineMap.get(record.product_line_id) || '',
        environment: record.environment,
        resourceCategory: record.resource_category,
        requiredLevel: record.required_level,
        categoryPurpose: record.category_purpose || '',
        itemNo: record.item_no,
        resourceType: record.resource_type,
        database: record.database_name || '',
        quantity: record.quantity || '',
        configuration: record.configuration || '',
        resourceName: record.resource_name,
        usageDescription: record.usage_description || '',
        createdAt: record.created_at,
        updatedAt: record.updated_at
    };
};

export const getDeploymentResources = async (tenantId) => {
    const records = await prisma.deployment_resources.findMany({
        where: { tenant_id: tenantId },
        orderBy: [{ updated_at: 'desc' }, { created_at: 'desc' }]
    });
    const maps = await buildMaps(records, tenantId);
    return records.map((record) => formatRecord(record, maps));
};

export const createDeploymentResource = async (data, tenantId) => {
    const resolvedResourceName =
        (typeof data.resourceName === 'string' && data.resourceName.trim()) ||
        (typeof data.resourceType === 'string' && data.resourceType.trim()) ||
        (typeof data.resourceCategory === 'string' && data.resourceCategory.trim()) ||
        'Resource';

    const record = await prisma.deployment_resources.create({
        data: {
            tenant_id: tenantId,
            customer_id: Number(data.customerId),
            product_line_id: data.productLineId,
            environment: mapEnvironment(data.environment),
            resource_category: data.resourceCategory || 'Server Resources',
            required_level: mapRequiredLevel(data.requiredLevel),
            category_purpose: data.categoryPurpose || '',
            item_no: data.itemNo ? Number(data.itemNo) : null,
            resource_type: data.resourceType || 'Other',
            database_name: data.database || '',
            quantity: data.quantity || '',
            configuration: data.configuration || '',
            resource_name: resolvedResourceName,
            usage_description: data.usageDescription || ''
        }
    });
    const maps = await buildMaps([record], tenantId);
    return formatRecord(record, maps);
};

export const updateDeploymentResource = async (id, data, tenantId) => {
    const updateData = {};
    if (data.customerId !== undefined) updateData.customer_id = Number(data.customerId);
    if (data.productLineId !== undefined) updateData.product_line_id = data.productLineId;
    if (data.environment !== undefined) updateData.environment = mapEnvironment(data.environment);
    if (data.resourceCategory !== undefined) updateData.resource_category = data.resourceCategory || 'Server Resources';
    if (data.requiredLevel !== undefined) updateData.required_level = mapRequiredLevel(data.requiredLevel);
    if (data.categoryPurpose !== undefined) updateData.category_purpose = data.categoryPurpose || '';
    if (data.itemNo !== undefined) updateData.item_no = data.itemNo ? Number(data.itemNo) : null;
    if (data.resourceType !== undefined) updateData.resource_type = data.resourceType || 'Other';
    if (data.database !== undefined) updateData.database_name = data.database || '';
    if (data.quantity !== undefined) updateData.quantity = data.quantity || '';
    if (data.configuration !== undefined) updateData.configuration = data.configuration || '';
    if (data.resourceName !== undefined) updateData.resource_name = data.resourceName;
    if (data.usageDescription !== undefined) updateData.usage_description = data.usageDescription || '';

    const record = await prisma.deployment_resources.update({
        where: { id: Number(id), tenant_id: tenantId },
        data: updateData
    });
    const maps = await buildMaps([record], tenantId);
    return formatRecord(record, maps);
};

export const deleteDeploymentResource = async (id, tenantId) => {
    await prisma.deployment_resources.delete({ where: { id: Number(id), tenant_id: tenantId } });
    return { success: true };
};
