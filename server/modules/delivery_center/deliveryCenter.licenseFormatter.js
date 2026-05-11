const parseConfigJson = (val) => {
  if (!val) return null;
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch { return null; }
  }
  return null;
};

function formatLicenseFeatures(configJson) {
  if (!configJson || typeof configJson !== 'object') return [];
  const features = [];
  for (const [key, value] of Object.entries(configJson)) {
    features.push({
      module: key,
      enabled: value === true || value === 'enabled' || value === '1',
      config: value
    });
  }
  return features;
}

function formatLicenseRecord(record) {
  const configObj = parseConfigJson(record.config_json);
  return {
    id: record.id,
    customerName: record.customer_name || '',
    resourceVersion: record.resource_version || '',
    resourceVersionId: record.resource_version_id,
    type: record.type || '',
    validFrom: record.valid_from,
    validUntil: record.valid_until,
    status: record.status || '',
    maxUsers: record.max_users ?? 0,
    maxOrgs: record.max_orgs ?? 0,
    configJson: configObj,
    licenseKey: record.license_key || '',
    features: formatLicenseFeatures(configObj),
    menuJson: record.menu_json || null,
    strategyJson: record.strategy_json || null,
  };
}

export { formatLicenseFeatures, formatLicenseRecord };
