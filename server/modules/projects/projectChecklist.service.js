import prisma from '../../utils/prisma.js';

const normalizeJsonArray = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

const stripHtml = (value) => (value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const mapDeploymentModeToPrisma = (value) => {
    if (!value) return null;
    if (value === 'SaaS') return 'SaaS';
    if (value === 'Semi-SaaS') return 'Semi_SaaS';
    if (value === 'On-Premises') return 'On_Premises';
    return null;
};

const unmapDeploymentModeFromPrisma = (value) => {
    if (!value) return '';
    if (value === 'SaaS') return 'SaaS';
    if (value === 'Semi_SaaS') return 'Semi-SaaS';
    if (value === 'On_Premises') return 'On-Premises';
    return '';
};

const formatChecklist = (record) => ({
    id: record.id.toString(),
    projectId: record.project_id.toString(),
    requirementsDescription: record.requirements_description || '',
    productLineIds: normalizeJsonArray(record.product_line_ids),
    productFeatureIds: normalizeJsonArray(record.product_feature_ids),
    deploymentMode: unmapDeploymentModeFromPrisma(record.deployment_mode),
    userQuantity: record.user_quantity ?? null,
    expectedDeliveryDate: record.expected_delivery_date
        ? record.expected_delivery_date.toISOString().split('T')[0]
        : '',
    createdAt: record.created_at,
    updatedAt: record.updated_at
});

export const getProjectChecklist = async (projectId, tenantId) => {
    const record = await prisma.project_checklists.findUnique({
        where: { project_id: parseInt(projectId, 10), tenant_id: tenantId, }
    });

    if (!record) {
        return {
            id: '',
            projectId: String(projectId),
            requirementsDescription: '',
            productLineIds: [],
            productFeatureIds: [],
            deploymentMode: '',
            userQuantity: null,
            expectedDeliveryDate: ''
        };
    }

    return formatChecklist(record);
};

export const upsertProjectChecklist = async (projectId, data) => {
    const record = await prisma.project_checklists.upsert({
        where: { project_id: parseInt(projectId, 10) },
        create: {
            project_id: parseInt(projectId, 10),
            requirements_description: data.requirementsDescription || '',
            product_line_ids: data.productLineIds || [],
            product_feature_ids: data.productFeatureIds || [],
            deployment_mode: mapDeploymentModeToPrisma(data.deploymentMode),
            user_quantity: data.userQuantity === null || data.userQuantity === undefined || data.userQuantity === '' ? null : Number(data.userQuantity),
            expected_delivery_date: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null
        },
        update: {
            requirements_description: data.requirementsDescription || '',
            product_line_ids: data.productLineIds || [],
            product_feature_ids: data.productFeatureIds || [],
            deployment_mode: mapDeploymentModeToPrisma(data.deploymentMode),
            user_quantity: data.userQuantity === null || data.userQuantity === undefined || data.userQuantity === '' ? null : Number(data.userQuantity),
            expected_delivery_date: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null
        }
    });

    return formatChecklist(record);
};

export const getProjectChecklistExportData = async (projectId, tenantId) => {
    const numericProjectId = parseInt(projectId, 10);
    const projectWithTenant = await prisma.projects.findUnique({
        where: { id: numericProjectId, tenant_id: tenantId, },
        select: { id: true, tenant_id: true }
    });
    if (!projectWithTenant) throw new Error('Project not found');
    const effectiveTenantId = projectWithTenant.tenant_id || tenantId;

    const [project, checklist] = await Promise.all([
        prisma.projects.findUnique({
            where: { id: numericProjectId },
            include: {
                customers: {
                    include: {
                        contacts: true
                    }
                }
            }
        }),
        prisma.project_checklists.findUnique({
            where: { project_id: numericProjectId, tenant_id: effectiveTenantId, }
        })
    ]);

    if (!project) throw new Error('Project not found');

    const formattedChecklist = checklist ? formatChecklist(checklist) : {
        id: '',
        projectId: String(projectId),
        requirementsDescription: '',
        productLineIds: [],
        productFeatureIds: [],
        deploymentMode: '',
        userQuantity: null,
        expectedDeliveryDate: ''
    };

    const productLineIds = normalizeJsonArray(formattedChecklist.productLineIds);
    const _selectedFeatureIdSet = new Set(
        normalizeJsonArray(formattedChecklist.productFeatureIds).map((id) => Number(id))
    );

    const [productLines, members] = await Promise.all([
        productLineIds.length
            ? prisma.product_lines.findMany({
                where: { id: { in: productLineIds }, tenant_id: effectiveTenantId, },
                select: { id: true, name: true }
            })
            : Promise.resolve([]),
        (() => {
            const memberIds = normalizeJsonArray(project.members).map((id) => Number(id)).filter((id) => Number.isInteger(id));
            if (!memberIds.length) return Promise.resolve([]);
            return prisma.users.findMany({
                where: { id: { in: memberIds }, tenant_id: effectiveTenantId, },
                select: { id: true, name: true, title: true }
            });
        })()
    ]);

    const _lineMap = new Map(productLines.map((line) => [line.id, line.name]));
    const memberMap = new Map(members.map((m) => [m.id, m]));

    const productFeaturesExpanded = [];

    const dsphereMembers = normalizeJsonArray(project.members)
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id))
        .map((id) => memberMap.get(id))
        .filter(Boolean)
        .map((member) => ({
            name: member.name || '',
            title: member.title || ''
        }));

    const customerContacts = (project.customers?.contacts || []).map((contact) => ({
        name: contact.name || '',
        role: contact.role || '',
        phone: contact.phone || '',
        email: contact.email || ''
    }));

    return {
        project: {
            id: String(project.id),
            name: project.name || '',
            customerName: project.customers?.company_name || '',
            customerShortName: project.customers?.short_name || ''
        },
        checklist: {
            ...formattedChecklist,
            requirementsDescriptionText: stripHtml(formattedChecklist.requirementsDescription)
        },
        productLines: productLines.map((line) => ({ id: line.id, name: line.name })),
        productFeaturesExpanded,
        customerContacts,
        dsphereMembers
    };
};

export async function seedDefaultTemplates(tenantId) {
    const existing = await prisma.deployment_checklist_templates.count({ where: { tenant_id: tenantId } });
    if (existing > 0) return;

    const defaults = [
        { name: '标准版 PRE', environment: 'PRE', user_range: 'small', middleware: 'MySQL', content_json: {} },
        { name: '标准版 PROD', environment: 'PROD', user_range: 'small', middleware: 'MySQL', content_json: {} },
        { name: '高可用 PROD', environment: 'PROD', user_range: 'medium', middleware: 'MySQL+Redis', content_json: {} },
    ];
    for (const t of defaults) {
        await prisma.deployment_checklist_templates.create({ data: { ...t, tenant_id: tenantId, created_by: 'system' } });
    }
}
