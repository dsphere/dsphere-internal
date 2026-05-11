/**
 * Migration: Insert Feishu automation default settings
 * Seeds system_settings with global toggles and defaults for PRD 055/056/057.
 */

const SETTINGS = [
    { setting_key: 'feishu_automation_project_enabled', setting_value: 'true' },
    { setting_key: 'feishu_automation_iteration_enabled', setting_value: 'true' },
    { setting_key: 'feishu_automation_personal_digest_enabled', setting_value: 'true' },
    { setting_key: 'feishu_automation_health_snapshot_enabled', setting_value: 'false' },
    { setting_key: 'feishu_automation_realtime_alerts_enabled', setting_value: 'true' },
    { setting_key: 'feishu_project_progress_interval_default', setting_value: '1' },
    { setting_key: 'feishu_automation_timezone', setting_value: 'Asia/Shanghai' },
    { setting_key: 'feishu_personal_digest_channel', setting_value: 'p2p' },
];

export const up = async function (knex) {
    for (const row of SETTINGS) {
        const existing = await knex('system_settings')
            .where('setting_key', row.setting_key)
            .first();
        if (!existing) {
            await knex('system_settings').insert(row);
        }
    }
};

export const down = async function (knex) {
    const keys = SETTINGS.map(s => s.setting_key);
    await knex('system_settings').whereIn('setting_key', keys).del();
};
