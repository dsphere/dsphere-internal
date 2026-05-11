import prisma from '../../utils/prisma.js';
import { evaluateRequest } from './capacityAssessment.service.js';
import { serializeRow } from './capacityAssessment.serialize.js';

function parseBigIntId(id) {
  try {
    return BigInt(String(id).trim());
  } catch {
    const err = new Error('Invalid id');
    err.code = 'CAP_INVALID_ID';
    err.statusCode = 400;
    throw err;
  }
}

function serializeSavedRow(row) {
  if (!row) return row;
  const base = serializeRow(row);
  if (base.customers && typeof base.customers === 'object') {
    base.customer = base.customers;
    delete base.customers;
  }
  return base;
}

/**
 * @param {{ customerId: unknown, remark: unknown, templateCode: unknown, input: unknown }} body
 * @param {number | null} actorId
 */
export async function createSavedAssessment(body, actorId, tenantId) {
  const customerId = Math.floor(Number(body.customerId));
  if (!Number.isFinite(customerId) || customerId < 1) {
    const err = new Error('customerId is required');
    err.code = 'CAP_CUSTOMER_REQUIRED';
    err.statusCode = 400;
    throw err;
  }
  const remark = String(body.remark ?? '').trim();
  if (remark.length === 0) {
    const err = new Error('remark is required');
    err.code = 'CAP_REMARK_REQUIRED';
    err.statusCode = 400;
    throw err;
  }
  const templateCode = String(body.templateCode ?? '').trim();
  if (!templateCode) {
    const err = new Error('templateCode is required');
    err.code = 'CAP_TEMPLATE_INVALID';
    err.statusCode = 400;
    throw err;
  }
  const input = body.input && typeof body.input === 'object' && !Array.isArray(body.input) ? body.input : {};
  const evaluateResult = await evaluateRequest({ templateCode, input });

  const customer = await prisma.customers.findFirst({
    where: {
      id: customerId,
      tenant_id: tenantId,
    },
    select: { id: true },
  });
  if (!customer) {
    const err = new Error('Customer not found');
    err.code = 'CAP_CUSTOMER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const row = await prisma.cap_saved_assessments.create({
    data: {
      customer_id: customerId,
      remark: remark.slice(0, 2048),
      template_code: templateCode.slice(0, 64),
      evaluate_input: input,
      evaluate_result: evaluateResult,
      created_by: actorId != null && actorId > 0 ? actorId : null,
    },
    include: {
      customers: { select: { id: true, company_name: true, short_name: true } },
    },
  });
  return serializeSavedRow(row);
}

/**
 * @param {{ page?: unknown, pageSize?: unknown, customerId?: unknown }} query
 */
export async function listSavedAssessments(query, tenantId) {
  const page = Math.max(1, Math.floor(Number(query.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(query.pageSize) || 20)));
  const skip = (page - 1) * pageSize;
  const where = {
    customers: { tenant_id: tenantId },
  };
  const cid = query.customerId != null && String(query.customerId).trim() !== '' ? Math.floor(Number(query.customerId)) : NaN;
  if (Number.isFinite(cid) && cid >= 1) {
    where.customer_id = cid;
  }

  const [total, rows] = await prisma.$transaction([
    prisma.cap_saved_assessments.count({ where }),
    prisma.cap_saved_assessments.findMany({
      where,
      orderBy: { created_at: 'desc' },
      skip,
      take: pageSize,
      include: {
        customers: { select: { id: true, company_name: true, short_name: true } },
      },
    }),
  ]);
  return {
    total,
    page,
    pageSize,
    items: rows.map((r) => serializeSavedRow(r)),
  };
}

