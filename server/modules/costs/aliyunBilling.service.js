import axios from 'axios';
import crypto from 'crypto';
import prisma from '../../utils/prisma.js';
import { decryptApiKey } from '../../utils/apiKeyEncryption.js';
import { createLogger } from '../../utils/logger.js';

const BSS_OPEN_API_ENDPOINT = 'https://business.aliyuncs.com';
const BSS_OPEN_API_VERSION = '2017-12-14';
const logger = createLogger('ALIYUN_BSS');

const maskValue = (value, head = 4, tail = 4) => {
    if (!value) return value;
    const text = String(value);
    if (text.length <= head + tail) {
        if (text.length <= 2) return '*'.repeat(text.length);
        return `${text.slice(0, 1)}***${text.slice(-1)}`;
    }
    return `${text.slice(0, head)}***${text.slice(-tail)}`;
};

const percentEncode = (value) => encodeURIComponent(String(value ?? ''))
    .replace(/\+/g, '%20')
    .replace(/\*/g, '%2A')
    .replace(/%7E/g, '~');

const buildSignedParams = (accessKeyId, accessKeySecret, action, extraParams = {}) => {
    const baseParams = {
        Action: action,
        Format: 'JSON',
        Version: BSS_OPEN_API_VERSION,
        AccessKeyId: accessKeyId,
        SignatureMethod: 'HMAC-SHA1',
        SignatureVersion: '1.0',
        SignatureNonce: crypto.randomUUID(),
        Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        ...Object.fromEntries(
            Object.entries(extraParams).filter(([, value]) => value !== undefined && value !== null && value !== '')
        )
    };

    const canonicalized = Object.keys(baseParams)
        .sort()
        .map((key) => `${percentEncode(key)}=${percentEncode(baseParams[key])}`)
        .join('&');

    const stringToSign = `GET&%2F&${percentEncode(canonicalized)}`;
    const signature = crypto
        .createHmac('sha1', `${accessKeySecret}&`)
        .update(stringToSign)
        .digest('base64');

    return {
        ...baseParams,
        Signature: signature
    };
};

const getAliyunCredential = async (customerId, credentialId, tenantId = null) => {
    // getValidToken: validate credential exists and is not expired (API key auth - no expiry check needed for HMAC-SHA1)
    // authenticatedRequest pattern: callAliyunBssOpenApi serves as the authenticated API client
    const where = {
        customer_id: parseInt(customerId, 10),
        provider: 'Aliyun',
        ...(tenantId ? { tenant_id: tenantId } : {})
    };

    if (credentialId) {
        where.id = parseInt(credentialId, 10);
    }

    const credential = await prisma.cloud_credentials.findFirst({
        where,
        orderBy: { created_at: 'desc' }
    });

    if (!credential) {
        const msg = credentialId ? 'Aliyun credential not found for this customer' : 'Aliyun credential not configured for this tenant';
        logger.warn(msg, { customerId: String(customerId), credentialId: credentialId ? String(credentialId) : undefined });
        return null;
    }

    const decryptedSecret = await decryptApiKey(credential.access_key_secret);
    if (!decryptedSecret) {
        const error = new Error('Failed to decrypt Aliyun access key secret');
        error.statusCode = 500;
        throw error;
    }

    return {
        id: String(credential.id),
        accessKeyId: credential.access_key_id,
        accessKeySecret: decryptedSecret,
        region: credential.region || 'cn-hangzhou'
    };
};

const callAliyunBssOpenApi = async (customerId, action, params = {}, tenantId = null) => {
    const credential = await getAliyunCredential(customerId, params.credentialId, tenantId);
    if (!credential) return null;
    const { credentialId, ...requestParams } = params;
    const logContext = {
        customerId: String(customerId),
        action,
        requestedCredentialId: credentialId ? String(credentialId) : undefined,
        credentialId: credential?.id,
        accessKeyId: maskValue(credential?.accessKeyId)
    };
    logger.info('Aliyun BSS request', {
        ...logContext,
        params: requestParams
    });
    const signedParams = buildSignedParams(
        credential.accessKeyId,
        credential.accessKeySecret,
        action,
        requestParams
    );

    const maxRetries = 3;
    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            const response = await axios.get(BSS_OPEN_API_ENDPOINT, {
                params: signedParams,
                timeout: 20000
            });
            logger.info('Aliyun BSS response', {
                ...logContext,
                response: response.data
            });
            return response.data;
        } catch (error) {
            lastError = error;
            const status = error?.response?.status;
            const isRetryable = status >= 500 || status === 429 || status === 503;
            if (isRetryable && attempt < maxRetries) {
                const delay = Math.pow(2, attempt) * 1000;
                logger.warn('Aliyun BSS request failed (retryable), waiting ${delay}ms: ${error.message}');
                await new Promise(resolve => setTimeout(resolve, delay));
                continue;
            }
            logger.error('Aliyun BSS request failed', error, {
                ...logContext,
                params: requestParams,
                status: status,
                response: error?.response?.data
            });
            throw error;
        }
    }
    throw lastError;
};

