import prisma from '../../utils/prisma.js';
import { createLogger } from '../../utils/logger.js';
import { logAction } from '../../modules/audit/audit.service.js';
import { sendEmail } from '../../emailService.js';
import { getAliyunPackages } from './aliyunBilling.service.js';
import {
  ALIYUN_BALANCE_ALERT_LAST_RUN_KEY,
  ALIYUN_BALANCE_ALERT_RULES_KEY,
  ALIYUN_BALANCE_ALERT_SCHEDULE_KEY,
  ALIYUN_BALANCE_ALERT_STATE_KEY,
  ALIYUN_COMMODITY_MAP_KEY,
  TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET,
} from '../settings/tenantAliyunBalanceSettingsColumns.js';

export {
  ALIYUN_BALANCE_ALERT_LAST_RUN_KEY,
  ALIYUN_BALANCE_ALERT_RULES_KEY,
  ALIYUN_BALANCE_ALERT_SCHEDULE_KEY,
  ALIYUN_BALANCE_ALERT_STATE_KEY,
  ALIYUN_COMMODITY_MAP_KEY,
} from '../settings/tenantAliyunBalanceSettingsColumns.js';

const logger = createLogger('ALIYUN_BALANCE_ALERT');
const _isDebugEnabled = () => String(process.env.ALIYUN_ALERT_DEBUG || '').toLowerCase() === 'true';

const DEFAULT_ALERT_SCHEDULE = {
    enabled: true,
    mode: 'hourly',
    minute: 15,
    hour: 9,
    intervalMinutes: 10
};

const toPositiveNumber = (value) => {
    const normalized = String(value ?? '').replace(/,/g, '').trim();
    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const dedupeStrings = (values = []) => Array.from(new Set(
    (Array.isArray(values) ? values : [])
        .map((item) => String(item || '').trim())
        .filter(Boolean)
));

const buildContextKey = (customerId, credentialId, commodityCode) => {
    return `${String(customerId).trim()}::${String(credentialId).trim()}::${String(commodityCode).trim()}`;
};

const parseStoredJson = (rawValue, fallbackValue) => {
    if (!rawValue) return fallbackValue;
    try {
        const parsed = JSON.parse(rawValue);
        return parsed ?? fallbackValue;
    } catch (error) {
        logger.warn('Failed to parse stored alert json', {
            error: error.message,
            rawPreview: String(rawValue).slice(0, 120)
        });
        return fallbackValue;
    }
};

const clampNumber = (value, min, max, fallbackValue) => {
    const parsed = Number.parseInt(String(value ?? ''), 10);
    if (!Number.isFinite(parsed)) return fallbackValue;
    if (parsed < min) return min;
    if (parsed > max) return max;
    return parsed;
};

const normalizeRuleRow = (rule) => {
    const commodityCode = String(rule?.commodityCode || '').trim();
    const threshold = toPositiveNumber(rule?.threshold);
    if (!commodityCode) return null;
    return {
        commodityCode,
        threshold
    };
};

const normalizeConfigEntry = (entry) => {
    const customerId = String(entry?.customerId || '').trim();
    const credentialId = String(entry?.credentialId || '').trim();
    if (!customerId || !credentialId) return null;

    const recipientUserIds = dedupeStrings(entry?.recipientUserIds);
    const rules = (Array.isArray(entry?.rules) ? entry.rules : [])
        .map(normalizeRuleRow)
        .filter(Boolean);

    return {
        customerId,
        credentialId,
        recipientUserIds,
        rules,
        updatedAt: entry?.updatedAt || new Date().toISOString()
    };
};

const normalizeScheduleConfig = (value) => {
    const enabled = value?.enabled !== false;
    const normalizedMode = String(value?.mode || DEFAULT_ALERT_SCHEDULE.mode).trim().toLowerCase();
    const mode = normalizedMode === 'daily'
        ? 'daily'
        : normalizedMode === 'interval'
            ? 'interval'
            : 'hourly';

    return {
        enabled,
        mode,
        minute: clampNumber(value?.minute, 0, 59, DEFAULT_ALERT_SCHEDULE.minute),
        hour: clampNumber(value?.hour, 0, 23, DEFAULT_ALERT_SCHEDULE.hour),
        intervalMinutes: clampNumber(value?.intervalMinutes, 1, 59, DEFAULT_ALERT_SCHEDULE.intervalMinutes)
    };
};

const getSystemSettingRow = async (settingKey, tenantId) => {
    if (!tenantId) return null;
    if (TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET.has(settingKey)) {
        const row = await prisma.tenant_aliyun_balance_settings.findUnique({
            where: { tenant_id: tenantId },
            select: { [settingKey]: true }
        });
        if (!row) return null;
        return { setting_value: row[settingKey] };
    }
    const row = await prisma.system_settings.findUnique({
        where: { tenant_id: tenantId },
        select: { [settingKey]: true }
    });
    if (!row) return null;
    return { setting_value: row[settingKey] };
};

const upsertSystemSetting = async (settingKey, settingValue, tenantId) => {
    if (!tenantId) throw new Error('tenantId required for upsertSystemSetting');
    if (TENANT_ALIYUN_BALANCE_SETTINGS_FIELD_SET.has(settingKey)) {
        return prisma.tenant_aliyun_balance_settings.upsert({
            where: { tenant_id: tenantId },
            update: { [settingKey]: settingValue },
            create: { tenant_id: tenantId, [settingKey]: settingValue }
        });
    }
    return prisma.system_settings.upsert({
        where: { tenant_id: tenantId },
        update: { [settingKey]: settingValue },
        create: { tenant_id: tenantId, [settingKey]: settingValue }
    });
};

const loadAlertConfigList = async (tenantId) => {
    const row = await getSystemSettingRow(ALIYUN_BALANCE_ALERT_RULES_KEY, tenantId);
    const parsed = parseStoredJson(row?.setting_value, []);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeConfigEntry).filter(Boolean);
};

