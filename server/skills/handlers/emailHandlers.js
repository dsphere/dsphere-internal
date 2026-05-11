import pool from '../../db.js';
import { randomUUID } from 'crypto';
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { createUserConfig } from '../../modules/email/email.service.js';
import { getMailboxEmails, moveEmailToTrash } from '../../modules/email/folderSync.service.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const BULK_DELETE_PREVIEW_TTL_MS = 10 * 60 * 1000;
const REQUIRED_BULK_DELETE_CONFIRM_PHRASE = 'CONFIRM DELETE';
const bulkDeletePreviewCache = new Map();

function requireEmailPermission(pageAccess, verb) {
  if (!evaluatePermissionFromPageAccess(pageAccess, 'EMAIL', verb)) {
    const err = new Error(`Forbidden: API_EMAIL_${String(verb || '').toUpperCase()} required`);
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function parsePositiveInt(value, fieldName, fallback = null) {
  if (value == null || value === '') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    const err = new Error(`${fieldName} must be a positive integer`);
    err.code = 'INVALID_ARGUMENT';
    err.details = { field: fieldName };
    throw err;
  }
  return parsed;
}

function requireNonEmptyText(value, fieldName) {
  const text = String(value || '').trim();
  if (!text) {
    const err = new Error(`${fieldName} is required`);
    err.code = 'INVALID_ARGUMENT';
    err.details = { field: fieldName };
    throw err;
  }
  return text;
}

function optionalText(value) {
  const text = String(value ?? '').trim();
  return text || null;
}

function parseBoolean(value, fallback = false) {
  if (value === true || value === 'true' || value === 1 || value === '1') return true;
  if (value === false || value === 'false' || value === 0 || value === '0') return false;
  return fallback;
}

function cleanupExpiredBulkDeletePreviews() {
  const now = Date.now();
  for (const [token, item] of bulkDeletePreviewCache.entries()) {
    if (!item || Number(item.expiresAt) <= now) {
      bulkDeletePreviewCache.delete(token);
    }
  }
}

function hasRequiredBulkDeleteConfirmationPhrase(value) {
  const text = String(value || '').toUpperCase();
  return text.includes(REQUIRED_BULK_DELETE_CONFIRM_PHRASE);
}

async function requireActorInTenant(userId, tenantId) {
  const uid = parsePositiveInt(userId, 'userId');
  const [rows] = await pool.query(
    'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
    [uid, tenantId]
  );
  if (!Array.isArray(rows) || rows.length < 1) {
    const err = new Error('Forbidden: actor does not belong to tenant');
    err.code = 'FORBIDDEN';
    throw err;
  }
  return uid;
}

function htmlEscape(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDraftBody(args) {
  const recipientLabel = String(args.recipientName || args.recipientEmail || 'there').trim();
  const intent = requireNonEmptyText(args.intent, 'intent');
  const tone = String(args.tone || 'professional').trim();
  const language = String(args.language || 'English').trim();
  const points = Array.isArray(args.keyPoints)
    ? args.keyPoints.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 10)
    : [];

  const opening = `Hi ${recipientLabel},`;
  const bodyLine = `I am writing regarding ${intent}.`;
  const toneLine = `Tone preference: ${tone}. Language: ${language}.`;
  const bulletBlock = points.length
    ? `<ul>${points.map((point) => `<li>${htmlEscape(point)}</li>`).join('')}</ul>`
    : '<p>Please let me know if you need any additional details.</p>';

  return {
    plainText: [opening, '', bodyLine, toneLine, '', points.length ? points.map((p, idx) => `${idx + 1}. ${p}`).join('\n') : 'Please let me know if you need any additional details.', '', 'Best regards,'].join('\n'),
    html: `<p>${htmlEscape(opening)}</p><p>${htmlEscape(bodyLine)}</p><p>${htmlEscape(toneLine)}</p>${bulletBlock}<p>Best regards,</p>`,
  };
}

export async function email_search_mailbox_content(args, ctx) {
  requireEmailPermission(ctx?.pageAccess, 'READ');
  const tenantId = requireTenantId(ctx?.tenantId, 'skills.email.search_mailbox_content');
  const query = requireNonEmptyText(args?.query, 'query');
  const userId = await requireActorInTenant(ctx?.userId, tenantId);
  const page = parsePositiveInt(args?.page, 'page', 1);
  const pageSize = Math.min(50, Math.max(1, parsePositiveInt(args?.pageSize, 'pageSize', 10)));
  const folderPath = String(args?.folderPath || '').trim();

  const result = await getMailboxEmails(userId, {
    q: query,
    folderPath: folderPath || undefined,
    page,
    pageSize,
  });
  const emails = Array.isArray(result?.emails) ? result.emails : [];

  return {
    meta: {
      scope: {
        query,
        folderPath: folderPath || null,
      },
      pagination: result?.pagination || null,
    },
    data: {
      emails: emails.map((mail) => ({
        id: mail.id,
        subject: mail.subject || '',
        fromAddress: mail.fromAddress || '',
        toAddress: mail.toAddress || '',
        snippet: mail.snippet || '',
        emailDate: mail.emailDate || null,
        folderPath: mail.folderPath || '',
      })),
    },
  };
}

export async function email_compose_mail_draft(args, ctx) {
  requireEmailPermission(ctx?.pageAccess, 'EDIT');
  requireNonEmptyText(args?.intent, 'intent');
  const tenantId = requireTenantId(ctx?.tenantId, 'skills.email.compose_mail_draft');
  await requireActorInTenant(ctx?.userId, tenantId);

  const intent = requireNonEmptyText(args?.intent, 'intent');
  const subject = String(args?.subject || `Regarding ${intent}`).trim().slice(0, 180);
  const body = buildDraftBody(args || {});

  return {
    meta: {
      scope: {
        recipientEmail: String(args?.recipientEmail || '').trim() || null,
      },
    },
    data: {
      draft: {
        to: String(args?.recipientEmail || '').trim(),
        subject,
        bodyHtml: body.html,
        bodyText: body.plainText,
      },
    },
  };
}

export async function email_create_email_profile(args, ctx) {
  requireEmailPermission(ctx?.pageAccess, 'EDIT');
  const tenantId = requireTenantId(ctx?.tenantId, 'skills.email.create_email_profile');

  const profileName = optionalText(args?.profileName) || 'Default';
  const emailAddress = requireNonEmptyText(args?.emailAddress, 'emailAddress');
  const imapHost = requireNonEmptyText(args?.imapHost, 'imapHost');
  const smtpHost = requireNonEmptyText(args?.smtpHost, 'smtpHost');
  const emailPassword = optionalText(args?.emailPassword) || undefined;
  const senderName = optionalText(args?.senderName) || '';
  const isDefault = Boolean(args?.isDefault);
  const imapPort = parsePositiveInt(args?.imapPort, 'imapPort', 993);
  const smtpPort = parsePositiveInt(args?.smtpPort, 'smtpPort', 465);
  const imapTls = args?.imapTls === undefined ? true : Boolean(args.imapTls);
  const smtpTls = args?.smtpTls === undefined ? true : Boolean(args.smtpTls);
  const userId = await requireActorInTenant(ctx?.userId, tenantId);

  const created = await createUserConfig(userId, {
    profileName,
    emailAddress,
    senderName,
    emailPassword,
    imapHost,
    imapPort,
    imapTls,
    smtpHost,
    smtpPort,
    smtpTls,
    isDefault,
  });

  return {
    meta: {
      scope: {
        profileId: Number(created?.id) || null,
        profileName,
      },
    },
    data: {
      profile: {
        id: Number(created?.id) || null,
        profileName: created?.profile_name || profileName,
        emailAddress: created?.email_address || emailAddress,
        senderName: created?.sender_name || senderName,
        isDefault: Boolean(created?.is_default ?? isDefault),
        imapHost: created?.imap_host || imapHost,
        imapPort: Number(created?.imap_port || imapPort),
        imapTls: Boolean(created?.imap_tls ?? imapTls),
        smtpHost: created?.smtp_host || smtpHost,
        smtpPort: Number(created?.smtp_port || smtpPort),
        smtpTls: Boolean(created?.smtp_tls ?? smtpTls),
      },
    },
  };
}

export async function email_delete_mailbox_email(args, ctx) {
  requireEmailPermission(ctx?.pageAccess, 'EDIT');
  const emailId = parsePositiveInt(args?.emailId, 'emailId');
  if (!emailId) {
    const err = new Error('emailId is required');
    err.code = 'INVALID_ARGUMENT';
    err.details = { field: 'emailId' };
    throw err;
  }
  const tenantId = requireTenantId(ctx?.tenantId, 'skills.email.delete_mailbox_email');
  const userId = await requireActorInTenant(ctx?.userId, tenantId);

  try {
    const moved = await moveEmailToTrash(userId, emailId);
    return {
      meta: {
        scope: {
          emailId: Number(moved?.id || emailId),
          action: 'move_to_trash',
        },
      },
      data: {
        result: {
          emailId: Number(moved?.id || emailId),
          movedToFolderPath: String(moved?.folderPath || 'Trash'),
          deleted: true,
        },
      },
    };
  } catch (error) {
    if (/not found/i.test(String(error?.message || ''))) {
      const err = new Error('Email not found for current user.');
      err.code = 'NOT_FOUND';
      throw err;
    }
    throw error;
  }
}

export async function email_delete_mailbox_emails_by_sender(args, ctx) {
  requireEmailPermission(ctx?.pageAccess, 'EDIT');
  const sender = requireNonEmptyText(args?.senderEmail, 'senderEmail').toLowerCase();
  const requestedLimit = parsePositiveInt(args?.limit, 'limit', 100);
  const limit = Math.min(200, Math.max(1, requestedLimit));
  const confirm = parseBoolean(args?.confirm, false);
  const latestUserText = String(
    ctx?.latestUserText || ctx?.lastUserPlainText || ctx?.userMessage || ''
  );
  if (confirm && !hasRequiredBulkDeleteConfirmationPhrase(latestUserText)) {
    const err = new Error(
      `Explicit confirmation phrase "${REQUIRED_BULK_DELETE_CONFIRM_PHRASE}" is required in user message when confirm=true`
    );
    err.code = 'INVALID_ARGUMENT';
    err.details = { field: 'confirm', requiredPhrase: REQUIRED_BULK_DELETE_CONFIRM_PHRASE };
    throw err;
  }
  const previewToken = optionalText(args?.previewToken);
  if (confirm && !previewToken) {
    const err = new Error('previewToken is required when confirm=true');
    err.code = 'INVALID_ARGUMENT';
    err.details = { field: 'previewToken' };
    throw err;
  }
  const tenantId = requireTenantId(ctx?.tenantId, 'skills.email.delete_mailbox_emails_by_sender');
  const userId = await requireActorInTenant(ctx?.userId, tenantId);

  cleanupExpiredBulkDeletePreviews();

  if (!confirm) {
    const [rows] = await pool.query(
      `SELECT id
         FROM emails
        WHERE tenant_id <=> ? AND user_id = ? AND LOWER(from_address) LIKE ?
        ORDER BY email_date DESC
        LIMIT ?`,
      [tenantId, userId, `%${sender}%`, limit]
    );
    const ids = Array.isArray(rows) ? rows.map((row) => Number(row?.id)).filter((id) => Number.isFinite(id) && id > 0) : [];
    const token = randomUUID();
    const expiresAt = Date.now() + BULK_DELETE_PREVIEW_TTL_MS;
    bulkDeletePreviewCache.set(token, {
      tenantId,
      userId,
      sender,
      limit,
      ids,
      expiresAt,
    });

    return {
      meta: {
        scope: { senderEmail: sender, limit, confirm: false, previewToken: token },
      },
      data: {
        result: {
          matchedCount: ids.length,
          requiresConfirmation: true,
          previewToken: token,
          previewExpiresAt: new Date(expiresAt).toISOString(),
          previewSampleEmailIds: ids.slice(0, 20),
          deletedCount: 0,
          failedCount: 0,
        },
      },
    };
  }

  const preview = bulkDeletePreviewCache.get(previewToken);
  if (!preview || Number(preview.expiresAt) <= Date.now()) {
    bulkDeletePreviewCache.delete(previewToken);
    const err = new Error('Preview token is invalid or expired. Please preview again before confirming.');
    err.code = 'INVALID_ARGUMENT';
    err.details = { field: 'previewToken' };
    throw err;
  }
  if (preview.tenantId !== tenantId || Number(preview.userId) !== Number(userId) || preview.sender !== sender || Number(preview.limit) !== Number(limit)) {
    const err = new Error('Preview token does not match current request. Please preview again.');
    err.code = 'INVALID_ARGUMENT';
    err.details = { field: 'previewToken' };
    throw err;
  }

  const ids = Array.isArray(preview.ids) ? preview.ids : [];
  const deletedEmailIds = [];
  const failedEmailIds = [];
  for (const emailId of ids) {
    try {
      await moveEmailToTrash(userId, emailId);
      deletedEmailIds.push(emailId);
    } catch {
      failedEmailIds.push(emailId);
    }
  }
  bulkDeletePreviewCache.delete(previewToken);

  return {
    meta: {
      scope: { senderEmail: sender, limit, confirm: true, previewToken },
    },
    data: {
      result: {
        requiresConfirmation: false,
        matchedCount: ids.length,
        deletedCount: deletedEmailIds.length,
        failedCount: failedEmailIds.length,
        deletedEmailIds,
        failedEmailIds,
      },
    },
  };
}