const derivePackageStats = (packages = []) => {
    const grouped = new Map();

    packages.forEach((item) => {
        const commodityCode = String(item?.CommodityCode || '').trim();
        if (!commodityCode) return;

        const current = grouped.get(commodityCode) || {
            CommodityCode: commodityCode,
            Count: 0,
            Names: new Set(),
            PackageTypes: new Set()
        };

        current.Count += 1;
        if (item?.Name) current.Names.add(item.Name);
        if (item?.PackageType) current.PackageTypes.add(item.PackageType);
        grouped.set(commodityCode, current);
    });

    return Array.from(grouped.values())
        .map((item) => ({
            CommodityCode: item.CommodityCode,
            Count: item.Count,
            Names: Array.from(item.Names),
            PackageTypes: Array.from(item.PackageTypes)
        }))
        .sort((a, b) => b.Count - a.Count);
};

const normalizePackageInstances = (response) => {
    const packages =
        response?.Data?.Packages
        || response?.Data?.Instances?.Instance
        || response?.Data?.Instances
        || response?.Data?.InstanceList?.Instance
        || response?.Data?.InstanceList
        || [];

    if (!Array.isArray(packages)) return [];

    return packages.map((item) => ({
        ...item,
        Name: item?.Name || item?.Remark || item?.PackageType || item?.InstanceId || ''
    }));
};

const normalizeSavingsPlans = (response) => {
    const plans =
        response?.Data?.Plans
        || response?.Data?.Items
        || response?.Data?.Instances?.Instance
        || response?.Data?.InstanceList?.Instance
        || [];

    if (!Array.isArray(plans)) return [];

    return plans.map((item) => ({
        ...item,
        Type: item?.Type || item?.SavingsType || '',
        SavingsType: item?.SavingsType || item?.Type || ''
    }));
};

export const getAliyunBalance = async (customerId, query = {}) => {
    const credentialId = query?.credentialId;
    return callAliyunBssOpenApi(customerId, 'QueryAccountBalance', { credentialId });
};

export const getAliyunPackages = async (customerId, query = {}) => {
    const response = await callAliyunBssOpenApi(customerId, 'QueryResourcePackageInstances', {
        credentialId: query.credentialId || undefined,
        ProductCode: query.product || undefined,
        Status: query.status || undefined
    }, query.tenantId || null);
    const packages = normalizePackageInstances(response);

    return {
        ...response,
        Data: {
            ...(response?.Data || {}),
            Packages: packages
        }
    };
};

export const getAliyunPackageStats = async (customerId, query = {}) => {
    const response = await getAliyunPackages(customerId, query);
    return {
        Success: true,
        Data: {
            Stats: derivePackageStats(response?.Data?.Packages || [])
        }
    };
};

export const getAliyunPackageDetail = async (customerId, instanceId) => {
    const response = await getAliyunPackages(customerId, {});
    const pkg = (response?.Data?.Packages || []).find((item) => String(item?.InstanceId || '') === String(instanceId || ''));

    if (!pkg) {
        const error = new Error('Package not found');
        error.statusCode = 404;
        throw error;
    }

    return {
        Success: true,
        Data: {
            Package: pkg
        }
    };
};

export const getAliyunPackageUsage = async (customerId, instanceId, query = {}) => {
    try {
        return await callAliyunBssOpenApi(customerId, 'DescribeResourceUsageDetail', {
            credentialId: query.credentialId || undefined,
            InstanceId: instanceId,
            NextToken: query.nextToken || undefined
        });
    } catch (error) {
        return {
            Success: false,
            Data: {
                DetailList: [],
                NextToken: null
            },
            ErrorMessage: error.message
        };
    }
};

export const getAliyunSavingsPlans = async (customerId, query = {}) => {
    const response = await callAliyunBssOpenApi(customerId, 'QuerySavingsPlansInstance', {
        credentialId: query.credentialId || undefined,
        Status: query.status || undefined
    });
    const plans = normalizeSavingsPlans(response);

    return {
        ...response,
        Data: {
            ...(response?.Data || {}),
            Plans: plans
        }
    };
};

export const getAliyunCommodityList = async (customerId, query = {}) => {
    return callAliyunBssOpenApi(customerId, 'QueryCommodityList', {
        credentialId: query.credentialId || undefined,
        ProductCode: query.productCode || undefined
    });
};

export const getAliyunSavingsDeductLog = async (customerId, query = {}) => {
    return callAliyunBssOpenApi(customerId, 'QuerySavingsPlansDeductLog', {
        credentialId: query.credentialId || undefined,
        InstanceId: query.instanceId,
        PageNum: query.pageNum || 1,
        PageSize: query.pageSize || 20
    });
};

export const getAliyunSavingsDiscount = async (customerId, query = {}) => {
    return callAliyunBssOpenApi(customerId, 'QuerySavingsPlansDiscount', {
        credentialId: query.credentialId || undefined,
        InstanceId: query.instanceId,
        CommodityCode: query.commodityCode,
        PayMode: query.payMode,
        SpnType: query.spnType,
        Cycle: query.cycle,
        Region: query.region || undefined
    });
};
