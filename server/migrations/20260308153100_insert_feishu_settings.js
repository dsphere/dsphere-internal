/**
 * Migration: Insert default feishu settings
 * Date: 2026-03-08
 * Description:
 * - Insert default feishu configuration keys to system_settings.
 * - All values are from DB only; credentials are empty and must be set via the settings page.
 * - Sensitive values (app_secret, encrypt_key, verification_token) will be encrypted when saved via API.
 */

export const up = async function (knex) {
    // Check if settings already exist
    const existingSettings = await knex('system_settings')
        .where('setting_key', 'like', 'feishu_%');

    if (existingSettings.length === 0) {
        // Insert keys with empty/default values only; no environment variables. Users set values in the settings page.
        const defaultSettings = [
            { setting_key: 'feishu_app_id', setting_value: '' },
            { setting_key: 'feishu_app_secret', setting_value: '' },
            { setting_key: 'feishu_encrypt_key', setting_value: '' },
            { setting_key: 'feishu_verification_token', setting_value: '' },
            { setting_key: 'feishu_card_template_id', setting_value: 'AAqKu8YkKDUMy' },
            { setting_key: 'feishu_progress_template_id', setting_value: 'AAqK695BCBtMo' },
            { setting_key: 'feishu_bot_enabled', setting_value: 'true' }
        ];

        await knex('system_settings').insert(defaultSettings);
        console.log('[Migration] Inserted default feishu settings (DB only, no env)');
    } else {
        console.log('[Migration] Feishu settings already exist, skipping');
    }
};

export const down = async function (knex) {
    await knex('system_settings')
        .where('setting_key', 'like', 'feishu_%')
        .del();
};
