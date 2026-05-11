import { syncStats, getStats } from './deliveryCenter.statsService.js';
import { formatLicenseRecord } from './deliveryCenter.licenseFormatter.js';
import prisma from '../../utils/prisma.js';
import { logger } from '../../utils/logger.js';

const PROJECT_DELIVERY_STAGES = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'];
const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const getUserId = (req) => req.auth?.userId;

// BigInt serializer for JSON responses
const bigintReplacer = (key, value) => typeof value === 'bigint' ? value.toString() : value;

// Deep clone with BigInt to string conversion
const cloneWithBigIntToString = (obj) => JSON.parse(JSON.stringify(obj, bigintReplacer));

async function getDashboard(req, res) {
  const tenantId = getTenantId(req);
  const { product_line_id } = req.query;
  try {
    let stats = await getStats(tenantId, product_line_id);
    if (!stats) await syncStats(tenantId, product_line_id);
    stats = await getStats(tenantId, product_line_id);
    res.json({ code: 0, data: stats });
  } catch (e) {
    console.error('[getDashboard]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function triggerStatsSync(req, res) {
  const tenantId = getTenantId(req);
  const { product_line_id } = req.query;
  try {
    const stats = await syncStats(tenantId, product_line_id);
    res.json({ code: 0, data: stats });
  } catch (e) {
    console.error('[triggerStatsSync]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function getPendingItems(req, res) {
  const tenantId = getTenantId(req);
  const { product_line_id } = req.query;
  try {
    // Build project filter for product line using JSON contains
    const projectJoinFilter = product_line_id
      ? `JSON_CONTAINS(p.product_line_ids, '"${product_line_id}"')`
      : '1=1';

    // Get pending checklists with project info
    const pendingChecklistsRaw = await prisma.$queryRawUnsafe(`
      SELECT c.id, c.title, cu.company_name as project_company_name
      FROM project_delivery_phase_checklist c
      JOIN sales_project p ON c.project_id = p.id
      JOIN customers cu ON p.customer_id = cu.id
      WHERE c.is_completed = 0
        AND c.is_required = 1
        AND p.tenant_id = '${tenantId}'
        AND ${projectJoinFilter}
      LIMIT 20
    `);

    const pendingChecklists = pendingChecklistsRaw.map(row => ({
      id: Number(row.id),
      title: row.title,
      projects: { company_name: row.project_company_name }
    }));

    // Get expiring licenses - filter by product line via resource_version
    const licenseFilter = product_line_id
      ? `AND lr.resource_version_id IN (SELECT id FROM license_resource_versions WHERE product_line_id = '${product_line_id}')`
      : '';

    const expiringLicensesRaw = await prisma.$queryRawUnsafe(`
      SELECT lr.id, lr.customer_name, lr.valid_until, lr.contract_no
      FROM license_records lr
      WHERE lr.tenant_id = '${tenantId}'
        AND lr.status = 'Expiring'
        ${licenseFilter}
      LIMIT 10
    `);

    const expiringLicenses = expiringLicensesRaw.map(row => ({
      id: Number(row.id),
      customer_name: row.customer_name,
      valid_until: row.valid_until,
      contract_no: row.contract_no
    }));

    res.json({ code: 0, data: { pendingChecklists, expiringLicenses } });
  } catch (e) {
    console.error('[getPendingItems]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function updateDeliveryStage(req, res) {
  const { projectId } = req.params;
  const { stage } = req.body;
  const tenantId = getTenantId(req);
  const { product_line_id } = req.query;
  if (!PROJECT_DELIVERY_STAGES.includes(stage)) {
    return res.status(400).json({ code: 400, message: 'Invalid stage' });
  }
  try {
    const projectFilter = product_line_id
      ? `JSON_CONTAINS(p.product_line_ids, '"${product_line_id}"')`
      : '1=1';

    const projects = await prisma.$queryRawUnsafe(`
      SELECT p.id FROM sales_project p
      WHERE p.id = ${Number(projectId)}
        AND p.tenant_id = '${tenantId}'
        AND ${projectFilter}
    `);

    if (!projects || projects.length === 0) {
      return res.status(404).json({ code: 404, message: 'Project not found' });
    }

    const result = await prisma.project_delivery_phase.update({
      where: { project_id: Number(projectId) },
      data: { current_stage: stage }
    });
    res.json({ code: 0, data: result });
  } catch (e) {
    console.error('[updateDeliveryStage]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function getLicenseList(req, res) {
  const tenantId = getTenantId(req);
  const { project_id, product_line_id } = req.query;
  logger.debug('[getLicenseList] tenantId:', tenantId, 'project_id:', project_id, 'product_line_id:', product_line_id);
  try {
    let records;
    if (product_line_id) {
      // Filter by product line via resource_version join
      const projectFilter = project_id
        ? `AND lr.customer_name = (SELECT cu.company_name FROM sales_project p JOIN customers cu ON p.customer_id = cu.id WHERE p.id = ${Number(project_id)})`
        : '';

      // Debug: check how many resource versions match the product line
      const resourceVersionCount = await prisma.$queryRawUnsafe(`
        SELECT COUNT(*) as cnt FROM license_resource_versions WHERE product_line_id = '${product_line_id}'
      `);
      logger.debug('[getLicenseList] resource_versions count for product_line_id:', product_line_id, '=', resourceVersionCount[0]?.cnt);

      // Debug: check license_records counts
      const totalForTenant = await prisma.$queryRawUnsafe(`
        SELECT COUNT(*) as cnt FROM license_records WHERE tenant_id = '${tenantId}'
      `);
      const forProductLine = await prisma.$queryRawUnsafe(`
        SELECT COUNT(*) as cnt FROM license_records lr
        WHERE lr.tenant_id = '${tenantId}'
          AND lr.resource_version_id IN (
            SELECT id FROM license_resource_versions WHERE product_line_id = '${product_line_id}'
          )
      `);
      logger.debug('[getLicenseList] total license_records for tenant:', totalForTenant[0]?.cnt);
      logger.debug('[getLicenseList] license_records for product_line:', forProductLine[0]?.cnt);

      const rawRecords = await prisma.$queryRawUnsafe(`
        SELECT lr.* FROM license_records lr
        WHERE lr.tenant_id = '${tenantId}'
          AND lr.resource_version_id IN (
            SELECT id FROM license_resource_versions WHERE product_line_id = '${product_line_id}'
          )
          ${projectFilter}
        ORDER BY lr.created_at DESC
      `);
      records = rawRecords;
      logger.debug('[getLicenseList] SQL query executed, raw records:', JSON.stringify(rawRecords).substring(0, 500));
    } else if (project_id) {
      // Get company_name via customers table
      const project = await prisma.projects.findUnique({
        where: { id: Number(project_id) },
        include: { customers: true }
      });
      records = await prisma.license_records.findMany({
        where: { tenant_id: tenantId, customer_name: project?.customers?.company_name },
        orderBy: { created_at: 'desc' }
      });
    } else {
      records = await prisma.license_records.findMany({
        where: { tenant_id: tenantId },
        orderBy: { created_at: 'desc' }
      });
    }

    logger.debug('[getLicenseList] found records:', records.length);
    const formatted = records.map(formatLicenseRecord);
    res.json({ code: 0, data: formatted });
  } catch (e) {
    console.error('[getLicenseList]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function getAcceptanceRecords(req, res) {
  const tenantId = getTenantId(req);
  const { projectId } = req.params;
  const { product_line_id } = req.query;
  try {
    const projectFilter = product_line_id
      ? `JSON_CONTAINS(p.product_line_ids, '"${product_line_id}"')`
      : '1=1';

    const projects = await prisma.$queryRawUnsafe(`
      SELECT p.id FROM sales_project p
      WHERE p.id = ${Number(projectId)}
        AND p.tenant_id = '${tenantId}'
        AND ${projectFilter}
    `);

    if (!projects || projects.length === 0) {
      return res.status(404).json({ code: 404, message: 'Project not found' });
    }

    const records = await prisma.acceptance_records.findMany({
      where: { tenant_id: tenantId, project_id: Number(projectId) },
      orderBy: { created_at: 'desc' }
    });
    res.json({ code: 0, data: records });
  } catch (e) {
    console.error('[getAcceptanceRecords]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function createAcceptanceRecord(req, res) {
  const tenantId = getTenantId(req);
  const user_id = getUserId(req);
  const { project_id, acceptance_type, title, content, signed_by, signed_at, product_line_id } = req.body;
  try {
    const projectFilter = product_line_id
      ? `JSON_CONTAINS(p.product_line_ids, '"${product_line_id}"')`
      : '1=1';

    const projects = await prisma.$queryRawUnsafe(`
      SELECT p.id FROM sales_project p
      WHERE p.id = ${Number(project_id)}
        AND p.tenant_id = '${tenantId}'
        AND ${projectFilter}
    `);

    if (!projects || projects.length === 0) {
      return res.status(404).json({ code: 404, message: 'Project not found' });
    }

    const record = await prisma.acceptance_records.create({
      data: {
        tenant_id: tenantId,
        project_id,
        acceptance_type,
        title,
        content,
        signed_by,
        signed_at: signed_at ? new Date(signed_at) : null,
        created_by: String(user_id)
      }
    });
    res.json({ code: 0, data: record });
  } catch (e) {
    console.error('[createAcceptanceRecord]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function getDeploymentTemplates(req, res) {
  const tenantId = getTenantId(req);
  const { environment, user_range } = req.query;
  try {
    // Note: deployment_checklist_templates doesn't have product_line_id
    // All templates are shown regardless of product line for now
    const where = { tenant_id: tenantId };
    if (environment) where.environment = environment;
    if (user_range) where.user_range = user_range;

    const templates = await prisma.deployment_checklist_templates.findMany({
      where,
      orderBy: { created_at: 'asc' }
    });
    res.json({ code: 0, data: templates });
  } catch (e) {
    console.error('[getDeploymentTemplates]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function createDeploymentTemplate(req, res) {
  const tenantId = getTenantId(req);
  const { name, environment, user_range, middleware, modules, content_json } = req.body;
  try {
    const template = await prisma.deployment_checklist_templates.create({
      data: {
        tenant_id: tenantId,
        name: name || 'Untitled Template',
        environment: environment || 'PRE',
        user_range: user_range || '≤100',
        middleware: middleware || 'MySQL',
        modules: modules || null,
        content_json: content_json || null,
        created_by: String(getUserId(req) || 'system'),
      }
    });
    res.json({ code: 0, data: template });
  } catch (e) {
    console.error('[createDeploymentTemplate]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function updateDeploymentTemplate(req, res) {
  const tenantId = getTenantId(req);
  const { id } = req.params;
  const { name, environment, user_range, middleware, modules, content_json } = req.body;
  try {
    const template = await prisma.deployment_checklist_templates.update({
      where: { id: Number(id), tenant_id: tenantId },
      data: {
        ...(name !== undefined && { name }),
        ...(environment !== undefined && { environment }),
        ...(user_range !== undefined && { user_range }),
        ...(middleware !== undefined && { middleware }),
        ...(modules !== undefined && { modules }),
        ...(content_json !== undefined && { content_json }),
      }
    });
    res.json({ code: 0, data: template });
  } catch (e) {
    console.error('[updateDeploymentTemplate]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function duplicateDeploymentTemplate(req, res) {
  const tenantId = getTenantId(req);
  const { id } = req.params;
  try {
    const original = await prisma.deployment_checklist_templates.findUnique({
      where: { id: Number(id), tenant_id: tenantId }
    });
    if (!original) return res.status(404).json({ code: 404, message: 'Template not found' });

    const duplicated = await prisma.deployment_checklist_templates.create({
      data: {
        tenant_id: tenantId,
        name: `${original.name} (Copy)`,
        environment: original.environment,
        user_range: original.user_range,
        middleware: original.middleware,
        modules: original.modules,
        content_json: original.content_json,
        created_by: String(getUserId(req) || 'system'),
      }
    });
    res.json({ code: 0, data: duplicated });
  } catch (e) {
    console.error('[duplicateDeploymentTemplate]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

/**
 * @deprecated Use evaluateRequest from capacity_assessment module directly.
 * This handler is kept for backward compatibility.
 */
async function listCapacityTemplates(req, res) {
  try {
    const templates = await prisma.cap_evaluation_templates.findMany({
      where: { is_enabled: true },
      orderBy: [{ is_default: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        is_default: true,
        is_enabled: true,
        condition_order: true,
        updated_at: true,
      },
    });

    // Fetch all condition branches and resolve condition_order with branch data
    const allBranches = await prisma.cap_condition_branches.findMany({
      where: { is_enabled: true },
      select: { code: true, name: true, options: true, is_required: true, default_option_key: true },
    });
    const branchMap = new Map(allBranches.map(b => [b.code, b]));

    // Resolve condition_order to include full branch data
    const resolvedTemplates = templates.map(t => {
      const orderCodes = Array.isArray(t.condition_order) ? t.condition_order : [];
      const condition_order = orderCodes
        .map(code => {
          const branch = branchMap.get(code);
          if (!branch) return null;
          return {
            code: branch.code,
            label: branch.name,
            is_required: branch.is_required,
            options: Array.isArray(branch.options) ? branch.options : [],
            default_key: branch.default_option_key,
          };
        })
        .filter(Boolean);
      return { ...t, condition_order };
    });

    res.json({ code: 0, data: cloneWithBigIntToString(resolvedTemplates) });
  } catch (e) {
    console.error('[listCapacityTemplates]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

/**
 * @deprecated Use evaluateRequest from capacity_assessment module directly.
 * This handler is kept for backward compatibility.
 */
async function evaluateCapacity(req, res) {
  const tenantId = getTenantId(req);
  const { templateCode, templateId, input } = req.body;
  try {
    const { evaluateRequest } = await import('../capacity_assessment/capacityAssessment.service.js');
    // For code-based lookup, don't pass tenantId to allow finding global templates
    // For ID-based lookup, pass tenantId for tenant-specific templates
    const lookupTenantId = templateId ? tenantId : null;

    // Clear the template cache to avoid stale null results from previous lookups
    const { invalidateCapacityConfigCache } = await import('../capacity_assessment/capacityAssessment.configCache.js');
    invalidateCapacityConfigCache();

    const result = await evaluateRequest({ templateCode, templateId, input, tenantId: lookupTenantId });
    res.json({ code: 0, data: cloneWithBigIntToString(result) });
  } catch (e) {
    console.error('[evaluateCapacity]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

/**
 * @deprecated Use evaluateRequest + project_delivery_phase_outputs upsert.
 * This handler is kept for backward compatibility.
 */
async function applyCapacityToDeploymentConfig(req, res) {
  const tenantId = getTenantId(req);
  const { snapshot_id, target_project_id, product_line_id } = req.body;
  try {
    const snapshot = await prisma.cap_saved_assessments.findUnique({
      where: { id: Number(snapshot_id), tenant_id: tenantId }
    });
    if (!snapshot) return res.status(404).json({ code: 404, message: 'Snapshot not found' });

    const result = snapshot.evaluate_result || {};

    const projectFilter = product_line_id
      ? `JSON_CONTAINS(p.product_line_ids, '"${product_line_id}"')`
      : '1=1';

    const projects = await prisma.$queryRawUnsafe(`
      SELECT p.id FROM sales_project p
      WHERE p.id = ${Number(target_project_id)}
        AND p.tenant_id = '${tenantId}'
        AND ${projectFilter}
    `);

    if (!projects || projects.length === 0) {
      return res.status(404).json({ code: 404, message: 'Project not found' });
    }

    await prisma.project_delivery_phase_outputs.upsert({
      where: {
        project_id_stage_output_key: {
          project_id: Number(target_project_id),
          stage: 'capacity',
          output_key: 'sizing_result'
        }
      },
      update: { content_json: result },
      create: {
        tenant_id: tenantId,
        project_id: Number(target_project_id),
        stage: 'capacity',
        output_key: 'sizing_result',
        content_json: result
      }
    });

    res.json({ code: 0, data: { applied: true, project_id: Number(target_project_id) } });
  } catch (e) {
    console.error('[applyCapacityToDeploymentConfig]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function getProjectList(req, res) {
  const tenantId = getTenantId(req);
  const { product_line_id } = req.query;
  try {
    const projectFilter = product_line_id
      ? `JSON_CONTAINS(p.product_line_ids, '"${product_line_id}"')`
      : '1=1';

    const projects = await prisma.$queryRawUnsafe(`
      SELECT
        p.id,
        p.name,
        pdp.current_stage,
        p.deployment_mode,
        cu.company_name as customer_name,
        cu.logo as customer_logo
      FROM sales_project p
      JOIN project_delivery_phase pdp ON p.id = pdp.project_id
      JOIN customers cu ON p.customer_id = cu.id
      WHERE p.tenant_id = '${tenantId}'
        AND pdp.tenant_id = '${tenantId}'
        AND ${projectFilter}
      ORDER BY pdp.current_stage, p.name
    `);

    res.json({ code: 0, data: projects });
  } catch (e) {
    console.error('[getProjectList]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

export {
  getDashboard, triggerStatsSync, getPendingItems,
  updateDeliveryStage, getLicenseList,
  getAcceptanceRecords, createAcceptanceRecord,
  getDeploymentTemplates, createDeploymentTemplate,
  updateDeploymentTemplate, duplicateDeploymentTemplate,
  listCapacityTemplates, evaluateCapacity,
  applyCapacityToDeploymentConfig,
  getProjectList
};
