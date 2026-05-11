import prisma from '../../utils/prisma.js';
import { requireTenantId, tenantWhere } from '../../utils/tenantScope.js';

async function expenseClaimBelongsToTenant(claimId, tenantId) {
  const tw = tenantWhere(requireTenantId(tenantId, 'expenseClaimBelongsToTenant'));
  const rows = await prisma.$queryRawUnsafe(
    `SELECT 1 AS ok FROM expense_claims WHERE id = ? AND ${tw.whereClause}`,
    parseInt(claimId, 10),
    ...tw.params
  );
  return Boolean(rows?.length);
}

import { logAction } from '../../auditService.js';
import { signUrl } from '../../utils/ossClient.js';
import { getInvoiceParsingModel, callAiModelForJson } from '../../utils/aiModelHelper.js';
import { settlePlatformAiUsageIfNeeded } from '../wallet/walletBilling.service.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const computeDaysInStage = (stageStartAt) => {
  if (!stageStartAt) return 0;
  const start = new Date(stageStartAt);
  if (Number.isNaN(start.getTime())) return 0;
  const diff = Date.now() - start.getTime();
  if (diff <= 0) return 0;
  return Math.floor(diff / MS_PER_DAY);
};

const assertClaimPayloadForCreate = (data = {}) => {
  const dateValue = String(data.date || '').trim();
  const categoryValue = String(data.category || '').trim();
  const amountValue = Number(data.amount);

  if (!dateValue) {
    throw new Error('Validation failed: date is required');
  }
  if (Number.isNaN(new Date(dateValue).getTime())) {
    throw new Error('Validation failed: date is invalid');
  }
  if (!categoryValue) {
    throw new Error('Validation failed: category is required');
  }
  if (!Number.isFinite(amountValue) || amountValue <= 0) {
    throw new Error('Validation failed: amount must be greater than 0');
  }
};

const assertClaimPayloadForUpdate = (data = {}) => {
  if (Object.prototype.hasOwnProperty.call(data, 'date')) {
    const dateValue = String(data.date || '').trim();
    if (!dateValue) throw new Error('Validation failed: date is required');
    if (Number.isNaN(new Date(dateValue).getTime())) {
      throw new Error('Validation failed: date is invalid');
    }
  }
  if (Object.prototype.hasOwnProperty.call(data, 'category')) {
    const categoryValue = String(data.category || '').trim();
    if (!categoryValue) throw new Error('Validation failed: category is required');
  }
  if (Object.prototype.hasOwnProperty.call(data, 'amount')) {
    const amountValue = Number(data.amount);
    if (!Number.isFinite(amountValue) || amountValue <= 0) {
      throw new Error('Validation failed: amount must be greater than 0');
    }
  }
};

// --- Claims ---

/**
 * Get all claims, optionally filtered by userId and status
 * @param {string|null} userId 
 * @param {string|null} userRole 
 * @param {string|null} status 
 * @returns {Promise<Array>}
 */