const saveAlertConfigList = async (list, tenantId) => {
    await upsertSystemSetting(ALIYUN_BALANCE_ALERT_RULES_KEY, JSON.stringify(list), tenantId);
};

export const getAliyunBalanceAlertSchedule = async () => {
    const row = await getSystemSettingRow(ALIYUN_BALANCE_ALERT_SCHEDULE_KEY);
    return normalizeScheduleConfig(parseStoredJson(row?.setting_value, DEFAULT_ALERT_SCHEDULE));
};

export const shouldRunAliyunBalanceAlertAt = async (date = new Date()) => {
    const schedule = await getAliyunBalanceAlertSchedule();
    if (!schedule.enabled) {
        return { shouldRun: false, schedule };
    }

    const currentMinute = date.getMinutes();
    const currentHour = date.getHours();
    const minuteMatches = schedule.mode === 'interval'
        ? (currentMinute % schedule.intervalMinutes === 0)
        : currentMinute === schedule.minute;
    const hourMatches = schedule.mode === 'daily' ? currentHour === schedule.hour : true;

    return {
        shouldRun: minuteMatches && hourMatches,
        schedule
    };
};

const loadAlertState = async (tenantId) => {
    const row = await getSystemSettingRow(ALIYUN_BALANCE_ALERT_STATE_KEY, tenantId);
    const parsed = parseStoredJson(row?.setting_value, {});
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
};

const saveAlertState = async (state, tenantId) => {
    await upsertSystemSetting(ALIYUN_BALANCE_ALERT_STATE_KEY, JSON.stringify(state), tenantId);
};

const saveLastRunInfo = async (payload, tenantId) => {
    await upsertSystemSetting(ALIYUN_BALANCE_ALERT_LAST_RUN_KEY, JSON.stringify(payload), tenantId);
};

const loadCommodityCodeMap = async (tenantId) => {
    const row = await getSystemSettingRow(ALIYUN_COMMODITY_MAP_KEY, tenantId);
    const parsed = parseStoredJson(row?.setting_value, {});
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
    }
    return Object.entries(parsed)
        .filter(([key, value]) => key && typeof value === 'string')
        .reduce((acc, [key, value]) => {
            acc[String(key).trim()] = String(value).trim();
            return acc;
        }, {});
};

