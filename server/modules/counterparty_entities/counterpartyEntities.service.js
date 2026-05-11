/**
 * Counterparty entities + accounts (053).
 * Read access follows API permission gate; write remains owner/elevated guarded.
 */

import knex from '../../utils/db.js';
import { logAction } from '../../auditService.js';
import { LOGGED_IN_USER_ROLE_NAME } from '../../config/permissions.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';

export const ENTITY_TYPES = {
    INDIVIDUAL: 'INDIVIDUAL',
    COMPANY: 'COMPANY',
    CUSTOMER: 'CUSTOMER',
    SUPPLIER: 'SUPPLIER'
};

export const ACCOUNT_TYPES = {
    BANK: 'BANK',
    ALIPAY: 'ALIPAY'
};

let counterpartyEntitiesTenantColumnPromise = null;
let counterpartyAccountsTenantColumnPromise = null;

async function hasCounterpartyEntitiesTenantColumn() {
    if (!counterpartyEntitiesTenantColumnPromise) {
        counterpartyEntitiesTenantColumnPromise = knex.schema
            .hasColumn('counterparty_entities', 'tenant_id')
            .catch(() => false);
    }
    return counterpartyEntitiesTenantColumnPromise;
}

async function hasCounterpartyAccountsTenantColumn() {
    if (!counterpartyAccountsTenantColumnPromise) {
        counterpartyAccountsTenantColumnPromise = knex.schema
            .hasColumn('counterparty_accounts', 'tenant_id')
            .catch(() => false);
    }
    return counterpartyAccountsTenantColumnPromise;
}

export function maskAccountTail(value) {
    if (value == null || value === '') return '';
    const s = String(value).replace(/\s/g, '');
    if (s.length <= 4) return '****';
    return `…${s.slice(-4)}`;
}

export function buildDisplayPayee(entity, account) {
    const name = entity?.name || '';
    if (!account) return name;
    if (account.account_type === ACCOUNT_TYPES.BANK) {
        const tail = maskAccountTail(account.account_number);
        const bank = account.bank_name ? String(account.bank_name) : '';
        const branch = account.branch_name ? String(account.branch_name) : '';
        return [name, bank, branch, tail].filter(Boolean).join(' / ');
    }
    if (account.account_type === ACCOUNT_TYPES.ALIPAY) {
        const tail = maskAccountTail(account.alipay_logon_id);
        return [name, tail].filter(Boolean).join(' / ');
    }
    return name;
}

export function buildPayeeSnapshot(entityRow, accountRow) {
    return {
        counterpartyEntityId: String(entityRow.id),
        counterpartyAccountId: String(accountRow.id),
        entityName: entityRow.name,
        accountType: accountRow.account_type,
        displayPayee: buildDisplayPayee(entityRow, accountRow)
    };
}

function mapEntityRow(r) {
    if (!r) return null;
    return {
        id: r.id,
        entityType: r.entity_type,
        name: r.name,
        remark: r.remark,
        createdByUserId: r.created_by_user_id,
        isActive: Boolean(r.is_active),
        createdAt: r.created_at,
        updatedAt: r.updated_at
    };
}

async function assertEntityNameUnique(name, tenantId, excludeEntityId = null) {
    const normalized = String(name || '').trim();
    if (!normalized) return;
    let q = knex('counterparty_entities').whereRaw('LOWER(`name`) = LOWER(?)', [normalized]);
    if (await hasCounterpartyEntitiesTenantColumn()) {
        q = q.andWhere('tenant_id', tenantId);
    }
    if (excludeEntityId != null) {
        q = q.andWhereNot('id', excludeEntityId);
    }
    const existed = await q.first('id');
    if (existed) {
        const err = new Error('Counterparty name already exists');
        err.statusCode = 409;
        throw err;
    }
}

