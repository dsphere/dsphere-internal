import pool, { paginate } from './hr.repository.shared.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const error = new Error('Tenant context is required');
        error.code = 'TENANT_REQUIRED';
        throw error;
    }
    return normalized;
};

export const createHrAssetHardware = async (payload) => {
    await pool.query(
        `INSERT INTO hr_asset_hardware
         (id, name, asset_no, status, asset_type, category, model, color, screen_size, operation_system, chip_type, cost_currency, purchase_date, cost, owner, location, account, password, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.name,
            payload.assetNo,
            payload.status,
            payload.assetType,
            payload.category,
            payload.model || null,
            payload.color || null,
            payload.screenSize || null,
            payload.operationSystem || null,
            payload.chipType || null,
            payload.costCurrency || 'CNY',
            payload.purchaseDate || null,
            payload.cost || 0,
            payload.owner || null,
            payload.location || null,
            payload.account || null,
            payload.password || null,
            payload.notes || null,
            payload.createdBy || null
        ]
    );
};

export const updateHrAssetHardware = async (id, payload) => {
    await pool.query(
        `UPDATE hr_asset_hardware
         SET name = ?, asset_no = ?, status = ?, asset_type = ?, category = ?, model = ?, color = ?, screen_size = ?, operation_system = ?, chip_type = ?, cost_currency = ?, purchase_date = ?, cost, owner = ?, location = ?, account = ?, password = ?, notes = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.name,
            payload.assetNo,
            payload.status,
            payload.assetType,
            payload.category,
            payload.model || null,
            payload.color || null,
            payload.screenSize || null,
            payload.operationSystem || null,
            payload.chipType || null,
            payload.costCurrency || 'CNY',
            payload.purchaseDate || null,
            payload.cost || 0,
            payload.owner || null,
            payload.location || null,
            payload.account || null,
            payload.password || null,
            payload.notes || null,
            id
        ]
    );
};

export const findHrAssetHardwareById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT h.* FROM hr_asset_hardware h
         WHERE h.id = ?
           AND EXISTS (SELECT 1 FROM users u WHERE u.id = h.created_by AND u.tenant_id = ?)
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const findHrAssetHardwareByAssetNo = async (assetNo, excludeId = null) => {
    let query = 'SELECT * FROM hr_asset_hardware WHERE asset_no = ?';
    const params = [assetNo];
    if (excludeId != null) {
        query += ' AND id <> ?';
        params.push(excludeId);
    }
    query += ' LIMIT 1';
    const [rows] = await pool.query(query, params);
    return rows[0] || null;
};

export const listHrAssetHardware = async ({ status, category, assetType, owner, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    filters.push('EXISTS (SELECT 1 FROM users u WHERE u.id = h.created_by AND u.tenant_id = ?)');
    args.push(tid);
    if (status) { filters.push('status = ?'); args.push(status); }
    if (category) { filters.push('category = ?'); args.push(category); }
    if (assetType) { filters.push('asset_type = ?'); args.push(assetType); }
    if (owner) { filters.push('owner LIKE ?'); args.push(`%${owner}%`); }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT h.* FROM hr_asset_hardware h ${where} ORDER BY h.created_at DESC LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM hr_asset_hardware h ${where}`, args);
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const createHrAssetSoftware = async (payload) => {
    await pool.query(
        `INSERT INTO hr_asset_software
         (id, name, type, website, purchase_date, cost_currency, cost, expiration_date, account, password_enc, usage_description, owner, access_holder_ids, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.name,
            payload.type,
            payload.website || null,
            payload.purchaseDate || null,
            payload.costCurrency || 'CNY',
            payload.cost || 0,
            payload.expirationDate || null,
            payload.account || null,
            payload.passwordEnc || null,
            payload.usageDescription || null,
            payload.owner || null,
            payload.accessHolderIdsJson || null,
            payload.createdBy || null
        ]
    );
};

