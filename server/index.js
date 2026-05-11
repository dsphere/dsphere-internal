
// Server entry point
import './bootstrapEnv.js';
import { getTenantAesKey, hkdfDeriveSubKey } from './modules/tenant_keys/tenantKeyService.js';
import tenantPublicRoutes from './modules/tenants/tenant.routes.js';
import tenantSubscriptionRoutes from './modules/tenants/tenantSubscription.routes.js';
import billingRoutes from './modules/billing/billing.routes.js';
import alipayNotifyRoutes from './modules/billing/alipayNotify.routes.js';
import walletRoutes from './modules/wallet/wallet.routes.js';
import platformAdminRoutes from './modules/platform_admin/platformAdmin.routes.js';
import opPlatformAuthRoutes from './modules/operation_platform/opPlatformAuth.routes.js';
import {
    attachOpPlatformAuth,
    requireOpPlatformAdmin,
} from './modules/operation_platform/opPlatformAuth.middleware.js';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import metadataRoutes from './modules/metadata/metadata.routes.js';
import customerRoutes from './modules/customers/customer.routes.js';
import agencyRoutes from './modules/agencies/agency.routes.js';
import agencyContactRoutes from './modules/agencies/agencyContact.routes.js';
import contactRoutes from './modules/contacts/contact.routes.js';
import orderRoutes from './modules/orders/order.routes.js';
import quoteRoutes from './modules/quotes/quote.routes.js';
import projectRoutes from './modules/projects/project.routes.js';
import settingsRoutes from './modules/settings/settings.routes.js';
import memberRoutes from './modules/members/member.routes.js';
import roleRoutes from './modules/roles/role.routes.js';
import authRoutes from './routes/auth.js';
import setupRoutes from './routes/setup.js';
import feishuAuthRoutes from './routes/feishu-auth.js';
import teamRoutes from './modules/teams/team.routes.js';
import uploadRoutes from './routes/upload.js';
import auditRoutes from './modules/audit/audit.routes.js';
import productFeatureRoutes from './modules/product_features/productFeature.routes.js';
import priceRulesRoutes from './modules/price_rules/priceRule.routes.js';
import costRoutes from './modules/costs/cost.routes.js';
import aiConfigRoutes from './routes/ai_config.js';
import deepseekRoutes from './routes/ai_models/deepseek.js';
import chatgptRoutes from './routes/ai_models/chatgpt.js';
import tongyiRoutes from './routes/ai_models/tongyi.js';
import feishuRoutes from './modules/feishu/feishu.routes.js';
import feishuPublicRoutes from './modules/feishu/feishu.public.routes.js';
import doubaoRoutes from './routes/ai_models/doubao.js';

import aiChatRoutes from './routes/ai_chat.js';
import aiMemoryRoutes from './routes/ai_memory.js';
import llmGatewayRoutes from './modules/llm_gateway/llmGateway.routes.js';
import { initializeLLMGateway } from './modules/llm_gateway/index.js';
import todoRoutes from './modules/todos/todo.routes.js';
import expenseRoutes from './modules/expenses/expense.routes.js';
import invoiceRoutes from './modules/invoices/invoice.routes.js';
import expenseReportRoutes from './modules/expense_reports/expenseReport.routes.js';
import employeeLoanRoutes from './modules/finance_employee_loans/employeeLoan.routes.js';
import counterpartyEntitiesRoutes from './modules/counterparty_entities/counterpartyEntities.routes.js';
import ticketRoutes from './modules/tickets/ticket.routes.js';
import skillsRoutes from './skills/skills.routes.js';
import ticketCommentRoutes from './modules/tickets/ticketComment.routes.js';
import ticketAttachmentRoutes from './modules/tickets/ticketAttachment.routes.js';
import ticketRequirementRoutes from './modules/tickets/ticketRequirement.routes.js';
import crewDutyRoutes from './modules/crew_duty/crewDuty.routes.js';
import customerRequirementRoutes from './modules/customerRequirements/customerRequirement.routes.js';
import leaveRoutes from './modules/leave/leave.routes.js';
import rdProjectRoutes from './modules/rd_projects/rdProject.routes.js';
import recruitmentRoutes from './modules/recruitment/recruitment.routes.js';
import announcementRoutes from './modules/announcements/announcement.routes.js';
import announcementController from './modules/announcements/announcement.controller.js';
import emailRoutes from './modules/email/email.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import pushRoutes from './modules/push/push.routes.js';
import mobileActivityRoutes from './modules/mobile_activity/mobileActivity.routes.js';
import licenseRoutes from './modules/licenses/license.routes.js';
import logsRoutes from './routes/logs.js';
import parseInvoiceRoutes from './routes/parseInvoice.js';
import requirementRoutes from './modules/requirements/requirement.routes.js';
import reportRoutes from './modules/reports/report.routes.js';
import qaRoutes from './modules/qa/qa.routes.js';
import dspherecliHttpRoutes from './modules/dsphere_cli/http/dspherecli.http.routes.js';
import dspherecliOrchestratorRoutes from './modules/dsphere_cli/orchestrator/dspherecli.orchestrator.routes.js';
import hrRoutes from './modules/hr/hr.routes.js';
import hrSickLeaveActionRoutes from './modules/hr/hr.sickLeave.action.routes.js';
import hrOkrRoutes from './modules/hr/hr.okr.routes.js';
import hrmRoutes from './modules/hrm/hrm.routes.js';
import customerqaRoutes from './modules/knowledge/customerqa.routes.js';
import approvalCenterRoutes from './modules/approval_center/approvalCenter.routes.js';
import productManualRoutes from './modules/product_manual/productManual.routes.js';
import automationRoutes from './routes/automation.js';
import usageRoutes from './modules/usage/usage.routes.js';
import skillMarketplaceRoutes from './modules/skill_marketplace/skillMarketplace.routes.js';
import { getCustomerDirectory } from './modules/customers/customer.controller.js';
import prodIssueAutomationRoutes from './modules/prod_issue_automation/prodIssueAutomation.routes.js';
import searchRoutes from './modules/search/search.routes.js';
import recentItemsRoutes from './modules/recent_items/recentItems.routes.js';
import myworkRoutes from './modules/mywork/mywork.routes.js';
import savedViewsRoutes from './modules/saved_views/savedViews.routes.js';
import traceabilityRoutes from './modules/traceability/traceability.routes.js';