export async function getSavedAssessmentById(id, tenantId) {
  const bid = parseBigIntId(id);
  const row = await prisma.cap_saved_assessments.findFirst({
    where: {
      id: bid,
      customers: { tenant_id: tenantId },
    },
    include: {
      customers: { select: { id: true, company_name: true, short_name: true } },
    },
  });
  if (!row) {
    const err = new Error('Not found');
    err.code = 'CAP_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }
  return serializeSavedRow(row);
}

/**
 * @param {string|number} id
 * @param {{ remark?: unknown, customerId?: unknown, templateCode?: unknown, input?: unknown }} body
 */
export async function updateSavedAssessment(id, body, tenantId) {
  const bid = parseBigIntId(id);
  const existing = await prisma.cap_saved_assessments.findFirst({
    where: {
      id: bid,
      customers: { tenant_id: tenantId },
    },
  });
  if (!existing) {
    const err = new Error('Not found');
    err.code = 'CAP_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const data = {};
  if (body.remark !== undefined) {
    const remark = String(body.remark ?? '').trim();
    if (remark.length === 0) {
      const err = new Error('remark cannot be empty');
      err.code = 'CAP_REMARK_REQUIRED';
      err.statusCode = 400;
      throw err;
    }
    data.remark = remark.slice(0, 2048);
  }
  if (body.customerId !== undefined) {
    const customerId = Math.floor(Number(body.customerId));
    if (!Number.isFinite(customerId) || customerId < 1) {
      const err = new Error('customerId invalid');
      err.code = 'CAP_CUSTOMER_REQUIRED';
      err.statusCode = 400;
      throw err;
    }
    const customer = await prisma.customers.findFirst({
      where: {
        id: customerId,
        tenant_id: tenantId,
      },
      select: { id: true },
    });
    if (!customer) {
      const err = new Error('Customer not found');
      err.code = 'CAP_CUSTOMER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    data.customer_id = customerId;
  }

  const reevalFlag =
    body.reevaluate === true || body.reevaluate === 'true' || body.reevaluate === 1 || body.reevaluate === '1';
  const wantsReeval =
    reevalFlag ||
    body.templateCode !== undefined ||
    body.input !== undefined;
  if (wantsReeval) {
    const templateCode =
      body.templateCode !== undefined && String(body.templateCode).trim() !== ''
        ? String(body.templateCode).trim()
        : existing.template_code;
    let input =
      body.input !== undefined && body.input !== null && typeof body.input === 'object' && !Array.isArray(body.input)
        ? body.input
        : /** @type {Record<string, unknown>} */ (existing.evaluate_input);
    if (reevalFlag && body.input === undefined) {
      input =
        existing.evaluate_input && typeof existing.evaluate_input === 'object' && !Array.isArray(existing.evaluate_input)
          ? /** @type {Record<string, unknown>} */ (existing.evaluate_input)
          : {};
    }
    const evaluateResult = await evaluateRequest({ templateCode, input });
    data.template_code = templateCode.slice(0, 64);
    data.evaluate_input = input;
    data.evaluate_result = evaluateResult;
  }

  if (Object.keys(data).length === 0) {
    return getSavedAssessmentById(id, tenantId);
  }

  const row = await prisma.cap_saved_assessments.update({
    where: { id: bid },
    data,
    include: {
      customers: { select: { id: true, company_name: true, short_name: true } },
    },
  });
  return serializeSavedRow(row);
}

/**
 * Delete a saved snapshot after verifying a one-time email code for the actor (same table as login OTP).
 * Only the user who created the record (`created_by`) may delete it.
 *
 * @param {string|number} id
 * @param {{ code: unknown, actorId: number | null }} params
 */
export async function deleteSavedAssessment(id, { code, actorId, tenantId }) {
  const bid = parseBigIntId(id);
  if (actorId == null || !Number.isFinite(actorId) || actorId < 1) {
    const err = new Error('Authentication required');
    err.code = 'CAP_AUTH';
    err.statusCode = 401;
    throw err;
  }
  const codeNorm = String(code ?? '').trim();
  if (!/^\d{6}$/.test(codeNorm)) {
    const err = new Error('Invalid verification code');
    err.code = 'CAP_OTP_INVALID';
    err.statusCode = 400;
    throw err;
  }

  const user = await prisma.users.findUnique({
    where: { id: actorId, tenant_id: tenantId },
    select: { email: true },
  });
  const email = user?.email != null ? String(user.email).trim() : '';
  if (!email) {
    const err = new Error('User email not found');
    err.code = 'CAP_EMAIL_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  await prisma.$transaction(async (tx) => {
    const snap = await tx.cap_saved_assessments.findFirst({
      where: {
        id: bid,
        customers: { tenant_id: tenantId },
      },
    });
    if (!snap) {
      const err = new Error('Not found');
      err.code = 'CAP_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    if (snap.created_by == null || Number(snap.created_by) !== Number(actorId)) {
      const err = new Error('Only the creator can delete this saved assessment');
      err.code = 'CAP_FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }

    const otpRow = await tx.login_codes.findFirst({
      where: {
        email,
        code: codeNorm,
        expires_at: { gt: new Date() },
      },
    });
    if (!otpRow) {
      const err = new Error('Invalid or expired verification code');
      err.code = 'CAP_OTP_INVALID';
      err.statusCode = 400;
      throw err;
    }
    await tx.login_codes.delete({ where: { email } });
    await tx.cap_saved_assessments.delete({ where: { id: bid } });
  });
}