export const getClaims = async (userId, userRole, status, options = {}, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'getClaims');
  const {
    page = 1,
    limit = 20,
    search = ''
  } = options;

  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
  const offset = (safePage - 1) * safeLimit;
  const where = {
    report_id: null
  };

  const tw = tenantWhere(tid);
  const idRows = await prisma.$queryRawUnsafe(`SELECT id FROM expense_claims WHERE ${tw.whereClause}`, ...tw.params);
  const scopedIds = idRows
    .map((r) => Number(r.id))
    .filter((id) => Number.isSafeInteger(id));
  if (scopedIds.length === 0) {
    return {
      data: [],
      pagination: {
        total: 0,
        page: safePage,
        limit: safeLimit,
        totalPages: 1
      }
    };
  }
  where.id = { in: scopedIds };

  if (userId) {
    where.user_id = parseInt(userId);
  }

  if (status) {
    where.status = status;
  }

  if (search) {
    where.OR = [
      { description: { contains: search } },
      { category: { contains: search } },
      { subcategory: { contains: search } },
      { city: { contains: search } },
      { users: { name: { contains: search } } }
    ];
  }

  const [claims, total] = await Promise.all([
    prisma.expense_claims.findMany({
      where: { tenant_id: tid, ...where },
      include: {
        users: {
          select: { name: true }
        },
        expense_reports: {
          select: { status: true }
        }
      },
      orderBy: {
        created_at: 'desc'
      },
      skip: offset,
      take: safeLimit
    }),
    prisma.expense_claims.count({ where: { tenant_id: tid, ...where } })
  ]);

  const items = await Promise.all(claims.map(async (claim) => {
    const rawAttachments = Array.isArray(claim.attachments) ? claim.attachments : [];
    const attachments = await Promise.all(rawAttachments.map(async (att) => {
      if (!att || typeof att !== 'object') return att;

      const currentUrl = String(att.url || att.ossUrl || att.file_url || att.fileUrl || '').trim();
      const hasSignature = currentUrl.includes('OSSAccessKeyId=') || currentUrl.includes('Signature=');
      const userIdQuery = userId ? `auth_user_id=${encodeURIComponent(String(userId))}` : '';

      // Keep signed URL as-is.
      if (hasSignature) return att;

      // Keep invoice proxy preview URLs as API paths; do NOT sign them as OSS keys.
      if (currentUrl.includes('/api/invoices/')) {
        let normalizedApiUrl = currentUrl;
        if (userIdQuery && !normalizedApiUrl.includes('auth_user_id=')) {
          const joinChar = normalizedApiUrl.includes('?') ? '&' : '?';
          normalizedApiUrl = `${normalizedApiUrl}${joinChar}${userIdQuery}`;
        }
        return { ...att, url: normalizedApiUrl };
      }

      // Normalize malformed preview path "/57/preview" -> "/api/invoices/57/preview"
      const malformedInvoicePreviewMatch = currentUrl.match(/^\/?(\d+)\/preview(?:\?.*)?$/);
      if (malformedInvoicePreviewMatch) {
        const invoiceId = malformedInvoicePreviewMatch[1];
        const queryPart = currentUrl.includes('?') ? currentUrl.slice(currentUrl.indexOf('?')) : '';
        let normalizedApiUrl = `/api/invoices/${invoiceId}/preview${queryPart}`;
        if (userIdQuery && !normalizedApiUrl.includes('auth_user_id=')) {
          const joinChar = normalizedApiUrl.includes('?') ? '&' : '?';
          normalizedApiUrl = `${normalizedApiUrl}${joinChar}${userIdQuery}`;
        }
        return { ...att, url: normalizedApiUrl };
      }

      // Resolve OSS key from explicit path fields or aliyuncs URL pathname.
      const explicitPath = String(att.filePath || att.path || '').trim();
      let ossKey = explicitPath;
      if (!ossKey && currentUrl) {
        if (!/^https?:\/\//i.test(currentUrl)) {
          ossKey = currentUrl.replace(/^\/+/, '');
        } else if (currentUrl.includes('aliyuncs.com/')) {
          try {
            const parsed = new URL(currentUrl);
            ossKey = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
          } catch {
            ossKey = '';
          }
        }
      }

      if (!ossKey) return att;

      const signedUrl = await signUrl(ossKey, att.name || null, 3600);
      if (!signedUrl) return att;

      return {
        ...att,
        url: signedUrl
      };
    }));

    return {
      id: claim.id,
      userId: claim.user_id,
      userName: claim.users?.name,
      amount: claim.amount, // Prisma Decimal
      currency: claim.currency,
      category: claim.category,
      subcategory: claim.subcategory,
      city: claim.city,
      date: claim.date,
      description: claim.description,
      status: claim.status,
      reportId: claim.report_id,
      reportStatus: claim.expense_reports?.status,
      attachments,
      createdAt: claim.created_at,
      daysInStage: computeDaysInStage(claim.updated_at || claim.created_at)
    };
  }));

  return {
    data: items,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1)
    }
  };
};

/**
 * Create a new expense claim
 * @param {Object} data 
 * @returns {Promise<Object>}
 */