import http from 'http';

import { startCronJobs } from './cronJobs.js';
import { bootstrapSystemTimezone } from './utils/systemTimezone.js';
import { startRecruitmentMailMonitor } from './modules/recruitment/recruitment.service.js';
import { startCustomerRegistrationMonitor } from './services/customerRegistrationMonitor.js';
import pool from './db.js';
import { requestLogger, createLogger, overrideConsole } from './utils/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import {
  requireApiPermission,
  requireCustomersApiForContactsRouter,
  requireAuthenticatedActor,
  allowAutomationSecretOrApiPermission,
} from './middleware/pageAccess.js';
import { attachDspherecliWebSocketServer } from './modules/dsphere_cli/realtime/dspherecli.ws.js';
import { wsHub, authenticateUpgrade as authenticateDsphereOrchestratorUpgrade } from './modules/dsphere_cli/orchestrator/dspherecli.orchestrator.ws.js';
import { attachAuthHeadersFromSessionCookie } from './middleware/sessionAuth.js';
import { decodeIdentityHeadersAfterSession } from './middleware/decodeIdentityHeadersAfterSession.js';
import { attachActorAuth } from './middleware/actorContext.js';
import { resolveTenantFromHost } from './middleware/resolveTenantFromHost.js';
import { requireTenantContext } from './middleware/requireTenantContext.js';

// Check if system needs initialization (no users exist)
async function checkNeedsInitialization() {
  try {
    const [rows] = await pool.query('SELECT COUNT(*) as count FROM users');
    return rows[0].count === 0;
  } catch (err) {
    // If table doesn't exist, system needs initialization
    if (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ER_BAD_TABLE_ERROR') {
      return true;
    }
    return false; // On other errors, assume initialized to not block existing systems
  }
}

// Override console methods to ensure all logs are captured in files
overrideConsole();

const logger = createLogger('SERVER');