const ensureCredentialBelongsToCustomer = async (customerId, credentialId, tenantId) => {
    const where = {
        id: Number.parseInt(String(credentialId), 10),
        customer_id: Number.parseInt(String(customerId), 10),
        provider: 'Aliyun',
        ...(tenantId ? { tenant_id: tenantId } : {})
    };
    const credential = await prisma.cloud_credentials.findFirst({
        where,
        select: {
            id: true,
            access_key_id: true,
            region: true,
            remark: true
        }
    });

    if (!credential) {
        return null;
    }

    return credential;
};

export const getAliyunBalanceAlertConfig = async (customerId, credentialId, tenantId) => {
    const credential = await ensureCredentialBelongsToCustomer(customerId, credentialId, tenantId);
    if (!credential) {
        return {
            customerId: String(customerId),
            credentialId: String(credentialId),
            recipientUserIds: [],
            rules: []
        };
    }
    const configList = await loadAlertConfigList(tenantId);
    const current = configList.find((item) => item.customerId === String(customerId) && item.credentialId === String(credentialId));

    return current || {
        customerId: String(customerId),
        credentialId: String(credentialId),
        recipientUserIds: [],
        rules: []
    };
};

export const saveAliyunBalanceAlertConfig = async (customerId, credentialId, payload = {}, userId = '0', userName = 'System', tenantId) => {
    const credential = await ensureCredentialBelongsToCustomer(customerId, credentialId, tenantId);
    if (!credential) {
        return;
    }

    const nextEntry = normalizeConfigEntry({
        customerId,
        credentialId,
        recipientUserIds: payload?.recipientUserIds,
        rules: payload?.rules,
        updatedAt: new Date().toISOString()
    }) || {
        customerId: String(customerId),
        credentialId: String(credentialId),
        recipientUserIds: [],
        rules: [],
        updatedAt: new Date().toISOString()
    };

    const configList = await loadAlertConfigList(tenantId);
    const filtered = configList.filter((item) => !(item.customerId === nextEntry.customerId && item.credentialId === nextEntry.credentialId));

    if (nextEntry.recipientUserIds.length > 0 && nextEntry.rules.length > 0) {
        filtered.push(nextEntry);
    }

    await saveAlertConfigList(filtered, tenantId);
    const state = await loadAlertState(tenantId);
    Object.keys(state).forEach((key) => {
        if (!key.startsWith(`${String(customerId)}::${String(credentialId)}::`)) {
            return;
        }
        delete state[key];
    });
    await saveAlertState(state, tenantId);
    await logAction(userId, userName, 'UPDATE', 'AliyunBalanceAlert', `${customerId}:${credentialId}`, 'Updated Aliyun balance alert configuration', null, tenantId);

    return nextEntry;
};

const aggregatePackagesByCommodity = (packages = []) => {
    const grouped = new Map();

    packages.forEach((item) => {
        const commodityCode = String(item?.CommodityCode || '').trim();
        if (!commodityCode) return;

        const current = grouped.get(commodityCode) || {
            commodityCode,
            remainingAmount: 0,
            totalAmount: 0,
            packageCount: 0,
            packages: []
        };

        current.remainingAmount += toPositiveNumber(item?.RemainingAmount);
        current.totalAmount += toPositiveNumber(item?.TotalAmount);
        current.packageCount += 1;
        current.packages.push({
            instanceId: String(item?.InstanceId || ''),
            name: String(item?.Name || item?.Remark || item?.PackageType || item?.InstanceId || ''),
            remainingAmount: toPositiveNumber(item?.RemainingAmount),
            totalAmount: toPositiveNumber(item?.TotalAmount),
            status: String(item?.Status || '')
        });

        grouped.set(commodityCode, current);
    });

    return grouped;
};

const resolveRecipients = async (recipientUserIds = [], tenantId = null) => {
    const numericIds = dedupeStrings(recipientUserIds)
        .map((id) => Number.parseInt(id, 10))
        .filter((id) => Number.isFinite(id));

    if (numericIds.length === 0) return [];

    const where = {
        id: { in: numericIds },
        ...(tenantId ? { tenant_id: tenantId } : {})
    };
    const users = await prisma.users.findMany({
        where,
        select: {
            id: true,
            name: true,
            email: true
        }
    });

    return users
        .filter((user) => String(user?.email || '').trim())
        .map((user) => ({
            id: String(user.id),
            name: String(user.name || ''),
            email: String(user.email || '').trim()
        }));
};