export const createClaim = async (data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'createClaim');
  const { userId, amount, currency, category, subcategory, city, date, description, attachments } = data;
  assertClaimPayloadForCreate(data);

  // Strong Rule: Check for duplicate invoices
  if (attachments && Array.isArray(attachments)) {
    const md5List = attachments
      .map(att => att?.md5)
      .filter(Boolean);
    const invoiceNumberList = attachments
      .map(att => att?.invoiceNumber)
      .filter(Boolean);

    if (md5List.length > 0) {
      let md5Candidates = [];
      if (typeof prisma.$queryRawUnsafe === 'function') {
        const condition = md5List.map(() => 'CAST(attachments AS CHAR) LIKE ?').join(' OR ');
        const tw = tenantWhere(tid);
        md5Candidates = await prisma.$queryRawUnsafe(
          `SELECT id, attachments FROM expense_claims WHERE (${condition}) AND (${tw.whereClause})`,
          ...md5List.map(md5 => `%${md5}%`),
          ...tw.params
        );
      } else {
        for (const md5 of md5List) {
          const search = `%${md5}%`;
          const partial = await prisma.$queryRaw`
            SELECT id, attachments FROM expense_claims 
            WHERE CAST(attachments AS CHAR) LIKE ${search} AND tenant_id = ${tid}
          `;
          md5Candidates.push(...partial);
        }
      }

      for (const att of attachments) {
        if (!att.md5) continue;
        for (const c of md5Candidates) {
          const cAtts = typeof c.attachments === 'string' ? JSON.parse(c.attachments) : c.attachments;
          if (Array.isArray(cAtts) && cAtts.some(a => a.md5 === att.md5)) {
            throw new Error(`Invoice file "${att.name}" has already been used in another claim`);
          }
        }
      }
    }

    if (invoiceNumberList.length > 0) {
      let numberCandidates = [];
      if (typeof prisma.$queryRawUnsafe === 'function') {
        const condition = invoiceNumberList.map(() => 'CAST(attachments AS CHAR) LIKE ?').join(' OR ');
        const tw = tenantWhere(tid);
        numberCandidates = await prisma.$queryRawUnsafe(
          `SELECT id, attachments, user_id FROM expense_claims WHERE (${condition}) AND (${tw.whereClause})`,
          ...invoiceNumberList.map(invoiceNumber => `%${invoiceNumber}%`),
          ...tw.params
        );
      } else {
        for (const invoiceNumber of invoiceNumberList) {
          const search = `%${invoiceNumber}%`;
          const partial = await prisma.$queryRaw`
            SELECT id, attachments, user_id FROM expense_claims 
            WHERE CAST(attachments AS CHAR) LIKE ${search} AND tenant_id = ${tid}
          `;
          numberCandidates.push(...partial);
        }
      }

      for (const att of attachments) {
        if (!att.invoiceNumber) continue;
        for (const c of numberCandidates) {
          const cAtts = typeof c.attachments === 'string' ? JSON.parse(c.attachments) : c.attachments;
          if (Array.isArray(cAtts) && cAtts.some(a => String(a.invoiceNumber) === String(att.invoiceNumber))) {
            throw new Error(`Invoice ${att.invoiceNumber} has already been used in another claim`);
          }
        }
      }
    }
  }

  const claim = await prisma.expense_claims.create({
    data: {
      user_id: parseInt(userId),
      tenant_id: tid,
      amount: amount,
      currency: currency || 'CNY',
      category,
      subcategory,
      city,
      date: new Date(date),
      description,
      attachments: attachments || undefined, // Prisma handles JSON
      status: 'Pending'
    }
  });

  await logAction(
    userId.toString(),
    'User', // We might not have user name here easily without fetching
    'CREATE',
    'ExpenseClaim',
    claim.id.toString(),
    `Created claim: ${amount} ${currency}`
  );

  return {
    id: claim.id,
    ...data,
    status: 'Pending'
  };
};

/**
 * Update an expense claim
 * @param {string} id 
 * @param {Object} data 
 * @param {string} authUserId 
 * @returns {Promise<Object>}
 */
export const updateClaim = async (id, data, authUserId, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'updateClaim');
  const claimId = parseInt(id);
  const userId = parseInt(authUserId);

  // ACL Check
  const existing = await prisma.expense_claims.findFirst({
    where: { id: claimId, tenant_id: tid }
  });

  if (!existing) {
    throw new Error('Claim not found');
  }

  if (!(await expenseClaimBelongsToTenant(claimId, tenantId))) {
    throw new Error('Claim not found');
  }

  if (existing.user_id !== userId) {
    throw new Error('Not authorized to update this claim');
  }

  assertClaimPayloadForUpdate(data);

  const { status, amount, currency, category, subcategory, city, date, description, attachments } = data;

  const updateData = {};
  if (status !== undefined) updateData.status = status;
  if (amount !== undefined) updateData.amount = amount;
  if (currency !== undefined) updateData.currency = currency;
  if (category !== undefined) updateData.category = category;
  if (subcategory !== undefined) updateData.subcategory = subcategory;
  if (city !== undefined) updateData.city = city;
  if (date !== undefined) updateData.date = new Date(date);
  if (description !== undefined) updateData.description = description;
  if (attachments !== undefined) updateData.attachments = attachments;

  const updated = await prisma.expense_claims.updateMany({
    where: { id: claimId, tenant_id: tid },
    data: updateData
  });
  if (!updated.count) throw new Error('Claim not found');
  const claim = await prisma.expense_claims.findFirst({
    where: { id: claimId, tenant_id: tid }
  });
  if (!claim) throw new Error('Claim not found');

  await logAction(
    authUserId,
    'User',
    'UPDATE',
    'ExpenseClaim',
    claim.id.toString(),
    `Updated claim: ${claim.id}`
  );

  return {
    id: claim.id,
    ...data // Return what was passed, or we could return full object
  };
};