function mapAccountRow(r, maskSensitive = true) {
    if (!r) return null;
    const base = {
        id: r.id,
        counterpartyEntityId: r.counterparty_entity_id,
        accountType: r.account_type,
        isDefault: Boolean(r.is_default),
        isActive: Boolean(r.is_active),
        accountHolder: r.account_holder,
        createdAt: r.created_at,
        updatedAt: r.updated_at
    };
    base.cnapsCode = r.cnaps_code ?? null;
    base.bankRegion = r.bank_region ?? null;
    base.branchName = r.branch_name ?? null;
    if (maskSensitive) {
        base.bankName = r.bank_name;
        base.accountNumberMasked = r.account_number ? maskAccountTail(r.account_number) : null;
        base.alipayLogonIdMasked = r.alipay_logon_id ? maskAccountTail(r.alipay_logon_id) : null;
    } else {
        base.bankName = r.bank_name;
        base.accountNumber = r.account_number;
        base.alipayLogonId = r.alipay_logon_id;
    }
    return base;
}

async function assertEntityAccess(entityId, userId, userCanManageAll, tenantId) {
    const tid = requireTenantId(tenantId, 'counterparty.assertEntityAccess');
    let q = knex('counterparty_entities').where('id', entityId);
    if (await hasCounterpartyEntitiesTenantColumn()) {
        q = q.andWhere('tenant_id', tid);
    }
    const row = await q.first();
    if (!row) {
        const err = new Error('Counterparty entity not found');
        err.statusCode = 404;
        throw err;
    }
    if (!userCanManageAll && Number(row.created_by_user_id) !== Number(userId)) {
        const err = new Error('Access denied');
        err.statusCode = 403;
        throw err;
    }
    return row;
}

async function assertEntityExists(entityId, tenantId) {
    const tid = requireTenantId(tenantId, 'counterparty.assertEntityExists');
    let q = knex('counterparty_entities').where('id', entityId);
    if (await hasCounterpartyEntitiesTenantColumn()) {
        q = q.andWhere('tenant_id', tid);
    }
    const row = await q.first();
    if (!row) {
        const err = new Error('Counterparty entity not found');
        err.statusCode = 404;
        throw err;
    }
    return row;
}

/**
 * Full list for management UI (includes remark, inactive rows for owner).
 */
export async function listEntities(userId, _userCanManageAll, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.listEntities');
    let q = knex('counterparty_entities as ce')
        .leftJoin('users as u', 'u.id', 'ce.created_by_user_id')
        .select(
            'ce.id as id',
            'ce.entity_type as entity_type',
            'ce.name as name',
            'ce.remark as remark',
            'ce.is_active as is_active',
            'ce.created_at as created_at',
            'ce.updated_at as updated_at'
        )
        .select('ce.created_by_user_id')
        .select('u.name as created_by_user_name', 'u.avatar_url as created_by_user_avatar_url')
        .orderBy('ce.updated_at', 'desc');
    if (await hasCounterpartyEntitiesTenantColumn()) {
        q = q.where('ce.tenant_id', tid);
    }
    const rows = await q;
    const withCounts = await Promise.all(
        rows.map(async (r) => {
            let countQuery = knex('counterparty_accounts')
                .where('counterparty_entity_id', r.id)
                .where('is_active', true)
                .count({ count: '*' });
            if (await hasCounterpartyAccountsTenantColumn()) {
                countQuery = countQuery.andWhere('tenant_id', tid);
            }
            const [{ count }] = await countQuery;
            let defaultAccountQuery = knex('counterparty_accounts')
                .where('counterparty_entity_id', r.id)
                .where('is_active', true)
                .orderBy('is_default', 'desc')
                .orderBy('id', 'asc')
                .first(
                    'account_type',
                    'bank_name',
                    'account_number',
                    'alipay_logon_id'
                );
            if (await hasCounterpartyAccountsTenantColumn()) {
                defaultAccountQuery = defaultAccountQuery.andWhere('tenant_id', tid);
            }
            const defaultAccount = await defaultAccountQuery;
            let bankAccountDisplay = '';
            if (defaultAccount) {
                if (defaultAccount.account_type === ACCOUNT_TYPES.BANK) {
                    const tail = maskAccountTail(defaultAccount.account_number);
                    bankAccountDisplay = [defaultAccount.bank_name, tail].filter(Boolean).join(' ');
                } else if (defaultAccount.account_type === ACCOUNT_TYPES.ALIPAY) {
                    bankAccountDisplay = `Alipay ${maskAccountTail(defaultAccount.alipay_logon_id)}`;
                }
            }
            return {
                id: r.id,
                entityType: r.entity_type,
                name: r.name,
                remark: r.remark,
                isActive: Boolean(r.is_active),
                activeAccountCount: Number(count) || 0,
                bankAccountDisplay,
                createdByUserId: Number(r.created_by_user_id) || null,
                createdByUserName: r.created_by_user_name || '',
                createdByUserAvatarUrl: r.created_by_user_avatar_url || null,
                createdAt: r.created_at,
                updatedAt: r.updated_at
            };
        })
    );
    return withCounts;
}