const buildAlertEmailHtml = ({ customerName, credentialLabel, commodityCode, commodityLabel, threshold, aggregate }) => {
    const packageRows = aggregate.packages.map((item) => `
        <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;">${item.name || '-'}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;">${item.instanceId || '-'}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:right;">${item.remainingAmount}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;text-align:right;">${item.totalAmount}</td>
            <td style="padding:8px;border:1px solid #e5e7eb;">${item.status || '-'}</td>
        </tr>
    `).join('');

    return `
        <div style="font-family:Arial,sans-serif;color:#111827;line-height:1.6;">
            <h2 style="margin-bottom:12px;">阿里云余额告警</h2>
            <p>以下资源包聚合余额已达到告警阈值，请及时处理。</p>
            <div style="margin:16px 0;padding:12px 16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;">
                <div><strong>客户：</strong>${customerName}</div>
                <div><strong>凭证：</strong>${credentialLabel}</div>
                <div><strong>Commodity：</strong>${commodityLabel || commodityCode} (${commodityCode})</div>
                <div><strong>当前聚合剩余量：</strong>${aggregate.remainingAmount}</div>
                <div><strong>告警阈值：</strong>${threshold}</div>
                <div><strong>资源包数量：</strong>${aggregate.packageCount}</div>
            </div>
            <table style="border-collapse:collapse;width:100%;font-size:14px;">
                <thead>
                    <tr style="background:#f9fafb;">
                        <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;">名称</th>
                        <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;">实例 ID</th>
                        <th style="padding:8px;border:1px solid #e5e7eb;text-align:right;">剩余量</th>
                        <th style="padding:8px;border:1px solid #e5e7eb;text-align:right;">总量</th>
                        <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;">状态</th>
                    </tr>
                </thead>
                <tbody>${packageRows}</tbody>
            </table>
        </div>
    `;
};

