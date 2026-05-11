/**
 * `tenant_oss_settings`: one row per tenant (storage mode, platform bucket id, temp OSS).
 * Excludes `tenant_custom_oss_storage` BYOK credentials.
 */
export const TENANT_OSS_SETTINGS_FIELD_KEYS = [
  'oss_storage_mode',
  'oss_platform_bucket_id',
  'temp_oss_access_key_id',
  'temp_oss_access_key_secret',
  'temp_oss_bucket',
  'temp_oss_region',
  'temp_oss_endpoint',
];

export const TENANT_OSS_SETTINGS_SECRET_KEYS = new Set(['temp_oss_access_key_id', 'temp_oss_access_key_secret']);

export const TENANT_OSS_SETTINGS_FIELD_SET = new Set(TENANT_OSS_SETTINGS_FIELD_KEYS);

export function isTenantOssSettingsField(key) {
  return typeof key === 'string' && TENANT_OSS_SETTINGS_FIELD_SET.has(key);
}