export async function listForExpense(userId, _userCanManageAll, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.listForExpense');
    let q = knex('counterparty_entities').select('id', 'entity_type', 'name', 'is_active').orderBy('updated_at', 'desc');
    q = q.where('is_active', true);
    if (await hasCounterpartyEntitiesTenantColumn()) {
        q = q.where('tenant_id', tid);
    }
    const rows = await q;
    const withCounts = await Promise.all(
        rows.map(async (r) => {
            let countQuery = knex('counterparty_accounts')
                .where('counterparty_entity_id', r.id)
                .where('is_active', true)
                .count({ count: '*' });
            if (await hasCounterpartyAccountsTenantColumn()) {
                countQuery = countQuery.andWhere('tenant_id', tid);
            }
            const [{ count }] = await countQuery;
            return {
                id: r.id,
                entityType: r.entity_type,
                name: r.name,
                activeAccountCount: Number(count) || 0
            };
        })
    );
    return withCounts;
}

export async function listAccountsForEntity(entityId, userId, _userCanManageAll, tenantId = null, { maskSensitive = true } = {}) {
    const tid = requireTenantId(tenantId, 'counterparty.listAccountsForEntity');
    await assertEntityExists(entityId, tid);
    let q = knex('counterparty_accounts')
        .where('counterparty_entity_id', entityId)
        .orderBy('is_default', 'desc')
        .orderBy('id', 'asc');
    if (await hasCounterpartyAccountsTenantColumn()) {
        q = q.andWhere('tenant_id', tid);
    }
    const rows = await q;
    return rows.map((r) => mapAccountRow(r, maskSensitive));
}

export async function getEntityById(id, userId, _userCanManageAll, tenantId = null, { maskSensitive = true } = {}) {
    const tid = requireTenantId(tenantId, 'counterparty.getEntityById');
    const row = await assertEntityExists(id, tid);
    const accounts = await listAccountsForEntity(id, userId, _userCanManageAll, tid, { maskSensitive });
    return { ...mapEntityRow(row), accounts };
}