/**
 * Delete an expense claim
 * @param {string} id 
 * @param {string} authUserId 
 * @returns {Promise<void>}
 */
export const deleteClaim = async (id, authUserId, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'deleteClaim');
  const claimId = parseInt(id);
  const userId = parseInt(authUserId);

  // ACL Check
  const existing = await prisma.expense_claims.findFirst({
    where: { id: claimId, tenant_id: tid }
  });

  if (!existing) {
    throw new Error('Claim not found');
  }

  if (!(await expenseClaimBelongsToTenant(claimId, tenantId))) {
    throw new Error('Claim not found');
  }

  if (existing.user_id !== userId) {
    throw new Error('Not authorized to delete this claim');
  }

  // Transaction: Release invoices and delete claim
  await prisma.$transaction(async (tx) => {
    // 1. Release associated invoices
    await tx.invoices.updateMany({
      where: {
        expense_claim_id: claimId,
        user_id: userId,
        tenant_id: tid
      },
      data: {
        is_used: false,
        expense_claim_id: null
      }
    });

    // 2. Delete the claim
    await tx.expense_claims.deleteMany({
      where: { id: claimId, tenant_id: tid }
    });
  });

  await logAction(
    authUserId,
    'User',
    'DELETE',
    'ExpenseClaim',
    id,
    `Deleted claim: ${id}`
  );
};

// --- Categories ---

export const getCategories = async (tenantId = null) => {
  const tid = requireTenantId(tenantId, 'getCategories');
  return prisma.expense_categories.findMany({
    where: { tenant_id: tid },
    orderBy: [{ name: 'asc' }, { subcategory: 'asc' }]
  });
};

export const createCategory = async (name, subcategory, tenantId = null) => {
  const categoryName = String(name || '').trim();
  if (!categoryName) {
    throw new Error('Category name is required');
  }
  const tid = requireTenantId(tenantId, 'createCategory');
  const categorySubcategory = String(subcategory || '').trim();
  const existingCategoryForIcon = await prisma.expense_categories.findFirst({
    where: { name: categoryName, tenant_id: tid },
    orderBy: { id: 'asc' }
  });
  const existing = await prisma.expense_categories.findFirst({
    where: {
      name: categoryName,
      subcategory: categorySubcategory || null,
      tenant_id: tid
    }
  });
  if (existing) return existing;

  const category = await prisma.expense_categories.create({
    data: {
      tenant_id: tid,
      name: categoryName,
      subcategory: categorySubcategory || null,
      // Keep category icon unified across all subcategories of same category name.
      icon_svg: existingCategoryForIcon?.icon_svg || null,
      is_active: true
    }
  });
  return category;
};

export const updateCategory = async (id, data = {}, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'updateCategory');
  const updateData = {};
  if (Object.prototype.hasOwnProperty.call(data, 'name')) {
    const nextName = String(data.name || '').trim();
    if (!nextName) {
      throw new Error('Category name is required');
    }
    updateData.name = nextName;
  }
  if (Object.prototype.hasOwnProperty.call(data, 'subcategory')) {
    const nextSubcategory = String(data.subcategory || '').trim();
    updateData.subcategory = nextSubcategory || null;
  }

  if (Object.keys(updateData).length === 0) {
    throw new Error('No category fields to update');
  }

  return prisma.expense_categories.update({
    where: { id: parseInt(id, 10), tenant_id: tid },
    data: updateData
  });
};

const escapeXml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const isSafeSvg = (svg) => {
  if (!svg || typeof svg !== 'string') return false;
  const trimmed = svg.trim();
  if (!trimmed.startsWith('<svg') || !trimmed.endsWith('</svg>')) return false;
  const blockedPatterns = [
    /<script/i,
    /onload\s*=/i,
    /onerror\s*=/i,
    /onclick\s*=/i,
    /<foreignObject/i
  ];
  return !blockedPatterns.some((pattern) => pattern.test(trimmed));
};

const normalizeSvg = (svg, ariaLabel) => {
  if (!svg || typeof svg !== 'string') return null;
  let normalized = svg.trim();
  if (!normalized.includes('xmlns=')) {
    normalized = normalized.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!normalized.includes('aria-label=')) {
    normalized = normalized.replace('<svg', `<svg aria-label="${escapeXml(ariaLabel || 'icon')}" role="img"`);
  }
  return normalized;
};

