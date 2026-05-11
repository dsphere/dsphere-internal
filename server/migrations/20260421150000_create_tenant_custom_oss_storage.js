/**
 * Tenant custom Aliyun OSS (BYOK) configuration — separate from system_settings.
 * Access keys stored as v1 ciphertext (per-tenant AES key via tenantKeyService).
 */
const CUSTOM_KEYS = ['oss_region', 'oss_endpoint', 'oss_bucket', 'oss_access_key_id', 'oss_access_key_secret'];

export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('tenant_custom_oss_storage');
    if (exists) return;

    await knex.schema.createTable('tenant_custom_oss_storage', (table) => {
        table.increments('id').unsigned().primary();
        table.string('tenant_id', 36).notNullable();
        table.string('region', 128).notNullable().defaultTo('oss-cn-hangzhou');
        table.string('endpoint', 512).nullable();
        table.string('bucket', 255).notNullable();
        table.text('access_key_id_ciphertext').notNullable();
        table.text('access_key_secret_ciphertext').notNullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
        table.unique(['tenant_id'], 'uq_tenant_custom_oss_storage_tenant_id');
        table.foreign('tenant_id').references('id').inTable('tenants').onDelete('CASCADE');
    });

    const { encrypt } = await import('../encryption.js');
    const pool = (await import('../db.js')).default;
    const { decrypt } = await import('../encryption.js');

    const [rows] = await pool.execute(
        `SELECT tenant_id, setting_key, setting_value FROM system_settings
         WHERE setting_key IN (?,?,?,?,?)`,
        CUSTOM_KEYS
    );

    const byTenant = new Map();
    for (const r of rows || []) {
        const tid = r.tenant_id;
        if (!byTenant.has(tid)) byTenant.set(tid, {});
        byTenant.get(tid)[r.setting_key] = r.setting_value;
    }

    const migratedTenants = [];

    for (const [tenantId, m] of byTenant) {
        const bucket = m.oss_bucket != null && String(m.oss_bucket).trim() !== '' ? String(m.oss_bucket).trim() : '';
        const rawAk = m.oss_access_key_id;
        const rawSk = m.oss_access_key_secret;
        if (!bucket || rawAk == null || String(rawAk).trim() === '' || rawSk == null || String(rawSk).trim() === '') {
            continue;
        }

        const region = m.oss_region != null && String(m.oss_region).trim() !== ''
            ? String(m.oss_region).trim()
            : 'oss-cn-hangzhou';
        const endpoint =
            m.oss_endpoint != null && String(m.oss_endpoint).trim() !== ''
                ? String(m.oss_endpoint).trim()
                : null;

        const plainAk = await migratePlainCredential(String(rawAk), tenantId, decrypt);
        const plainSk = await migratePlainCredential(String(rawSk), tenantId, decrypt);
        if (!plainAk || !plainSk) continue;

        const akCipher = await encrypt(plainAk, tenantId);
        const skCipher = await encrypt(plainSk, tenantId);

        await knex('tenant_custom_oss_storage').insert({
            tenant_id: tenantId,
            region,
            endpoint,
            bucket,
            access_key_id_ciphertext: akCipher,
            access_key_secret_ciphertext: skCipher,
        });
        migratedTenants.push(tenantId);
    }

    for (const tenantId of migratedTenants) {
        await knex('system_settings')
            .where('tenant_id', tenantId)
            .whereIn('setting_key', CUSTOM_KEYS)
            .delete();
    }
};

/**
 * Best-effort: legacy system_settings values may be plaintext, global ciphertext, or v1 tenant ciphertext.
 */
async function migratePlainCredential(stored, tenantId, decryptFn) {
    if (!stored) return '';
    let out = await decryptFn(stored, tenantId);
    if (out === stored && stored.includes(':')) {
        out = await decryptFn(stored, null);
    }
    return out || '';
}

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenant_custom_oss_storage');
};