export async function createEntity(data, userId, { allowExtendedTypes = false, tenantId = null } = {}) {
    const tid = requireTenantId(tenantId, 'counterparty.createEntity');
    const entityType = String(data.entityType || '').trim();
    if (!Object.values(ENTITY_TYPES).includes(entityType)) {
        throw new Error('Invalid entity type');
    }
    if (!allowExtendedTypes && entityType === ENTITY_TYPES.SUPPLIER) {
        const err = new Error('SUPPLIER entities require extended permission');
        err.statusCode = 403;
        throw err;
    }
    const name = String(data.name || '').trim();
    const remark = String(data.remark || '').trim();
    if (!name) throw new Error('Name is required');
    if (!remark) throw new Error('Remark is required');
    await assertEntityNameUnique(name, tid);

    const canScopeTenant = await hasCounterpartyEntitiesTenantColumn();
    const entityInsert = {
            entity_type: entityType,
            name,
            remark,
            created_by_user_id: userId,
            is_active: true,
            updated_at: new Date()
        };
    const [id] = await knex('counterparty_entities').insert(
        canScopeTenant ? withTenantId(entityInsert, tid) : entityInsert
    );
    try {
        await logAction(userId, null, 'CREATE', 'CounterpartyEntity', String(id), { name, entityType }, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return getEntityById(id, userId, LOGGED_IN_USER_ROLE_NAME, tid, { maskSensitive: false });
}

export async function updateEntity(id, data, userId, userCanManageAll, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.updateEntity');
    await assertEntityAccess(id, userId, userCanManageAll, tid);
    const patch = { updated_at: new Date() };
    if (data.entityType != null) {
        const entityType = String(data.entityType).trim();
        if (!Object.values(ENTITY_TYPES).includes(entityType)) {
            throw new Error('Invalid entity type');
        }
        if (!userCanManageAll && entityType === ENTITY_TYPES.SUPPLIER) {
            const err = new Error('SUPPLIER entities require extended permission');
            err.statusCode = 403;
            throw err;
        }
        patch.entity_type = entityType;
    }
    if (data.name != null) {
        patch.name = String(data.name).trim();
    }
    if (patch.name) {
        await assertEntityNameUnique(patch.name, tid, id);
    }
    if (data.remark != null) patch.remark = String(data.remark).trim();
    if (data.isActive != null) patch.is_active = Boolean(data.isActive);
    let q = knex('counterparty_entities').where('id', id);
    if (await hasCounterpartyEntitiesTenantColumn()) {
        q = q.andWhere('tenant_id', tid);
    }
    await q.update(patch);
    try {
        await logAction(userId, null, 'UPDATE', 'CounterpartyEntity', String(id), patch, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return getEntityById(id, userId, userCanManageAll, tid, { maskSensitive: false });
}

export async function deleteEntity(id, userId, userCanManageAll, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.deleteEntity');
    await assertEntityAccess(id, userId, userCanManageAll, tid);

    let inUseQuery = knex('employee_loan_advances')
        .where('counterparty_entity_id', id)
        .count({ count: '*' });
    const [{ count: inUseCount }] = await inUseQuery;
    if (Number(inUseCount) > 0) {
        const err = new Error('Counterparty is already used by employee loan advances and cannot be deleted');
        err.statusCode = 400;
        throw err;
    }

    await knex.transaction(async (trx) => {
        let accountDeleteQuery = trx('counterparty_accounts').where('counterparty_entity_id', id);
        if (await hasCounterpartyAccountsTenantColumn()) {
            accountDeleteQuery = accountDeleteQuery.andWhere('tenant_id', tid);
        }
        await accountDeleteQuery.del();

        let entityDeleteQuery = trx('counterparty_entities').where('id', id);
        if (await hasCounterpartyEntitiesTenantColumn()) {
            entityDeleteQuery = entityDeleteQuery.andWhere('tenant_id', tid);
        }
        await entityDeleteQuery.del();
    });

    try {
        await logAction(userId, null, 'DELETE', 'CounterpartyEntity', String(id), { id: Number(id) }, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
}

export async function createAccount(entityId, data, userId, userCanManageAll, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.createAccount');
    const entity = await assertEntityAccess(entityId, userId, userCanManageAll, tid);
    const accountType = String(data.accountType || '').trim();
    if (!Object.values(ACCOUNT_TYPES).includes(accountType)) {
        throw new Error('Invalid account type');
    }
    if (accountType === ACCOUNT_TYPES.BANK) {
        if (!String(data.accountHolder || '').trim()) throw new Error('Account holder is required for bank account');
        if (!String(data.bankName || '').trim()) throw new Error('Bank name is required');
        if (!String(data.accountNumber || '').trim()) throw new Error('Account number is required');
    } else if (accountType === ACCOUNT_TYPES.ALIPAY) {
        if (!String(data.alipayLogonId || '').trim()) throw new Error('Alipay account is required');
    }

    const optStr = (v) => {
        const s = String(v ?? '').trim();
        return s ? s : null;
    };
    const insert = {
        counterparty_entity_id: entityId,
        account_type: accountType,
        is_default: Boolean(data.isDefault),
        is_active: true,
        account_holder: accountType === ACCOUNT_TYPES.BANK ? String(data.accountHolder).trim() : null,
        bank_name: accountType === ACCOUNT_TYPES.BANK ? String(data.bankName).trim() : null,
        account_number: accountType === ACCOUNT_TYPES.BANK ? String(data.accountNumber).trim() : null,
        cnaps_code: accountType === ACCOUNT_TYPES.BANK ? optStr(data.cnapsCode) : null,
        bank_region: accountType === ACCOUNT_TYPES.BANK ? optStr(data.bankRegion) : null,
        branch_name: accountType === ACCOUNT_TYPES.BANK ? optStr(data.branchName) : null,
        alipay_logon_id: accountType === ACCOUNT_TYPES.ALIPAY ? String(data.alipayLogonId).trim() : null,
        updated_at: new Date()
    };
    if (await hasCounterpartyAccountsTenantColumn()) {
        insert.tenant_id = entity.tenant_id || null;
    }

    const [aid] = await knex('counterparty_accounts').insert(insert);
    try {
        await logAction(userId, null, 'CREATE', 'CounterpartyAccount', String(aid), {
            entityId,
            accountType
        }, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    const row = await knex('counterparty_accounts').where('id', aid).first();
    return mapAccountRow(row, false);
}

export async function updateAccount(accountId, data, userId, userCanManageAll, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.updateAccount');
    let accQuery = knex('counterparty_accounts').where('id', accountId);
    if (await hasCounterpartyAccountsTenantColumn()) {
        accQuery = accQuery.andWhere('tenant_id', tid);
    }
    const acc = await accQuery.first();
    if (!acc) throw new Error('Account not found');
    await assertEntityAccess(acc.counterparty_entity_id, userId, userCanManageAll, tid);
    const patch = { updated_at: new Date() };
    if (data.isDefault != null) patch.is_default = Boolean(data.isDefault);
    if (data.isActive != null) patch.is_active = Boolean(data.isActive);
    if (data.accountHolder != null) patch.account_holder = String(data.accountHolder).trim() || null;
    if (data.bankName != null) patch.bank_name = String(data.bankName).trim() || null;
    if (data.accountNumber != null) patch.account_number = String(data.accountNumber).trim() || null;
    if (data.cnapsCode != null) patch.cnaps_code = String(data.cnapsCode).trim() || null;
    if (data.bankRegion != null) patch.bank_region = String(data.bankRegion).trim() || null;
    if (data.branchName != null) patch.branch_name = String(data.branchName).trim() || null;
    if (data.alipayLogonId != null) patch.alipay_logon_id = String(data.alipayLogonId).trim() || null;
    let updateQuery = knex('counterparty_accounts').where('id', accountId);
    if (await hasCounterpartyAccountsTenantColumn()) {
        updateQuery = updateQuery.andWhere('tenant_id', tid);
    }
    await updateQuery.update(patch);
    try {
        await logAction(userId, null, 'UPDATE', 'CounterpartyAccount', String(accountId), { entityId: acc.counterparty_entity_id }, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    let rowQuery = knex('counterparty_accounts').where('id', accountId);
    if (await hasCounterpartyAccountsTenantColumn()) {
        rowQuery = rowQuery.andWhere('tenant_id', tid);
    }
    const row = await rowQuery.first();
    return mapAccountRow(row, false);
}

/**
 * Resolve entity + account for advance submit; ensures entity is active and belongs to tenant.
 * Counterparties are shared within a tenant - any member can use any counterparty.
 */
export async function resolveCounterpartyForAdvanceSubmit(advanceUserId, entityId, accountId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.resolveCounterpartyForAdvanceSubmit');
    let entityQuery = knex('counterparty_entities').where('id', entityId);
    if (await hasCounterpartyEntitiesTenantColumn()) {
        entityQuery = entityQuery.andWhere('tenant_id', tid);
    }
    const entity = await entityQuery.first();
    if (!entity || !entity.is_active) {
        const err = new Error('Counterparty entity not found or inactive');
        err.statusCode = 400;
        throw err;
    }
    let accountQuery = knex('counterparty_accounts')
        .where('id', accountId)
        .where('counterparty_entity_id', entityId);
    if (await hasCounterpartyAccountsTenantColumn()) {
        accountQuery = accountQuery.andWhere('tenant_id', tid);
    }
    const account = await accountQuery.first();
    if (!account || !account.is_active) {
        const err = new Error('Counterparty account not found or inactive');
        err.statusCode = 400;
        throw err;
    }
    return { entity, account };
}

export const EXPORT_KIND = 'dsphere_counterparty_export';
export const EXPORT_VERSION = 1;
const MAX_IMPORT_ENTITIES = 200;
const MAX_ACCOUNTS_PER_ENTITY = 50;

/**
 * JSON snapshot for backup / migration. Exports all counterparties within tenant.
 * Does not include DB ids so imports always create new rows.
 */
export async function buildExportPayload(userId, userCanManageAll, tenantId = null) {
    const tid = requireTenantId(tenantId, 'counterparty.buildExportPayload');
    let q = knex('counterparty_entities')
        .select('id', 'entity_type', 'name', 'remark', 'is_active')
        .orderBy('id', 'asc');
    if (await hasCounterpartyEntitiesTenantColumn()) {
        q = q.where('tenant_id', tid);
    }
    const entityRows = await q;
    const entities = [];
    for (const e of entityRows) {
        let accQuery = knex('counterparty_accounts')
            .where('counterparty_entity_id', e.id)
            .orderBy('id', 'asc');
        if (await hasCounterpartyAccountsTenantColumn()) {
            accQuery = accQuery.andWhere('tenant_id', tid);
        }
        const accRows = await accQuery;
        const accounts = accRows.map((a) => ({
            accountType: a.account_type,
            isDefault: Boolean(a.is_default),
            isActive: Boolean(a.is_active),
            accountHolder: a.account_holder,
            bankName: a.bank_name,
            accountNumber: a.account_number,
            cnapsCode: a.cnaps_code,
            bankRegion: a.bank_region,
            branchName: a.branch_name,
            alipayLogonId: a.alipay_logon_id
        }));
        entities.push({
            entityType: e.entity_type,
            name: e.name,
            remark: e.remark,
            isActive: Boolean(e.is_active),
            accounts
        });
    }
    return {
        kind: EXPORT_KIND,
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        entities
    };
}

function validateImportEntityRow(row, allowExtendedTypes) {
    const entityType = String(row.entityType || row.entity_type || '').trim();
    if (!Object.values(ENTITY_TYPES).includes(entityType)) {
        throw new Error(`Invalid entity type: ${entityType || '(empty)'}`);
    }
    if (!allowExtendedTypes && entityType === ENTITY_TYPES.SUPPLIER) {
        throw new Error('SUPPLIER entities require extended permission');
    }
    const name = String(row.name || '').trim();
    const remark = String(row.remark || '').trim();
    if (!name) throw new Error('Name is required');
    if (!remark) throw new Error('Remark is required');
    return { entityType, name, remark, isActive: row.isActive !== false };
}

function validateImportAccountRow(a) {
    const accountType = String(a.accountType || a.account_type || '').trim();
    if (!Object.values(ACCOUNT_TYPES).includes(accountType)) {
        throw new Error(`Invalid account type: ${accountType}`);
    }
    if (a.isActive === false) return null;
    if (accountType === ACCOUNT_TYPES.BANK) {
        if (!String(a.accountHolder || '').trim()) throw new Error('Bank account: account holder is required');
        if (!String(a.bankName || '').trim()) throw new Error('Bank account: bank name is required');
        if (!String(a.accountNumber || '').trim()) throw new Error('Bank account: account number is required');
        const opt = (v) => {
            const s = String(v ?? '').trim();
            return s ? s : null;
        };
        return {
            accountType: ACCOUNT_TYPES.BANK,
            isDefault: Boolean(a.isDefault),
            account_holder: String(a.accountHolder || '').trim(),
            bank_name: String(a.bankName || '').trim(),
            account_number: String(a.accountNumber || '').trim(),
            cnaps_code: opt(a.cnapsCode ?? a.cnaps_code),
            bank_region: opt(a.bankRegion ?? a.bank_region),
            branch_name: opt(a.branchName ?? a.branch_name),
            alipay_logon_id: null
        };
    }
    if (!String(a.alipayLogonId || a.alipay_logon_id || '').trim()) {
        throw new Error('Alipay account: alipay logon id is required');
    }
    return {
        accountType: ACCOUNT_TYPES.ALIPAY,
        isDefault: Boolean(a.isDefault),
        account_holder: null,
        bank_name: null,
        account_number: null,
        cnaps_code: null,
        bank_region: null,
        branch_name: null,
        alipay_logon_id: String(a.alipayLogonId || a.alipay_logon_id).trim()
    };
}

/**
 * Import entities + accounts as new rows (current user as owner).
 * @param {object} body - Full export object or `{ entities: [...] }`
 */
export async function importSnapshot(userId, _userCanManageAll, body, { allowExtendedTypes = false, tenantId = null } = {}) {
    const tid = requireTenantId(tenantId, 'counterparty.importSnapshot');
    const root = body && typeof body === 'object' ? body : {};
    const items = Array.isArray(root.entities)
        ? root.entities
        : Array.isArray(body)
          ? body
          : null;
    if (!items) {
        const err = new Error('Invalid import: expected JSON with an "entities" array');
        err.statusCode = 400;
        throw err;
    }
    if (root.kind != null && String(root.kind) !== '' && root.kind !== EXPORT_KIND) {
        const err = new Error('Unrecognized export kind');
        err.statusCode = 400;
        throw err;
    }
    if (items.length > MAX_IMPORT_ENTITIES) {
        const err = new Error(`Too many entities (max ${MAX_IMPORT_ENTITIES})`);
        err.statusCode = 400;
        throw err;
    }

    const summary = {
        entitiesCreated: 0,
        accountsCreated: 0,
        errors: /** @type {{ index: number; message: string }[]} */ ([])
    };

    for (let i = 0; i < items.length; i++) {
        const row = items[i];
        try {
            const { entityType, name, remark, isActive } = validateImportEntityRow(row, allowExtendedTypes);
            const accountsIn = Array.isArray(row.accounts) ? row.accounts : [];
            if (accountsIn.length > MAX_ACCOUNTS_PER_ENTITY) {
                throw new Error(`Too many accounts (max ${MAX_ACCOUNTS_PER_ENTITY})`);
            }

            await knex.transaction(async (trx) => {
                const canScopeEntities = await hasCounterpartyEntitiesTenantColumn();
                const entityInsert = {
                    entity_type: entityType,
                    name,
                    remark,
                    created_by_user_id: userId,
                    is_active: isActive,
                    updated_at: new Date()
                };
                if (canScopeEntities) {
                    entityInsert.tenant_id = tid;
                }
                const [eid] = await trx('counterparty_entities').insert(entityInsert);

                for (const raw of accountsIn) {
                    const parsed = validateImportAccountRow(raw);
                    if (!parsed) continue;
                    const canScopeAccounts = await hasCounterpartyAccountsTenantColumn();
                    const accountInsert = {
                        counterparty_entity_id: eid,
                        account_type: parsed.accountType,
                        is_default: parsed.isDefault,
                        is_active: true,
                        account_holder: parsed.account_holder,
                        bank_name: parsed.bank_name,
                        account_number: parsed.account_number,
                        cnaps_code: parsed.cnaps_code,
                        bank_region: parsed.bank_region,
                        branch_name: parsed.branch_name,
                        alipay_logon_id: parsed.alipay_logon_id,
                        updated_at: new Date()
                    };
                    if (canScopeAccounts) {
                        accountInsert.tenant_id = tid;
                    }
                    await trx('counterparty_accounts').insert(accountInsert);
                    summary.accountsCreated += 1;
                }
                summary.entitiesCreated += 1;
            });
        } catch (e) {
            summary.errors.push({
                index: i,
                message: e.message || String(e)
            });
        }
    }

    try {
        await logAction(userId, null, 'IMPORT', 'CounterpartyEntity', 'bulk', {
            entitiesCreated: summary.entitiesCreated,
            accountsCreated: summary.accountsCreated,
            errorCount: summary.errors.length
        }, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }

    return summary;
}