export const updateHrAssetSoftware = async (id, payload) => {
    await pool.query(
        `UPDATE hr_asset_software
         SET name = ?, type = ?, website = ?, purchase_date = ?, cost_currency = ?, cost, expiration_date = ?, account = ?, password_enc = ?, usage_description = ?, owner = ?, access_holder_ids = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.name,
            payload.type,
            payload.website || null,
            payload.purchaseDate || null,
            payload.costCurrency || 'CNY',
            payload.cost || 0,
            payload.expirationDate || null,
            payload.account || null,
            payload.passwordEnc || null,
            payload.usageDescription || null,
            payload.owner || null,
            payload.accessHolderIdsJson || null,
            id
        ]
    );
};

export const findHrAssetSoftwareById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT s.* FROM hr_asset_software s
         WHERE s.id = ?
           AND EXISTS (SELECT 1 FROM users u WHERE u.id = s.created_by AND u.tenant_id = ?)
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const listHrAssetSoftware = async ({ type, owner, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    filters.push('EXISTS (SELECT 1 FROM users u WHERE u.id = s.created_by AND u.tenant_id = ?)');
    args.push(tid);
    if (type) { filters.push('type = ?'); args.push(type); }
    if (owner) { filters.push('owner LIKE ?'); args.push(`%${owner}%`); }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT s.* FROM hr_asset_software s ${where} ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM hr_asset_software s ${where}`, args);
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const createHrAssetCertificate = async (payload) => {
    await pool.query(
        `INSERT INTO hr_asset_certificate
         (id, name, type, owner_entity, certified_date, effective_date, certificate_no, register_number, original_file_name, original_file_url, original_file_path, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.name,
            payload.type,
            payload.ownerEntity,
            payload.certifiedDate || null,
            payload.effectiveDate || null,
            payload.certificateNo || null,
            payload.registerNumber || null,
            payload.originalFileName || null,
            payload.originalFileUrl || null,
            payload.originalFilePath || null,
            payload.notes || null,
            payload.createdBy || null
        ]
    );
};

export const updateHrAssetCertificate = async (id, payload) => {
    await pool.query(
        `UPDATE hr_asset_certificate
         SET name = ?, type = ?, owner_entity = ?, certified_date = ?, effective_date = ?, certificate_no = ?, register_number = ?, original_file_name = ?, original_file_url = ?, original_file_path = ?, notes = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.name,
            payload.type,
            payload.ownerEntity,
            payload.certifiedDate || null,
            payload.effectiveDate || null,
            payload.certificateNo || null,
            payload.registerNumber || null,
            payload.originalFileName || null,
            payload.originalFileUrl || null,
            payload.originalFilePath || null,
            payload.notes || null,
            id
        ]
    );
};

export const findHrAssetCertificateById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT c.* FROM hr_asset_certificate c
         WHERE c.id = ?
           AND EXISTS (SELECT 1 FROM users u WHERE u.id = c.created_by AND u.tenant_id = ?)
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const listHrAssetCertificate = async ({ type, ownerEntity, name, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    filters.push('EXISTS (SELECT 1 FROM users u WHERE u.id = c.created_by AND u.tenant_id = ?)');
    args.push(tid);
    if (type) { filters.push('type = ?'); args.push(type); }
    if (ownerEntity) { filters.push('owner_entity = ?'); args.push(ownerEntity); }
    if (name) { filters.push('name LIKE ?'); args.push(`%${name}%`); }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT c.* FROM hr_asset_certificate c ${where} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM hr_asset_certificate c ${where}`, args);
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const createHrAssetPurchaseContract = async (payload) => {
    await pool.query(
        `INSERT INTO hr_asset_purchase_contract
         (id, seller_name, type, start_date, end_date, cost_currency, cost, requirement_fulfilled, contract_file_name, contract_file_url, contract_file_path, following_member, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.sellerName,
            payload.type,
            payload.startDate || null,
            payload.endDate || null,
            payload.costCurrency || 'CNY',
            payload.cost || 0,
            payload.requirementFulfilled ? 1 : 0,
            payload.contractFileName || null,
            payload.contractFileUrl || null,
            payload.contractFilePath || null,
            payload.followingMember || null,
            payload.notes || null,
            payload.createdBy || null
        ]
    );
};

