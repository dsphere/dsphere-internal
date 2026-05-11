/**
 * Contacts module skill handlers for AI assistant.
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as contactService from '../../modules/contacts/contact.service.js';

function requireSkillTenant(ctx, operation) {
  return requireTenantId(ctx?.tenantId, `skills.${operation}`);
}

function requirePermission(pageAccess, moduleOrModules, verb, message) {
  if (!evaluatePermissionFromPageAccess(pageAccess, moduleOrModules, verb)) {
    const err = new Error(message || `Forbidden: ${String(verb || 'READ').toUpperCase()} permission required`);
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function asString(value) {
  return value == null ? undefined : String(value);
}

function parsePositiveInt(value, fieldName, required = false) {
  const raw = String(value ?? '').trim();
  if (!raw) {
    if (!required) return null;
    const err = new Error(`${fieldName} is required`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    const err = new Error(`${fieldName} must be a positive integer`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  return parsed;
}

// Note: contacts module only exposes update_contact and batch_create through service layer
// List and get operations are handled through customer directory APIs

export async function contacts_update_contact(args, ctx) {
  requirePermission(ctx.pageAccess, 'CUSTOMERS', 'EDIT', 'Forbidden: API_CUSTOMERS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'contacts.update_contact');
  const contactId = parsePositiveInt(args.contactId, 'contactId', true);
  const canEditFollowingFields = evaluatePermissionFromPageAccess(ctx.pageAccess, 'CUSTOMERS', 'EDIT');

  const updateData = {};
  if (args.name !== undefined) updateData.name = asString(args.name);
  if (args.gender !== undefined) updateData.gender = asString(args.gender);
  if (args.role !== undefined) updateData.role = asString(args.role);
  if (args.email !== undefined) updateData.email = asString(args.email);
  if (args.phone !== undefined) updateData.phone = asString(args.phone);
  if (canEditFollowingFields && args.followingMember !== undefined) {
    updateData.followingMember = asString(args.followingMember);
  }
  if (args.communicationChannel !== undefined) updateData.communicationChannel = asString(args.communicationChannel);

  const contact = await contactService.updateContact(
    contactId,
    updateData,
    String(ctx.userName || 'AI Assistant'),
    '',
    canEditFollowingFields,
    tenantId
  );
  return { meta: {}, data: { contact } };
}

export async function contacts_batch_create(args, ctx) {
  requirePermission(ctx.pageAccess, 'CUSTOMERS', 'EDIT', 'Forbidden: API_CUSTOMERS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'contacts.batch_create');
  const canEditFollowingFields = evaluatePermissionFromPageAccess(ctx.pageAccess, 'CUSTOMERS', 'EDIT');

  if (!Array.isArray(args.contacts)) {
    const err = new Error('contacts must be an array');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const result = await contactService.batchCreateContacts(
    args.contacts.map(c => ({
      name: asString(c.name),
      gender: asString(c.gender) || 'Male',
      role: asString(c.role),
      email: asString(c.email),
      phone: asString(c.phone),
      companyName: asString(c.companyName),
      communicationChannel: asString(c.communicationChannel),
      followingMember: canEditFollowingFields ? asString(c.followingMember) : undefined,
    })),
    String(ctx.userName || 'AI Assistant'),
    '',
    canEditFollowingFields,
    tenantId
  );
  return { meta: {}, data: result };
}