export const runAliyunBalanceAlertCheck = async (tenantId) => {
    const configList = await loadAlertConfigList(tenantId);
    const activeContexts = configList.filter((item) => item.recipientUserIds.length > 0 && item.rules.length > 0);
    if (activeContexts.length === 0) {
        logger.info('No active Aliyun balance alert configurations');
        return { checked: 0, notified: 0 };
    }

    const state = await loadAlertState(tenantId);
    const commodityMap = await loadCommodityCodeMap(tenantId);
    logger.info('Aliyun balance alert check started', {
        contexts: activeContexts.length
    });
    let notified = 0;
    const packageCache = new Map();

    for (const context of activeContexts) {
        try {
            const contextKey = `${context.customerId}::${context.credentialId}`;
            logger.info('Aliyun balance alert polling context', {
                customerId: context.customerId,
                credentialId: context.credentialId,
                recipientCount: context.recipientUserIds.length,
                recipientUserIds: context.recipientUserIds,
                ruleCount: context.rules.length,
                rules: context.rules.map((rule) => ({
                    commodityCode: rule.commodityCode,
                    threshold: rule.threshold
                }))
            });

            if (!packageCache.has(contextKey)) {
                const customer = await prisma.customers.findUnique({
                    where: {
                        id: Number.parseInt(context.customerId, 10),
                        tenant_id: tenantId
                    },
                    select: { company_name: true, short_name: true, tenant_id: true }
                });
                const customerTenantId = customer?.tenant_id || tenantId;
                const [credential, packageResponse] = await Promise.all([
                    prisma.cloud_credentials.findFirst({
                        where: {
                            id: Number.parseInt(context.credentialId, 10),
                            customer_id: Number.parseInt(context.customerId, 10),
                            ...(customerTenantId ? { tenant_id: customerTenantId } : {})
                        },
                        select: { remark: true, access_key_id: true }
                    }),
                    getAliyunPackages(context.customerId, { credentialId: context.credentialId, tenantId: customerTenantId })
                ]);

                const aggregateMap = aggregatePackagesByCommodity(packageResponse?.Data?.Packages || []);
                logger.info('Aliyun balance alert packages aggregated', {
                    customerId: context.customerId,
                    credentialId: context.credentialId,
                    commodityCount: aggregateMap.size,
                    packageCount: packageResponse?.Data?.Packages?.length || 0
                });
                packageCache.set(contextKey, {
                    aggregateMap,
                    customerName: customer?.short_name || customer?.company_name || `Customer ${context.customerId}`,
                    credentialLabel: credential?.remark || credential?.access_key_id || `Credential ${context.credentialId}`,
                    tenantId: customerTenantId
                });
            }

            const contextData = packageCache.get(contextKey);
            logger.info('Aliyun balance alert context loaded', {
                customerId: context.customerId,
                credentialId: context.credentialId,
                rules: context.rules.length,
                recipientUserIds: context.recipientUserIds
            });
            const recipients = await resolveRecipients(context.recipientUserIds, contextData?.tenantId);
            if (recipients.length === 0) {
                logger.warn('Skipping Aliyun balance alert due to no valid recipient emails', context);
                continue;
            }
            logger.info('Aliyun balance alert recipients resolved', {
                customerId: context.customerId,
                credentialId: context.credentialId,
                recipientCount: recipients.length
            });

            for (const rule of context.rules) {
                const aggregate = contextData.aggregateMap.get(rule.commodityCode) || {
                    commodityCode: rule.commodityCode,
                    remainingAmount: 0,
                    totalAmount: 0,
                    packageCount: 0,
                    packages: []
                };
                const isBelowThreshold = aggregate.remainingAmount <= rule.threshold;
                const stateKey = buildContextKey(context.customerId, context.credentialId, rule.commodityCode);
                const previousState = state[stateKey] || {};
                logger.info('Aliyun balance alert rule evaluated', {
                    customerId: context.customerId,
                    credentialId: context.credentialId,
                    commodityCode: rule.commodityCode,
                    commodityLabel: commodityMap[rule.commodityCode] || rule.commodityCode,
                    remainingAmount: aggregate.remainingAmount,
                    threshold: rule.threshold,
                    packageCount: aggregate.packageCount,
                    previousStatus: previousState.status || 'none',
                    nextStatus: isBelowThreshold ? 'below' : 'above'
                });

                if (isBelowThreshold && previousState.status !== 'below') {
                    const commodityLabel = commodityMap[rule.commodityCode] || rule.commodityCode;
                    const subject = `[DSphere] 阿里云余额告警 - ${contextData.customerName} - ${commodityLabel} (${rule.commodityCode})`;
                    const html = buildAlertEmailHtml({
                        customerName: contextData.customerName,
                        credentialLabel: contextData.credentialLabel,
                        commodityCode: rule.commodityCode,
                        commodityLabel,
                        threshold: rule.threshold,
                        aggregate
                    });
                    const recipientEmails = recipients.map((item) => item.email).join(',');
                    await sendEmail(recipientEmails, subject, html);
                    notified += 1;
                    logger.info('Aliyun balance alert email sent', {
                        customerId: context.customerId,
                        credentialId: context.credentialId,
                        commodityCode: rule.commodityCode,
                        recipientCount: recipients.length,
                        remainingAmount: aggregate.remainingAmount,
                        threshold: rule.threshold
                    });
                } else {
                    logger.info('Aliyun balance alert email skipped', {
                        customerId: context.customerId,
                        credentialId: context.credentialId,
                        commodityCode: rule.commodityCode,
                        reason: isBelowThreshold ? 'already_below' : 'above_threshold'
                    });
                }

                state[stateKey] = {
                    status: isBelowThreshold ? 'below' : 'above',
                    lastRemainingAmount: aggregate.remainingAmount,
                    threshold: rule.threshold,
                    packageCount: aggregate.packageCount,
                    updatedAt: new Date().toISOString()
                };
            }
        } catch (error) {
            logger.error('Aliyun balance alert context check failed', error, {
                customerId: context.customerId,
                credentialId: context.credentialId
            });
        }
    }

    await saveAlertState(state, tenantId);
    await saveLastRunInfo({
        lastRunAt: new Date().toISOString(),
        checked: activeContexts.length,
        notified
    }, tenantId);
    return {
        checked: activeContexts.length,
        notified
    };
};
