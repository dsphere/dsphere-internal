import pool from '../../db.js';
import { encrypt, decrypt } from '../../encryption.js';

const KEY_NAMES = {
    accountsJson: 'alipay_accounts_json',
    appIdCipher: 'alipay_app_id_ciphertext',
    privateKeyCipher: 'alipay_private_key_ciphertext',
    publicKeyCipher: 'alipay_public_key_ciphertext',
    gateway: 'alipay_gateway',
    notifyUrl: 'alipay_notify_url',
};

const LEGACY_KEYS = [
    KEY_NAMES.appIdCipher,
    KEY_NAMES.privateKeyCipher,
    KEY_NAMES.publicKeyCipher,
    KEY_NAMES.gateway,
    KEY_NAMES.notifyUrl,
];

const normalizePlain = (raw) => String(raw || '').trim();
const normalizeKeyValue = (raw) => String(raw || '').replace(/\s+/g, '');
const normalizeId = (raw) => String(raw || '').trim();
const isHttpsUrl = (value) => /^https:\/\//i.test(String(value || ''));

const decryptAccount = async (account = {}) => {
    const appId = account.app_id_ciphertext ? normalizePlain(await decrypt(account.app_id_ciphertext, null)) : '';
    const privateKey = account.private_key_ciphertext ? normalizeKeyValue(await decrypt(account.private_key_ciphertext, null)) : '';
    const publicKey = account.public_key_ciphertext ? normalizeKeyValue(await decrypt(account.public_key_ciphertext, null)) : '';
    return {
        id: normalizeId(account.id),
        name: normalizePlain(account.name),
        app_id: appId,
        private_key: privateKey,
        public_key: publicKey,
        gateway: normalizePlain(account.gateway),
        notify_url: normalizePlain(account.notify_url),
        is_active: Boolean(account.is_active),
    };
};

const readLegacySingleSettings = async (valueByKey) => {
    const appIdCipher = valueByKey.get(KEY_NAMES.appIdCipher) || '';
    const privateKeyCipher = valueByKey.get(KEY_NAMES.privateKeyCipher) || '';
    const publicKeyCipher = valueByKey.get(KEY_NAMES.publicKeyCipher) || '';
    if (!appIdCipher || !privateKeyCipher || !publicKeyCipher) return [];

    const appId = normalizePlain(await decrypt(appIdCipher, null));
    const privateKey = normalizeKeyValue(await decrypt(privateKeyCipher, null));
    const publicKey = normalizeKeyValue(await decrypt(publicKeyCipher, null));
    if (!appId || !privateKey || !publicKey) return [];

    return [{
        id: 'legacy-default',
        name: 'Legacy Default',
        app_id: appId,
        private_key: privateKey,
        public_key: publicKey,
        gateway: normalizePlain(valueByKey.get(KEY_NAMES.gateway) || ''),
        notify_url: normalizePlain(valueByKey.get(KEY_NAMES.notifyUrl) || ''),
        is_active: true,
    }];
};

const buildSettingsFromRows = async (rows) => {
    const valueByKey = new Map((rows || []).map((row) => [String(row.key_name), String(row.value || '')]));
    const accountsJsonRaw = valueByKey.get(KEY_NAMES.accountsJson) || '';
    if (accountsJsonRaw) {
        try {
            const parsed = JSON.parse(accountsJsonRaw);
            const accountsRaw = Array.isArray(parsed?.accounts) ? parsed.accounts : [];
            const accounts = [];
            for (const account of accountsRaw) {
                const normalized = await decryptAccount(account || {});
                if (normalized.id) accounts.push(normalized);
            }
            const active = accounts.find((account) => account.is_active);
            return {
                accounts,
                active_account_id: active ? active.id : null,
            };
        } catch {
            return { accounts: [], active_account_id: null };
        }
    }

    const legacyAccounts = await readLegacySingleSettings(valueByKey);
    const activeLegacy = legacyAccounts.find((account) => account.is_active);
    return {
        accounts: legacyAccounts,
        active_account_id: activeLegacy ? activeLegacy.id : null,
    };
};

export async function getAlipaySettings() {
    const keys = [KEY_NAMES.accountsJson, ...LEGACY_KEYS];
    const placeholders = keys.map(() => '?').join(', ');
    const [rows] = await pool.execute(
        `SELECT key_name, value
         FROM operation_platform_config
         WHERE key_name IN (${placeholders})`,
        keys
    );
    return buildSettingsFromRows(rows);
}

export async function getActiveAlipaySettings() {
    const settings = await getAlipaySettings();
    const active = (settings.accounts || []).find((account) => account.is_active);
    if (!active) return null;
    return {
        app_id: active.app_id,
        private_key: active.private_key,
        public_key: active.public_key,
        gateway: active.gateway,
        notify_url: active.notify_url,
    };
}

export async function assertAlipaySettingsConfigured() {
    const settings = await getActiveAlipaySettings();
    const complete = Boolean(
        settings?.app_id
        && settings?.private_key
        && settings?.public_key
        && settings?.gateway
        && settings?.notify_url
    );
    return { complete, settings };
}

export async function updateAlipaySettings(payload = {}) {
    const inputAccounts = Array.isArray(payload.accounts) ? payload.accounts : [];
    if (!inputAccounts.length) {
        throw new Error('accounts is required and must contain at least one account');
    }

    const encryptedAccounts = [];
    for (const accountRaw of inputAccounts) {
        const id = normalizeId(accountRaw?.id);
        const name = normalizePlain(accountRaw?.name);
        const appId = normalizePlain(accountRaw?.app_id);
        const privateKey = normalizeKeyValue(accountRaw?.private_key);
        const publicKey = normalizeKeyValue(accountRaw?.public_key);
        const gateway = normalizePlain(accountRaw?.gateway);
        const notifyUrl = normalizePlain(accountRaw?.notify_url);
        const isActive = Boolean(accountRaw?.is_active);

        if (!id) throw new Error('Each account must include id');
        if (!name) throw new Error('Each account must include name');
        if (!appId || !privateKey || !publicKey || !gateway || !notifyUrl) {
            throw new Error('Each account requires app_id, private_key, public_key, gateway, and notify_url');
        }
        if (!isHttpsUrl(gateway)) throw new Error('Each account gateway must start with https://');
        if (!isHttpsUrl(notifyUrl)) throw new Error('Each account notify_url must start with https://');

        const appIdCipher = await encrypt(appId, null);
        const privateKeyCipher = await encrypt(privateKey, null);
        const publicKeyCipher = await encrypt(publicKey, null);

        encryptedAccounts.push({
            id,
            name,
            app_id_ciphertext: appIdCipher,
            private_key_ciphertext: privateKeyCipher,
            public_key_ciphertext: publicKeyCipher,
            gateway,
            notify_url: notifyUrl,
            is_active: isActive,
        });
    }

    const activeAccounts = encryptedAccounts.filter((account) => account.is_active);
    if (activeAccounts.length !== 1) {
        throw new Error('Exactly one AliPay account must be active');
    }

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.execute(
            `INSERT INTO operation_platform_config (key_name, value)
             VALUES (?, ?)
             ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()`,
            [
                KEY_NAMES.accountsJson,
                JSON.stringify({ version: 1, accounts: encryptedAccounts }),
            ]
        );
        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }

    return getAlipaySettings();
}