export const generateCategoryIcons = async (id, options = {}) => {
  const scope = options.scope === 'category' || options.scope === 'subcategory' ? options.scope : 'both';
  const tenantId = options.tenantId ? String(options.tenantId).trim() : null;
  const tid = requireTenantId(tenantId, 'generateCategoryIcons');
  const userId = options.userId != null ? options.userId : null;
  const requestId = options.requestId ? String(options.requestId).trim() : `expense-category-${id}`;
  const target = await prisma.expense_categories.findUnique({
    where: { id: parseInt(id, 10), tenant_id: tid }
  });

  if (!target) {
    throw new Error('Category not found');
  }

  const categoryName = String(target.name || '').trim();
  if (!categoryName) {
    throw new Error('Category name is required');
  }

  const aiModel = await getInvoiceParsingModel(tenantId);
  const iconPrompt = `Generate minimalist, styled SVG icons for an expense category.

Constraints:
- Return strict JSON only (no markdown)
- Keys: categorySvg, subcategorySvg
- SVG must be tiny and clean: viewBox 0 0 64 64
- No script/event handlers/foreignObject
- Flat or subtle gradient style, modern UI icon style
- Category icon represents: "${categoryName}"
- Subcategory icon represents: "${target.subcategory || categoryName}"
- Keep paths simple and readable; do NOT render letters/initials as text.
`;

  const iconResult = await callAiModelForJson(
    aiModel,
    [
      {
        role: 'system',
        content: 'You are a design assistant that only returns strict JSON payloads.'
      },
      {
        role: 'user',
        content: iconPrompt
      }
    ],
    {
      temperature: 0.3,
      returnMetadata: true,
      _meta: {
        operation: 'expense_category_icon_generation',
        requestId
      }
    }
  );
  await settlePlatformAiUsageIfNeeded({
    tenantId,
    requestId,
    userId,
    operation: 'expense_category_icon_generation',
    aiModel,
    aiResult: iconResult
  });

  const categorySvg = normalizeSvg(iconResult?.data?.categorySvg, `${categoryName || 'Category'} icon`);
  const subcategorySvg = normalizeSvg(iconResult?.data?.subcategorySvg, `${target.subcategory || categoryName || 'Subcategory'} icon`);

  if ((scope === 'both' || scope === 'category') && !isSafeSvg(categorySvg)) {
    throw new Error('AI generated unsafe or invalid category SVG');
  }
  if ((scope === 'both' || scope === 'subcategory') && target.subcategory && !isSafeSvg(subcategorySvg)) {
    throw new Error('AI generated unsafe or invalid subcategory SVG');
  }

  if (scope === 'both' || scope === 'category') {
    // Category can only have one icon: apply same category icon to all rows sharing the same category name.
    await prisma.expense_categories.updateMany({
      where: { name: categoryName },
      data: { icon_svg: categorySvg }
    });
  }

  if (scope === 'both' || scope === 'subcategory') {
    // Subcategory icon stays per-record.
    await prisma.expense_categories.update({
      where: { id: parseInt(id, 10) },
      data: {
        subcategory_icon_svg: target.subcategory ? subcategorySvg : null
      }
    });
  }

  return prisma.expense_categories.findUnique({
    where: { id: parseInt(id, 10), tenant_id: tid }
  });
};

export const deleteCategory = async (id, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'deleteCategory');
  await prisma.expense_categories.delete({
    where: { id: parseInt(id), tenant_id: tid }
  });
};

// --- Limits ---

export const getLimits = async (tenantId = null) => {
  const tid = requireTenantId(tenantId, 'getLimits');
  const limits = await prisma.expense_limits.findMany({
    where: { tenant_id: tid },
    include: {
      expense_categories: {
        select: { name: true }
      }
    }
  });

  return limits.map(limit => ({
    id: limit.id,
    role: limit.role,
    categoryId: limit.category_id,
    categoryName: limit.expense_categories?.name,
    amount: limit.amount,
    currency: limit.currency
  }));
};

export const saveLimit = async (data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'saveLimit');
  const { role, categoryId, amount, currency } = data;

  await prisma.expense_limits.upsert({
    where: {
      role_category_id: {
        role,
        category_id: parseInt(categoryId)
      }
    },
    update: {
      tenant_id: tid,
      amount,
      currency
    },
    create: {
      tenant_id: tid,
      role,
      category_id: parseInt(categoryId),
      amount,
      currency: currency || 'USD'
    }
  });
};