function warnIfCriticalSecretsAreMissing() {
  const warnings = [];

  const keyShardPepper = String(process.env.KEY_SHARD_PEPPER || '').trim();
  if (!keyShardPepper) {
    warnings.push(
      'KEY_SHARD_PEPPER is not set. Per-tenant signing keys cannot be derived. ' +
      'Set a 64 hex character (32-byte) value: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  } else if (keyShardPepper.length !== 64 || !/^[0-9a-fA-F]+$/.test(keyShardPepper)) {
    warnings.push(
      'KEY_SHARD_PEPPER is invalid. Must be exactly 64 hex characters (32 bytes).'
    );
  }

  const sessionSecret = String(
    process.env.AUTH_SESSION_SECRET
    || process.env.SESSION_SECRET
    || process.env.JWT_SECRET
    || ''
  ).trim();
  if (!sessionSecret) {
    warnings.push(
      'AUTH_SESSION_SECRET is not set. Required for pre-tenant flows (tenant selection) and CLI OAuth. ' +
      'Generate with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }

  const opPlatformSecret = String(process.env.OP_PLATFORM_SESSION_SECRET || '').trim();
  if (!opPlatformSecret) {
    warnings.push(
      'OP_PLATFORM_SESSION_SECRET is not set. Operation platform sessions will not work. ' +
      'Generate with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }

  if (warnings.length > 0) {
    logger.warn('[Startup] Missing or invalid secrets configuration:');
    for (const warning of warnings) {
      logger.warn(`  - ${warning}`);
    }
  }
}

const app = express();
const PORT = process.env.PORT || 8443;
const HRM_ENABLED = String(process.env.HRM_ENABLED || 'true').toLowerCase() !== 'false';

initializeLLMGateway();

if (process.env.NODE_ENV !== 'test') {
  warnIfCriticalSecretsAreMissing();
}

// CORS configuration - use ALLOWED_ORIGINS env var (comma-separated list) in production
// In development, defaults to localhost:5173 (Vite) and localhost:3000
const getAllowedOrigins = () => {
  if (process.env.ALLOWED_ORIGINS) {
    return process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim());
  }
  // Development defaults
  if (process.env.NODE_ENV !== 'production') {
    return ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173', 'http://127.0.0.1:3000'];
  }
  // Production default - must set ALLOWED_ORIGINS
  return [];
};

const corsOptions = {
  origin: getAllowedOrigins(),
  credentials: true,
  exposedHeaders: ['X-Capacity-Config-Version'],
};

if (process.env.NODE_ENV === 'production' && getAllowedOrigins().length === 0) {
  console.error('[CORS] ERROR: ALLOWED_ORIGINS environment variable is required in production');
}

app.use(cors(corsOptions));
// Increased limit to 50mb to handle rich text content and base64 images
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Middleware to decode headers
app.use((req, res, next) => {
  if (req.headers['x-user-name']) {
    try {
      req.headers['x-user-name'] = decodeURIComponent(req.headers['x-user-name']);
    } catch {
      // ignore
    }
  }
  if (req.headers['x-user-role']) {
    try {
      req.headers['x-user-role'] = decodeURIComponent(req.headers['x-user-role']);
    } catch {
      // ignore
    }
  }
  next();
});
app.use(attachAuthHeadersFromSessionCookie);
app.use(decodeIdentityHeadersAfterSession);
app.use(resolveTenantFromHost);
app.use(attachActorAuth);

// Request logging middleware
app.use(requestLogger);



const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = __dirname; // Current dir is server/

// Uploads directory path - served via authenticated /api/files/* endpoint only
const uploadsPath = path.join(rootDir, '../uploads');
// Ensure uploads directory exists
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}
// NOTE: Anonymous static file serving for /uploads has been removed for security.
// All file access must go through /api/files/* which requires authentication.

// Setup Wizard - only accessible when system is uninitialized
app.get('/setup', async (req, res) => {
  const needsInit = await checkNeedsInitialization();
  if (!needsInit) {
    // Already initialized, redirect to login
    return res.redirect('/admin/login');
  }
  // Serve setup page for uninitialized state
  // The frontend will be served, but we signal the needs-init state
  res.redirect('/admin/setup');
});

// Public file read (no requireApiPermission): relies on path under ../uploads only; see document-prd/modules/access-control/inventory.md §3.
app.get('/api/files/*', requireAuthenticatedActor, requireTenantContext, (req, res) => {
  try {
    const filePath = req.params[0]; // Everything after /api/files/
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    if (!String(filePath || '').replace(/\\/g, '/').startsWith(`${tenantId}/`)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const fullPath = path.join(uploadsPath, filePath);

    console.log('[File Serve] Request:', filePath);
    console.log('[File Serve] Full path:', fullPath);
    console.log('[File Serve] Uploads dir:', uploadsPath);

    // Security check: prevent directory traversal
    const normalizedPath = path.normalize(fullPath);
    const normalizedUploadsDir = path.normalize(uploadsPath);

    if (!normalizedPath.startsWith(normalizedUploadsDir)) {
      console.log('[File Serve] Access denied - path outside uploads dir');
      return res.status(403).json({ error: 'Access denied' });
    }

    // Check if file exists
    if (!fs.existsSync(normalizedPath)) {
      console.log('[File Serve] File not found:', normalizedPath);
      return res.status(404).json({ error: 'File not found' });
    }

    console.log('[File Serve] File found, serving:', normalizedPath);

    // Get file extension to set proper Content-Type
    const ext = path.extname(normalizedPath).toLowerCase();
    const contentTypeMap = {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml'
    };

    // Set Content-Type header
    if (contentTypeMap[ext]) {
      res.setHeader('Content-Type', contentTypeMap[ext]);
    }

    // Set Content-Disposition to 'inline' to display in browser instead of download
    const filename = path.basename(normalizedPath);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(filename)}"`);

    // Send the file
    res.sendFile(normalizedPath);
  } catch (error) {
    console.error('Error serving file:', error);
    res.status(500).json({ error: 'Failed to serve file' });
  }
});


// Mount Routes
//
// Tenant-exempt `/api/*` allowlist (intentional):
// - `/api/auth`                 : public/session bootstrap and login flows
// - `/api/public/tenants`       : tenant discovery and public tenant metadata
// - `/api/operation-platform-auth` : operation-platform auth bootstrap
// - `/api/platform-admin`       : operation-platform admin surface (separate auth domain)
// - `/api/feishu-auth`          : third-party auth callback/bootstrap
// - `/api/billing/alipay/*`     : Alipay notify (no session; see alipayNotify.routes.js)
//
// Metadata only — do NOT wrap all of `/api` with `requireTenantContext` here: that runs before
// `/api/auth/*` and `/api/public/tenants/*` and returns 403 when no tenant cookie exists yet.
// Tenant is enforced on the metadata routes that need it (see `metadata.routes.js`).
app.use('/api', metadataRoutes);
// Directory APIs are intentionally global (no page ACL gate).
app.get('/api/customers/directory', requireApiPermission('CUSTOMERS'), requireTenantContext, getCustomerDirectory);
app.use(
  '/api/customers',
  requireApiPermission('CUSTOMERS'),
  requireTenantContext,
  customerRoutes
);
app.use('/api/agencies', requireApiPermission('AGENCY'), requireTenantContext, agencyRoutes);
app.use('/api/agency-contacts', requireApiPermission('AGENCY'), requireTenantContext, agencyContactRoutes);
app.use('/api/contacts', requireCustomersApiForContactsRouter, requireTenantContext, contactRoutes);
app.use('/api/orders', requireApiPermission('ORDERS'), requireTenantContext, orderRoutes);
app.use('/api/quotes', requireApiPermission('QUOTES'), requireTenantContext, quoteRoutes);
app.use('/api/projects', requireApiPermission('PROJECTS'), requireTenantContext, projectRoutes);
app.use('/api/settings', requireApiPermission('SETTINGS'), requireTenantContext, settingsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/setup', setupRoutes);
app.use('/api/public/tenants', tenantPublicRoutes);
app.use('/api/subscription', requireAuthenticatedActor, requireTenantContext, tenantSubscriptionRoutes);
// Alipay server-side notify (no cookie); must NOT sit behind requireAuthenticatedActor
app.use('/api/billing/alipay', alipayNotifyRoutes);
app.use('/api/billing', requireAuthenticatedActor, requireTenantContext, billingRoutes);
app.use('/api/wallet', requireApiPermission('SETTINGS'), requireTenantContext, walletRoutes);
// Operation platform auth routes (public — no session guard)
app.use('/api/operation-platform-auth', opPlatformAuthRoutes);
// Platform admin routes now guarded by independent op-platform session
app.use('/api/platform-admin', attachOpPlatformAuth, requireOpPlatformAdmin, platformAdminRoutes);
app.use('/api/feishu-auth', feishuAuthRoutes);
app.use('/api/members', requireApiPermission('MEMBERS'), requireTenantContext, memberRoutes);
app.use('/api/roles', requireApiPermission('MEMBERS'), requireTenantContext, roleRoutes);
app.use('/api/teams', requireApiPermission('MEMBERS'), requireTenantContext, teamRoutes);
app.use('/api', requireTenantContext, approvalCenterRoutes);
// Leave routes mount at the end of `/api` (see below) so `requireApiPermission('HR')` applies only to leave traffic, not to every earlier `/api/*` handler (e.g. dsphere-cli, parse-invoice).
app.use('/api/upload', requireTenantContext, uploadRoutes);
app.use('/api/audit', requireApiPermission('AUDIT'), requireTenantContext, auditRoutes);
app.use('/api/product-features', requireApiPermission(['PRODUCT_ROADMAP', 'QUOTES']), requireTenantContext, productFeatureRoutes);
app.use('/api/feishu', feishuPublicRoutes);
app.use('/api/feishu', requireAuthenticatedActor, requireApiPermission('FEISHU'), requireTenantContext, feishuRoutes);
app.use('/api/price-rules', requireApiPermission('QUOTES'), requireTenantContext, priceRulesRoutes);
app.use(
  '/api/costs',
  requireApiPermission('COSTS'),
  requireTenantContext,
  costRoutes
);
app.use('/api/ai-config', requireApiPermission('SETTINGS'), requireTenantContext, aiConfigRoutes);
app.use('/api/ai/deepseek', requireAuthenticatedActor, requireTenantContext, deepseekRoutes);
app.use('/api/ai/chatgpt', requireAuthenticatedActor, requireTenantContext, chatgptRoutes);
app.use('/api/ai/tongyi', requireAuthenticatedActor, requireTenantContext, tongyiRoutes);
app.use('/api/ai/doubao', requireAuthenticatedActor, requireTenantContext, doubaoRoutes);
app.use('/api/ai', requireApiPermission('AI_CHAT'), requireTenantContext, aiChatRoutes);
app.use('/api/ai/memory', requireApiPermission('AI_CHAT'), requireTenantContext, aiMemoryRoutes);
app.use('/api/llm-gateway', requireAuthenticatedActor, requireTenantContext, llmGatewayRoutes);
app.use('/api/todos', requireApiPermission('TASKS'), requireTenantContext, todoRoutes);
app.use('/api/expenses', requireApiPermission('EXPENSE_CLAIM'), requireTenantContext, expenseRoutes);
app.use('/api/invoices', requireApiPermission('EXPENSE_CLAIM'), requireTenantContext, invoiceRoutes);
app.use('/api/expense-reports', requireApiPermission('EXPENSE_CLAIM'), requireTenantContext, expenseReportRoutes);
app.use(
  '/api/finance/employee-loans',
  requireTenantContext,
  employeeLoanRoutes
);
app.use(
    '/api/counterparty-entities',
    requireApiPermission(['EXPENSE_CLAIM', 'COUNTERPARTY']),
    requireTenantContext,
    counterpartyEntitiesRoutes
);
app.use('/api/tickets', requireApiPermission('TICKETS'), requireTenantContext, ticketRoutes);
if (process.env.SKILLS_GATEWAY_ENABLED !== 'false') {
  app.use('/api/skills', requireApiPermission('TICKETS'), requireTenantContext, skillsRoutes);
}
app.use('/api/ticket-comments', requireApiPermission('TICKETS'), requireTenantContext, ticketCommentRoutes);
app.use('/api/ticket-attachments', requireApiPermission('TICKETS'), requireTenantContext, ticketAttachmentRoutes);
app.use('/api/ticket-requirements', requireApiPermission('TICKETS'), requireTenantContext, ticketRequirementRoutes); // Legacy - deprecated
app.use('/api/crew-duty', requireApiPermission('TICKETS'), requireTenantContext, crewDutyRoutes);
app.use('/api/customer-requirements', requireApiPermission('TICKETS'), requireTenantContext, customerRequirementRoutes);
app.use('/api/recruitment', requireApiPermission('RECRUITMENT'), requireTenantContext, recruitmentRoutes);
app.get('/api/announcements/active', requireAuthenticatedActor, requireTenantContext, (req, res) => announcementController.getActive(req, res));
app.use('/api/announcements', requireApiPermission('ANNOUNCEMENTS'), requireTenantContext, announcementRoutes);
app.use('/api/license', requireApiPermission('LICENSE'), requireTenantContext, licenseRoutes);
app.use('/api/email', requireApiPermission(['EMAIL', 'SETTINGS', 'EXPENSE_CLAIM']), requireTenantContext, emailRoutes);
app.use('/api/notifications', requireAuthenticatedActor, requireTenantContext, notificationRoutes);
app.use('/api/push', requireAuthenticatedActor, requireTenantContext, pushRoutes);
app.use('/api/mobile', requireAuthenticatedActor, requireTenantContext, mobileActivityRoutes);
app.use('/api/logs', requireAuthenticatedActor, requireTenantContext, logsRoutes);
// parse-invoice only (do not gate all of /api — would block POST /api/usage/events etc.)
app.use('/api', requireTenantContext, parseInvoiceRoutes);
import ossProxyRoutes from './routes/oss_proxy.js';

import productRoadmapRoutes from './modules/product_roadmaps/productRoadmap.routes.js';
import productLineRoutes from './modules/product_roadmaps/productLine.routes.js';
import releaseHistoryRoutes from './modules/release_history/releaseHistory.routes.js';
import deployRoutes from './modules/iteration_deploy/iterationDeploy.routes.js';
import brainstormRoutes from './modules/brainstorm/brainstorm.routes.js';
import prdDocumentRoutes from './modules/requirements/prdDocument.routes.js';
import quotationConfigRoutes from './modules/quotations/quotationConfig.routes.js';
import quotationRoutes from './modules/quotations/quotation.routes.js';
import capacityAssessmentRoutes from './modules/capacity_assessment/capacityAssessment.routes.js';
import serviceImageRoutes from './modules/delivery_assets/serviceImage.routes.js';
import clientPackageRoutes from './modules/delivery_assets/clientPackage.routes.js';
import codeBranchRoutes from './modules/delivery_assets/codeBranch.routes.js';
import deployConfigRoutes from './modules/delivery_assets/deployConfig.routes.js';
import deliveryCenterRoutes from './modules/delivery_center/deliveryCenter.routes.js';

const requireRdProjectsAccess = requireApiPermission('RD_PROJECTS');
const requireRdProjectsOrProfileAccess = requireApiPermission(['RD_PROJECTS', 'PROFILE']);
app.use('/api', (req, res, next) => {
  if (
    req.path.startsWith('/rd-projects') ||
    req.path.startsWith('/rd-tasks') ||
    req.path.startsWith('/rd-code-reviews') ||
    req.path.startsWith('/product-iterations')
  ) {
    return requireTenantContext(req, res, () => {
      if (
        req.path === '/rd-projects/my-active-count' ||
        req.path.startsWith('/rd-tasks/my')
      ) {
        return requireRdProjectsOrProfileAccess(req, res, next);
      }
      return requireRdProjectsAccess(req, res, next);
    });
  }
  return next();
}, rdProjectRoutes); // Mounts /rd-projects and /rd-tasks
app.use('/api/oss', requireAuthenticatedActor, requireTenantContext, ossProxyRoutes);

// NOTE: /api/config/encryption-key is disabled by default for security.
// Enable via ENABLE_CLIENT_FILE_ENCRYPTION=true only if client-side encryption is required.
// WARNING: This exposes file encryption keys to authenticated clients. Consider server-side encryption instead.
const ENABLE_CLIENT_FILE_ENCRYPTION = process.env.ENABLE_CLIENT_FILE_ENCRYPTION === 'true';

if (ENABLE_CLIENT_FILE_ENCRYPTION) {
  console.warn('[SECURITY WARNING] Client file encryption key endpoint is enabled. This exposes encryption keys to clients.');
  app.get('/api/config/encryption-key', requireAuthenticatedActor, requireTenantContext, async (req, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    try {
      const masterKey = await getTenantAesKey(tenantId);
      const fileKey = hkdfDeriveSubKey(masterKey, 'file-encryption-v1');
      return res.json({ key: fileKey.toString('hex') });
    } catch (err) {
      console.error('[encryption-key] Failed to derive tenant key:', err.message);
      return res.status(500).json({ error: 'Failed to derive tenant encryption key' });
    }
  });
}

app.use('/api/product-roadmaps', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, productRoadmapRoutes);
app.use('/api/product-lines', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, productLineRoutes);
app.use('/api/product-requirements', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, requirementRoutes);
app.use('/api/prd-documents', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, prdDocumentRoutes);
app.use('/api/release-history', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, releaseHistoryRoutes);
app.use('/api/deploy', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, deployRoutes);
app.use('/api/brainstorm', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, brainstormRoutes);
app.use('/api/reports', requireApiPermission('DASHBOARD'), requireTenantContext, reportRoutes);
app.use('/api/hr/okr', requireAuthenticatedActor, requireTenantContext, hrOkrRoutes);
app.use('/api/hr/sick-leave', requireAuthenticatedActor, requireTenantContext, hrSickLeaveActionRoutes);
app.use('/api/hr', requireApiPermission('HR'), requireTenantContext, hrRoutes);
app.use('/api/qa', requireApiPermission(['QA', 'PRODUCT_ROADMAP']), requireTenantContext, qaRoutes);
app.use('/api', requireTenantContext, dspherecliHttpRoutes);
app.use('/api', requireTenantContext, dspherecliOrchestratorRoutes);
if (HRM_ENABLED) {
  app.use('/api/hrm', requireApiPermission('HR'), requireTenantContext, hrmRoutes);
}
app.use('/api/knowledge', requireApiPermission('KNOWLEDGE'), requireTenantContext, customerqaRoutes);
app.use('/api/quotation-config', requireApiPermission('QUOTES'), requireTenantContext, quotationConfigRoutes);
app.use('/api/quotations', requireApiPermission('QUOTES'), requireTenantContext, quotationRoutes);
app.use('/api/capacity-assessment', requireAuthenticatedActor, requireTenantContext, capacityAssessmentRoutes);
app.use('/api/delivery-center', requireAuthenticatedActor, requireTenantContext, deliveryCenterRoutes);
app.use('/api/service-images', requireApiPermission('DELIVERY_ASSETS'), requireTenantContext, serviceImageRoutes);
app.use('/api/client-packages', requireApiPermission('DELIVERY_ASSETS'), requireTenantContext, clientPackageRoutes);
app.use('/api/code-branches', requireApiPermission('DELIVERY_ASSETS'), requireTenantContext, codeBranchRoutes);
app.use('/api/deployment-configs', requireApiPermission('DELIVERY_ASSETS'), requireTenantContext, deployConfigRoutes);
app.use('/api/product-manuals', requireApiPermission('PRODUCT_ROADMAP'), requireTenantContext, productManualRoutes);
app.use('/api/automation', allowAutomationSecretOrApiPermission, requireTenantContext, automationRoutes);
// POST /api/usage/events: authenticated user (session or x-user-id). Other usage routes: AUDIT (grouped with /api/audit in catalog).
app.use(
  '/api/usage',
  requireTenantContext,
  (req, res, next) => {
    if (req.method === 'POST' && req.path === '/events') {
      return requireAuthenticatedActor(req, res, next);
    }
    return requireApiPermission('AUDIT')(req, res, next);
  },
  usageRoutes
);
app.use('/api/skill-marketplace', requireApiPermission('SKILL_MARKETPLACE'), requireTenantContext, skillMarketplaceRoutes);
app.use(
  '/api/prod-issue-automation',
  requireApiPermission('PROD_ISSUE_AUTOMATION'),
  requireTenantContext,
  prodIssueAutomationRoutes
);

app.use('/api/search', requireAuthenticatedActor, requireTenantContext, searchRoutes);
app.use('/api/me/recent-items', requireAuthenticatedActor, requireTenantContext, recentItemsRoutes);
app.use('/api/me/work', requireAuthenticatedActor, requireTenantContext, myworkRoutes);
app.use('/api/me/saved-views', requireAuthenticatedActor, requireTenantContext, savedViewsRoutes);
app.use('/api/traceability', requireAuthenticatedActor, requireTenantContext, traceabilityRoutes);

import agenticWorkspaceRoutes from './modules/agentic_workspace/agenticWorkspace.routes.js';
app.use('/api/agentic-workspaces', requireAuthenticatedActor, requireTenantContext, agenticWorkspaceRoutes);

// HR leave/calendar APIs: mount last among broad `/api` routers so HR gate is not applied to unrelated paths (HR is enforced inside `leave.routes.js`).
app.use('/api', requireTenantContext, leaveRoutes);

// MCP HTTP remote access (reads mcp_enabled from system_settings per request)
try {
  const { createMcpRouter } = await import('./mcp/httpTransport.js');
  const { getSystemSettings } = await import('./modules/settings/settings.service.js');
  app.use('/mcp', createMcpRouter(getSystemSettings));
  console.log('[MCP] HTTP transport route mounted at /mcp (activation controlled by Settings → MCP)');
} catch (e) {
  console.warn('[MCP] HTTP transport not available:', e?.message || e);
}

// Global 404 Handler for API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
});

// Global Error Handler
app.use(errorHandler);

// Serve static files in non-development environments
if (process.env.NODE_ENV !== 'development') {
  const clientDistPath = path.join(rootDir, 'public');

  if (fs.existsSync(clientDistPath)) {
    console.log(`Serving static files from ${clientDistPath}`);
    app.use(express.static(clientDistPath));

    // SPA catch-all handler
    app.get('*', (req, res) => {
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }
}


// Start Scheduler & background monitors — each isolated so failures never block HTTP boot
if (process.env.NODE_ENV !== 'test') {
  (async () => {
    try {
      await bootstrapSystemTimezone();
      await startCronJobs();
    } catch (e) {
      logger.warn('[Startup] startCronJobs failed (continuing)', { error: e?.message || String(e) });
    }

    try {
      const { getSettingsForBackgroundJobs } = await import('./modules/recruitment/recruitment.settings.js');
      const settings = await getSettingsForBackgroundJobs();
      if (settings.mail_monitor_enabled) {
        console.log('[Startup] Recruitment mail monitor is enabled, starting...');
        startRecruitmentMailMonitor();
      } else {
        console.log('[Startup] Recruitment mail monitor is disabled.');
      }
    } catch (e) {
      logger.warn('[Startup] Recruitment mail monitor skipped (continuing)', { error: e?.message || String(e) });
    }

    try {
      await startCustomerRegistrationMonitor();
    } catch (e) {
      logger.warn('[Startup] Customer registration monitor skipped (continuing)', { error: e?.message || String(e) });
    }
  })();
}

export { app };

// Start server (DB schema: use \`npm run migrate\` / Knex migrations)
if (process.env.NODE_ENV !== 'test') {
  (async () => {
    const findAvailablePort = async (startPort) => {
      const isPortAvailable = (port) => {
        return new Promise((resolve) => {
          const server = net.createServer();
          server.once('error', () => resolve(false));
          server.once('listening', () => {
            server.close(() => resolve(true));
          });
          server.listen(port);
        });
      };

      let port = startPort;
      while (!(await isPortAvailable(port))) {
        port++;
      }
      return port;
    };

    const availablePort = await findAvailablePort(parseInt(PORT, 10));

    if (availablePort !== parseInt(PORT, 10)) {
      logger.info(`Port ${PORT} is in use, switching to available port ${availablePort}`, { requestedPort: PORT, availablePort });
    }

    const httpServer = http.createServer(app);
    const dspherecliWss = attachDspherecliWebSocketServer({ httpServer });
    wsHub.attach(httpServer);

    // FU-T5H-05: central upgrade dispatcher. Both wss instances are now in
    // `noServer` mode so neither registers its own httpServer 'upgrade'
    // listener. We route by pathname here so only the matching wss touches
    // the socket — the previous `{ server, path }` form caused the
    // non-matching wss to write `HTTP/1.1 400 Bad Request` onto the same
    // TCP socket the matching wss had already responded `101 Switching
    // Protocols` on, producing `RangeError: Invalid WebSocket frame: RSV1
    // must be clear` on the cli receiver. Auth that previously ran inside
    // the orchestrator wss `verifyClient` runs here before handleUpgrade so
    // unauth requests are rejected at HTTP level (cleanly, before 101).
    httpServer.on('upgrade', (req, socket, head) => {
        let pathname;
        try {
            pathname = new URL(req.url, 'http://localhost').pathname;
        } catch {
            socket.destroy();
            return;
        }
        if (pathname === '/ws/dsphere-cli') {
            dspherecliWss.handleUpgrade(req, socket, head, (ws) => {
                dspherecliWss.emit('connection', ws, req);
            });
            return;
        }
        if (pathname === '/ws/dsphere') {
            (async () => {
                let auth;
                try {
                    auth = await authenticateDsphereOrchestratorUpgrade(req);
                } catch {
                    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
                    socket.destroy();
                    return;
                }
                req.dsphereAuth = auth;
                wsHub.wss.handleUpgrade(req, socket, head, (ws) => {
                    wsHub.wss.emit('connection', ws, req);
                });
            })();
            return;
        }
        // Unknown ws path: reject cleanly so the next listener (if any) sees
        // a closed socket and to avoid leaking half-open connections.
        socket.destroy();
    });

    httpServer.listen(availablePort, async () => {
        logger.info(`Server started successfully`, {
          port: availablePort,
          environment: process.env.NODE_ENV || 'development',
          nodeVersion: process.version
        });

        try {
          const { warmGlobalEncryptionKeyCache } = await import('./encryption.js');
          await warmGlobalEncryptionKeyCache();
          logger.info('[Startup] Global app encryption key cache warmed');
        } catch {
          logger.warn('[Startup] Global encryption key warm failed (encryptSync may fail until retry)', {
            error: e?.message || String(e)
          });
        }

        // 飞书：从数据库加载配置并初始化客户端，再启动长连接 — 需可解析的 system_settings 租户；无租户时跳过
        let feishuHasTenant = false;
        try {
          const envTenantId = (process.env.DEFAULT_TENANT_ID || process.env.SEED_TENANT_ID || '').trim();
          if (envTenantId) {
            feishuHasTenant = true;
          } else {
            const { default: prisma } = await import('./utils/prisma.js');
            const firstTenant = await prisma.tenants?.findFirst({ select: { id: true } });
            feishuHasTenant = !!firstTenant?.id;
          }
        } catch {
          feishuHasTenant = false;
        }
        try {
          if (!feishuHasTenant) {
            logger.info('[Startup] No tenant for system_settings — skipping Feishu DB config and long connection');
          } else {
            const { getRawConfig } = await import('./modules/feishu/feishu.config.service.js');
            const feishuClient = (await import('./modules/feishu/feishu.client.js')).default;
            const config = await getRawConfig();
            if (config.feishu_app_id && config.feishu_app_secret) {
              try {
                await feishuClient.reinitialize(config);
              } catch (err) {
                logger.warn('[Startup] Feishu client reinitialize failed (continuing)', {
                  error: err?.message || String(err)
                });
              }
            }

            try {
              const { startFeishuLongConnection } = await import('./modules/feishu/feishu.ws-client.js');
              await startFeishuLongConnection();
            } catch {
              logger.warn('[Startup] Feishu long connection failed (continuing)', {
                error: e?.message || String(e)
              });
            }
          }
        } catch {
          logger.warn('[Startup] Feishu startup block failed (continuing)', {
            error: e?.message || String(e)
          });
        }

        // Skill Marketplace: seed top skills if empty and auto-seed enabled
        try {
          const { runStartupSeedIfNeeded } = await import('./modules/skill_marketplace/marketSync.service.js');
          void runStartupSeedIfNeeded();
        } catch {
          logger.warn('[Startup] Skill marketplace seed failed (continuing)', {
            error: e?.message || String(e)
          });
        }
      });

      // Graceful shutdown
      const shutdown = () => {
        logger.info('Shutting down gracefully...');
        pool.end();
        process.exit(0);
      };

      process.on('SIGTERM', () => {
        logger.info('SIGTERM received');
        shutdown();
      });

      process.on('SIGINT', () => {
        logger.info('SIGINT received');
        shutdown();
      });

      // Global error handlers：所有异常必须上报到系统日志后再退出/记录
      process.on('uncaughtException', (error) => {
        logger.error('Uncaught Exception', error);
        import('./modules/prod_issue_automation/prodIssueAutomation.service.js')
          .then((m) => m.captureCronError(error, { path: '[process]uncaughtException' }))
          .catch(() => {})
          .finally(() => {
            setTimeout(() => process.exit(1), 2000);
          });
      });

      process.on('unhandledRejection', (reason, promise) => {
        const err = reason instanceof Error ? reason : new Error(String(reason));
        logger.error('Unhandled Promise Rejection', err, { promise: String(promise) });
        import('./modules/prod_issue_automation/prodIssueAutomation.service.js')
          .then((m) => m.captureCronError(err, { path: '[process]unhandledRejection' }))
          .catch(() => {});
      });
  })();
}