export const updateHrAssetPurchaseContract = async (id, payload) => {
    await pool.query(
        `UPDATE hr_asset_purchase_contract
         SET seller_name = ?, type = ?, start_date = ?, end_date = ?, cost_currency = ?, cost = ?, requirement_fulfilled = ?, contract_file_name = ?, contract_file_url = ?, contract_file_path = ?, following_member = ?, notes = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.sellerName,
            payload.type,
            payload.startDate || null,
            payload.endDate || null,
            payload.costCurrency || 'CNY',
            payload.cost || 0,
            payload.requirementFulfilled ? 1 : 0,
            payload.contractFileName || null,
            payload.contractFileUrl || null,
            payload.contractFilePath || null,
            payload.followingMember || null,
            payload.notes || null,
            id
        ]
    );
};

export const findHrAssetPurchaseContractById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT p.* FROM hr_asset_purchase_contract p
         WHERE p.id = ?
           AND EXISTS (SELECT 1 FROM users u WHERE u.id = p.created_by AND u.tenant_id = ?)
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const listHrAssetPurchaseContract = async ({ type, followingMember, requirementFulfilled, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    filters.push('EXISTS (SELECT 1 FROM users u WHERE u.id = p.created_by AND u.tenant_id = ?)');
    args.push(tid);
    if (type) { filters.push('type = ?'); args.push(type); }
    if (followingMember) { filters.push('following_member LIKE ?'); args.push(`%${followingMember}%`); }
    if (requirementFulfilled !== undefined && requirementFulfilled !== null && requirementFulfilled !== '') {
        filters.push('requirement_fulfilled = ?');
        args.push(requirementFulfilled ? 1 : 0);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT p.* FROM hr_asset_purchase_contract p ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM hr_asset_purchase_contract p ${where}`, args);
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const createHrAssetReport = async (payload) => {
    await pool.query(
        `INSERT INTO hr_asset_report
         (id, name, type, following_member, date, file_name, file_url, file_path, description, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.name,
            payload.type,
            payload.followingMember || null,
            payload.date || null,
            payload.fileName || null,
            payload.fileUrl || null,
            payload.filePath || null,
            payload.description || null,
            payload.createdBy || null
        ]
    );
};

export const updateHrAssetReport = async (id, payload) => {
    await pool.query(
        `UPDATE hr_asset_report
         SET name = ?, type = ?, following_member = ?, date = ?, file_name = ?, file_url = ?, file_path = ?, description = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.name,
            payload.type,
            payload.followingMember || null,
            payload.date || null,
            payload.fileName || null,
            payload.fileUrl || null,
            payload.filePath || null,
            payload.description || null,
            id
        ]
    );
};

export const findHrAssetReportById = async (id, tenantId) => {
    const tid = requireTenantId(tenantId);
    const [rows] = await pool.query(
        `SELECT r.* FROM hr_asset_report r
         WHERE r.id = ?
           AND EXISTS (SELECT 1 FROM users u WHERE u.id = r.created_by AND u.tenant_id = ?)
         LIMIT 1`,
        [id, tid]
    );
    return rows[0] || null;
};

export const listHrAssetReport = async ({ type, followingMember, page, limit, tenantId }) => {
    const tid = requireTenantId(tenantId);
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    filters.push('EXISTS (SELECT 1 FROM users u WHERE u.id = r.created_by AND u.tenant_id = ?)');
    args.push(tid);
    if (type) { filters.push('type = ?'); args.push(type); }
    if (followingMember) { filters.push('following_member LIKE ?'); args.push(`%${followingMember}%`); }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT r.* FROM hr_asset_report r ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM hr_asset_report r ${where}`, args);
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};
