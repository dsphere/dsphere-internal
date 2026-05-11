import { randomUUID } from 'crypto';
import { encrypt, decrypt } from '../../encryption.js';
import { getAllActiveAiModels, getAiModelForModule } from '../../utils/aiModelHelper.js';
import { extractPDFText } from '../../utils/pdfExtractor.js';
import * as repo from './hr.repository.js';
import { ensureSalaryWriteAccess } from './hr.acl.js';
import { llmGatewayService } from '../llm_gateway/llmGateway.service.js';

const {
    createHrAssetHardware,
    updateHrAssetHardware,
    findHrAssetHardwareById,
    findHrAssetHardwareByAssetNo,
    listHrAssetHardware,
    createHrAssetSoftware,
    updateHrAssetSoftware,
    findHrAssetSoftwareById,
    listHrAssetSoftware,
    createHrAssetCertificate,
    updateHrAssetCertificate,
    findHrAssetCertificateById,
    listHrAssetCertificate,
    createHrAssetPurchaseContract,
    updateHrAssetPurchaseContract,
    findHrAssetPurchaseContractById,
    listHrAssetPurchaseContract,
    createHrAssetReport,
    updateHrAssetReport,
    findHrAssetReportById,
    listHrAssetReport
} = repo;

const toNumber = (value, fallback = 0) => {
    if (value == null || value === '') return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const toDateOnly = (value) => {
    if (value == null || value === '') return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    const raw = String(value).trim();
    if (!raw) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(raw)) return raw.slice(0, 10);

    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
        const year = parsed.getFullYear();
        const month = String(parsed.getMonth() + 1).padStart(2, '0');
        const day = String(parsed.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    return raw;
};

const HARDWARE_STATUS_VALUES = new Set(['IN_USE', 'SOLD', 'UNUSED', 'FOR_SALE', 'SCRAP']);
const HARDWARE_ASSET_TYPE_VALUES = new Set(['FIXED_ASSET', 'CONSUMABLE']);
const HARDWARE_CATEGORY_VALUES = new Set([
    'LAPTOP',
    'DISPLAYER',
    'MAINFRAME_BOX',
    'MOUSE',
    'MOBILE_PHONE',
    'DOCKING_STATION',
    'HARDDISK',
    'PRINTER',
    'PAPER_SHREDDER',
    'TV_SET',
    'SERVER',
    'ROUTER',
    'BALER'
]);
const HARDWARE_OPERATION_SYSTEM_VALUES = new Set(['WINDOWS', 'MAC', 'LINUX', 'ANDROID', 'IOS']);
const HARDWARE_CURRENCY_VALUES = new Set(['CNY', 'USD', 'EUR']);
const HARDWARE_CHIP_TYPE_VALUES = new Set([
    'INTEL',
    'ARMS',
    'APPLE_M1',
    'APPLE_M2',
    'APPLE_M3',
    'APPLE_M4',
    'APPLE_M5',
    'APPLE_M6',
    'APPLE_M7'
]);
const SOFTWARE_TYPE_VALUES = new Set(['SERVICE', 'SOFTWARE']);
const SOFTWARE_CURRENCY_VALUES = new Set(['CNY', 'USD', 'EUR']);
const CERTIFICATE_TYPE_VALUES = new Set(['IDENTITY', 'PATENT', 'SOFTWARE_COPYRIGHT', 'AUTHENTICATION', 'GOVERNMENT']);
const CERTIFICATE_OWNER_ENTITY_VALUES = new Set(['DSPHERE', 'WEBSPHERE', 'DSPHERE_LIMITED_PARTNERSHIP']);
const PURCHASE_CONTRACT_TYPE_VALUES = new Set([
    'RENT',
    'AGENCY_ACCOUNTING',
    'FINANCIAL_SUBSIDY',
    'LEGAL',
    'COUNSEL',
    'PRODUCT_DESIGN',
    'TRADEMARK_SERVICE',
    'PATENT_SERVICE',
    'SECURITY_CERTIFICATE_APPLICATION_SERVICE'
]);
const PURCHASE_CONTRACT_CURRENCY_VALUES = new Set(['CNY', 'USD', 'EUR']);
const REPORT_TYPE_VALUES = new Set(['RECEIVED', 'SEND_OUT']);

const toHardwareEnum = (value, allowedValues, fieldName, fallback = null) => {
    const normalized = String(value ?? fallback ?? '').trim().toUpperCase();
    if (!allowedValues.has(normalized)) {
        const error = new Error(`Invalid ${fieldName}`);
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};

const normalizeHardwareOperationSystem = (value, fallback = null) => {
    const raw = String(value ?? fallback ?? '').trim();
    if (!raw) return null;
    const upper = raw.toUpperCase();
    if (HARDWARE_OPERATION_SYSTEM_VALUES.has(upper)) return upper;
    if (upper.includes('WINDOWS')) return 'WINDOWS';
    if (upper.includes('MAC')) return 'MAC';
    if (upper.includes('LINUX')) return 'LINUX';
    if (upper.includes('ANDROID')) return 'ANDROID';
    if (upper.includes('IOS')) return 'IOS';
    const error = new Error('Invalid operationSystem');
    error.statusCode = 400;
    throw error;
};

const normalizeHardwareChipType = (value, fallback = null) => {
    const raw = String(value ?? fallback ?? '').trim();
    if (!raw) return null;
    const upper = raw.toUpperCase().replace(/\s+/g, '_');
    if (HARDWARE_CHIP_TYPE_VALUES.has(upper)) return upper;
    const error = new Error('Invalid chipType');
    error.statusCode = 400;
    throw error;
};

const normalizeHardwareCurrency = (value, fallback = 'CNY') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase();
    if (!raw) return 'CNY';
    if (HARDWARE_CURRENCY_VALUES.has(raw)) return raw;
    const error = new Error('Invalid costCurrency');
    error.statusCode = 400;
    throw error;
};

const normalizeSoftwareType = (value, fallback = 'SOFTWARE') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase();
    if (!raw) return 'SOFTWARE';
    if (SOFTWARE_TYPE_VALUES.has(raw)) return raw;
    const error = new Error('Invalid software type');
    error.statusCode = 400;
    throw error;
};

const normalizeSoftwareCurrency = (value, fallback = 'CNY') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase();
    if (!raw) return 'CNY';
    if (SOFTWARE_CURRENCY_VALUES.has(raw)) return raw;
    const error = new Error('Invalid costCurrency');
    error.statusCode = 400;
    throw error;
};

const normalizeCertificateType = (value, fallback = 'IDENTITY') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase().replace(/\s+/g, '_');
    if (!raw) return 'IDENTITY';
    if (CERTIFICATE_TYPE_VALUES.has(raw)) return raw;
    const error = new Error('Invalid certificate type');
    error.statusCode = 400;
    throw error;
};

const normalizeCertificateOwnerEntity = (value, fallback = 'DSPHERE') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase().replace(/\s+/g, '_');
    if (!raw) return 'DSPHERE';
    if (CERTIFICATE_OWNER_ENTITY_VALUES.has(raw)) return raw;
    const error = new Error('Invalid ownerEntity');
    error.statusCode = 400;
    throw error;
};

const normalizePurchaseContractType = (value, fallback = 'RENT') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase().replace(/\s+/g, '_');
    if (!raw) return 'RENT';
    if (PURCHASE_CONTRACT_TYPE_VALUES.has(raw)) return raw;
    const error = new Error('Invalid purchase contract type');
    error.statusCode = 400;
    throw error;
};

const normalizePurchaseContractCurrency = (value, fallback = 'CNY') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase();
    if (!raw) return 'CNY';
    if (PURCHASE_CONTRACT_CURRENCY_VALUES.has(raw)) return raw;
    const error = new Error('Invalid costCurrency');
    error.statusCode = 400;
    throw error;
};

const normalizeReportType = (value, fallback = 'RECEIVED') => {
    const raw = String(value ?? fallback ?? '').trim().toUpperCase().replace(/\s+/g, '_');
    if (!raw) return 'RECEIVED';
    if (REPORT_TYPE_VALUES.has(raw)) return raw;
    const error = new Error('Invalid report type');
    error.statusCode = 400;
    throw error;
};

const mapHrAssetHardware = (row) => ({
    id: row.id,
    name: row.name,
    no: row.asset_no,
    status: row.status,
    assetType: row.asset_type,
    category: row.category,
    model: row.model,
    color: row.color,
    screenSize: row.screen_size,
    operationSystem: row.operation_system,
    chipType: row.chip_type,
    costCurrency: row.cost_currency || 'CNY',
    purchaseDate: toDateOnly(row.purchase_date),
    cost: row.cost != null ? Number(row.cost) : null,
    owner: row.owner,
    location: row.location,
    account: row.account,
    password: row.password,
    notes: row.notes,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const normalizeHrAssetHardwarePayload = (payload, fallback = null) => {
    const normalized = {
        name: String(payload.name ?? fallback?.name ?? '').trim(),
        assetNo: String(payload.no ?? payload.assetNo ?? fallback?.asset_no ?? '').trim(),
        status: toHardwareEnum(payload.status, HARDWARE_STATUS_VALUES, 'status', fallback?.status || 'UNUSED'),
        assetType: toHardwareEnum(payload.assetType, HARDWARE_ASSET_TYPE_VALUES, 'assetType', fallback?.asset_type || 'FIXED_ASSET'),
        category: toHardwareEnum(payload.category, HARDWARE_CATEGORY_VALUES, 'category', fallback?.category || 'LAPTOP'),
        model: String(payload.model ?? fallback?.model ?? '').trim(),
        color: String(payload.color ?? fallback?.color ?? '').trim(),
        screenSize: String(payload.screenSize ?? fallback?.screen_size ?? '').trim(),
        operationSystem: normalizeHardwareOperationSystem(payload.operationSystem, fallback?.operation_system),
        chipType: normalizeHardwareChipType(payload.chipType, fallback?.chip_type),
        costCurrency: normalizeHardwareCurrency(payload.costCurrency, fallback?.cost_currency || 'CNY'),
        purchaseDate: toDateOnly(payload.purchaseDate ?? fallback?.purchase_date),
        cost: payload.cost != null && payload.cost !== '' ? toNumber(payload.cost, 0) : (fallback?.cost != null ? toNumber(fallback.cost, 0) : null),
        owner: String(payload.owner ?? fallback?.owner ?? '').trim(),
        location: String(payload.location ?? fallback?.location ?? '').trim(),
        account: String(payload.account ?? fallback?.account ?? '').trim(),
        password: String(payload.password ?? fallback?.password ?? '').trim(),
        notes: String(payload.notes ?? fallback?.notes ?? '').trim()
    };
    if (!normalized.name) {
        const error = new Error('name is required');
        error.statusCode = 400;
        throw error;
    }
    if (!normalized.assetNo) {
        const error = new Error('no is required');
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};

const mapHrAssetSoftware = (row) => {
    let accessHolderIds = [];
    try {
        if (Array.isArray(row.access_holder_ids)) {
            accessHolderIds = row.access_holder_ids;
        } else if (typeof row.access_holder_ids === 'string' && row.access_holder_ids.trim()) {
            accessHolderIds = JSON.parse(row.access_holder_ids);
        }
    } catch {
        accessHolderIds = [];
    }

    let password = '';
    try {
        password = row.password_enc ? decrypt(String(row.password_enc)) : '';
    } catch {
        password = '';
    }

    return {
        id: row.id,
        name: row.name,
        type: row.type,
        website: row.website,
        purchaseDate: toDateOnly(row.purchase_date),
        costCurrency: row.cost_currency || 'CNY',
        cost: row.cost != null ? Number(row.cost) : null,
        expirationDate: toDateOnly(row.expiration_date),
        account: row.account,
        password,
        usageDescription: row.usage_description,
        owner: row.owner,
        accessHolderIds: Array.isArray(accessHolderIds) ? accessHolderIds.map((item) => String(item)) : [],
        createdBy: row.created_by,
        createdByName: row.created_by_name,
        updatedBy: row.updated_by,
        updatedByName: row.updated_by_name,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

const normalizeHrAssetSoftwarePayload = (payload, fallback = null) => {
    const accessHolderIdsRaw = payload.accessHolderIds ?? fallback?.access_holder_ids ?? [];
    let parsedAccessHolderIds = accessHolderIdsRaw;
    if (typeof parsedAccessHolderIds === 'string') {
        try {
            parsedAccessHolderIds = JSON.parse(parsedAccessHolderIds);
        } catch {
            parsedAccessHolderIds = [];
        }
    }
    const accessHolderIds = Array.isArray(parsedAccessHolderIds)
        ? parsedAccessHolderIds.map((item) => String(item || '').trim()).filter(Boolean)
        : [];

    const passwordRaw = String(payload.password ?? '').trim();
    const fallbackPasswordEnc = fallback?.password_enc || null;

    const normalized = {
        name: String(payload.name ?? fallback?.name ?? '').trim(),
        type: normalizeSoftwareType(payload.type, fallback?.type || 'SOFTWARE'),
        website: String(payload.website ?? fallback?.website ?? '').trim(),
        purchaseDate: toDateOnly(payload.purchaseDate ?? fallback?.purchase_date),
        costCurrency: normalizeSoftwareCurrency(payload.costCurrency, fallback?.cost_currency || 'CNY'),
        cost: payload.cost != null && payload.cost !== '' ? toNumber(payload.cost, 0) : (fallback?.cost != null ? toNumber(fallback.cost, 0) : null),
        expirationDate: toDateOnly(payload.expirationDate ?? fallback?.expiration_date),
        account: String(payload.account ?? fallback?.account ?? '').trim(),
        passwordEnc: passwordRaw ? encrypt(passwordRaw) : fallbackPasswordEnc,
        usageDescription: String(payload.usageDescription ?? fallback?.usage_description ?? '').trim(),
        owner: String(payload.owner ?? fallback?.owner ?? '').trim(),
        accessHolderIds
    };

    if (!normalized.name) {
        const error = new Error('name is required');
        error.statusCode = 400;
        throw error;
    }

    return normalized;
};

const mapHrAssetCertificate = (row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    ownerEntity: row.owner_entity,
    certifiedDate: toDateOnly(row.certified_date),
    effectiveDate: toDateOnly(row.effective_date),
    certificateNo: row.certificate_no,
    registerNumber: row.register_no,
    originalFileName: row.original_file_name,
    originalFileUrl: row.original_file_url,
    originalFilePath: row.original_file_path,
    notes: row.notes,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const normalizeHrAssetCertificatePayload = (payload, fallback = null) => {
    const normalizedType = normalizeCertificateType(payload.type, fallback?.type || 'IDENTITY');
    const normalizedRegisterNumber = normalizedType === 'SOFTWARE_COPYRIGHT'
        ? String(payload.registerNumber ?? fallback?.register_no ?? '').trim()
        : '';

    const normalized = {
        name: String(payload.name ?? fallback?.name ?? '').trim(),
        type: normalizedType,
        ownerEntity: normalizeCertificateOwnerEntity(payload.ownerEntity, fallback?.owner_entity || 'DSPHERE'),
        certifiedDate: toDateOnly(payload.certifiedDate ?? fallback?.certified_date),
        effectiveDate: toDateOnly(payload.effectiveDate ?? fallback?.effective_date),
        certificateNo: String(payload.certificateNo ?? fallback?.certificate_no ?? '').trim(),
        registerNumber: normalizedRegisterNumber,
        originalFileName: String(payload.originalFileName ?? fallback?.original_file_name ?? '').trim(),
        originalFileUrl: String(payload.originalFileUrl ?? fallback?.original_file_url ?? '').trim(),
        originalFilePath: String(payload.originalFilePath ?? fallback?.original_file_path ?? '').trim(),
        notes: String(payload.notes ?? fallback?.notes ?? '').trim()
    };

    if (!normalized.name) {
        const error = new Error('name is required');
        error.statusCode = 400;
        throw error;
    }

    return normalized;
};

const parseJsonFromAiResponse = (rawResponse) => {
    const text = String(rawResponse || '').trim();
    if (!text) return null;
    let content = text;
    if (content.startsWith('```json')) {
        content = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    } else if (content.startsWith('```')) {
        content = content.replace(/```\n?/g, '').trim();
    }
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    const candidate = jsonMatch ? jsonMatch[0] : content;
    return JSON.parse(candidate);
};

const isPdfFile = (file) => {
    const mimetype = String(file?.mimetype || '').toLowerCase();
    const fileName = String(file?.originalname || '').toLowerCase();
    if (mimetype.includes('pdf')) return true;
    if (fileName.endsWith('.pdf')) return true;
    const buffer = file?.buffer;
    if (buffer && Buffer.isBuffer(buffer)) {
        return buffer.toString('ascii', 0, 4).startsWith('%PDF');
    }
    return false;
};

const isImageFile = (file) => {
    const mimetype = String(file?.mimetype || '').toLowerCase();
    const fileName = String(file?.originalname || '').toLowerCase();
    if (mimetype.startsWith('image/')) return true;
    return ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'].some((ext) => fileName.endsWith(ext));
};

const resolveImageMimeType = (file) => {
    const mimetype = String(file?.mimetype || '').toLowerCase();
    if (mimetype.startsWith('image/')) return mimetype;
    const fileName = String(file?.originalname || '').toLowerCase();
    if (fileName.endsWith('.png')) return 'image/png';
    if (fileName.endsWith('.webp')) return 'image/webp';
    if (fileName.endsWith('.gif')) return 'image/gif';
    if (fileName.endsWith('.bmp')) return 'image/bmp';
    return 'image/jpeg';
};

const normalizeAiCertificateParseType = (value) => {
    const normalized = normalizeCertificateType(value, 'SOFTWARE_COPYRIGHT');
    if (normalized !== 'SOFTWARE_COPYRIGHT' && normalized !== 'PATENT') {
        const error = new Error('Only SOFTWARE_COPYRIGHT or PATENT is supported for AI parsing');
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};

export const parseHrCertificateFileByType = async (ctx, file, parseTypeRaw = 'SOFTWARE_COPYRIGHT') => {
    ensureSalaryWriteAccess(ctx);
    console.log('[HR Certificate AI Parse] Start parsing request');
    console.log('[HR Certificate AI Parse] User:', { id: ctx?.id, role: ctx?.role });
    const parseType = normalizeAiCertificateParseType(parseTypeRaw);
    console.log('[HR Certificate AI Parse] Target parse type:', parseType);
    if (!file || !file.buffer || !Buffer.isBuffer(file.buffer)) {
        console.warn('[HR Certificate AI Parse] Invalid upload: missing file buffer');
        const error = new Error('No file uploaded');
        error.statusCode = 400;
        throw error;
    }
    console.log('[HR Certificate AI Parse] File metadata:', {
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size
    });

    const pdf = isPdfFile(file);
    const image = isImageFile(file);
    console.log('[HR Certificate AI Parse] File type detection:', { pdf, image });
    if (!pdf && !image) {
        console.warn('[HR Certificate AI Parse] Unsupported file type for parsing');
        const error = new Error('Only PDF or image files are supported');
        error.statusCode = 400;
        throw error;
    }

    const resolved = await getAiModelForModule('hr_certificate_parse', () => getAllActiveAiModels(), 'hr_certificate_parse');
    const models = resolved.fromAssignment && resolved.model
        ? [resolved.model]
        : (Array.isArray(resolved.model) ? resolved.model : [resolved.model]);
    const singleModelOnly = resolved.fromAssignment && models.length === 1;
    console.log('[HR Certificate AI Parse] Active models loaded:', models.map((m) => ({
        provider: m.provider,
        modelName: m.modelName
    })));
    if (!Array.isArray(models) || models.length === 0) {
        console.warn('[HR Certificate AI Parse] No active AI model configured');
        const error = new Error('No active AI model configured. Please activate a model in Settings.');
        error.statusCode = 404;
        throw error;
    }
    let extractedPdfText = '';
    if (pdf) {
        try {
            console.log('[HR Certificate AI Parse] Extracting PDF text...');
            extractedPdfText = String(await extractPDFText(file.buffer) || '').trim();
            console.log('[HR Certificate AI Parse] PDF text extraction done:', {
                textLength: extractedPdfText.length,
                preview: extractedPdfText.slice(0, 200)
            });
        } catch {
            console.error('[HR Certificate AI Parse] PDF text extraction failed');
            extractedPdfText = '';
        }
        if (!extractedPdfText) {
            console.warn('[HR Certificate AI Parse] PDF text is empty, aborting');
            const error = new Error('Unable to extract readable text from this PDF');
            error.statusCode = 400;
            throw error;
        }
    }

    const typeInstruction = parseType === 'PATENT'
        ? 'Extract patent certificate fields from the provided document.'
        : 'Extract software copyright certificate fields from the provided document.';
    const basePrompt = [
        typeInstruction,
        'Return JSON only with this schema:',
        '{',
        '  "name": string,',
        '  "ownerEntity": "DSPHERE" | "WEBSPHERE" | "DSPHERE_LIMITED_PARTNERSHIP" | "",',
        '  "certifiedDate": "YYYY-MM-DD" | "",',
        '  "effectiveDate": "YYYY-MM-DD" | "",',
        '  "certificateNo": string,',
        '  "registerNumber": string',
        '}',
        'Rules:',
        `- Type is always ${parseType} (do not return type).`,
        '- If a field is not found, return empty string for that field.',
        '- For PATENT type, return registerNumber as empty string.',
        '- Do not include markdown wrappers.'
    ].join('\n');

    const errors = [];
    for (const model of models) {
        console.log('[HR Certificate AI Parse] Trying model:', {
            provider: model.provider,
            modelName: model.modelName
        });
        try {
            console.log('[HR Certificate AI Parse] LLM Gateway request initialized:', {
                provider: model.provider,
                baseURL: model.baseURL
            });
            const messages = pdf
                ? [
                    { role: 'system', content: 'You are an OCR and certificate extraction assistant.' },
                    { role: 'user', content: `${basePrompt}\n\nDocument text:\n${extractedPdfText}` }
                ]
                : [
                    { role: 'system', content: 'You are an OCR and certificate extraction assistant.' },
                    {
                        role: 'user',
                        content: [
                            {
                                type: 'image_url',
                                image_url: {
                                    url: `data:${resolveImageMimeType(file)};base64,${file.buffer.toString('base64')}`,
                                    detail: 'high'
                                }
                            },
                            { type: 'text', text: basePrompt }
                        ]
                    }
                ];
            console.log('[HR Certificate AI Parse] Sending AI request:', {
                provider: model.provider,
                mode: pdf ? 'pdf_text' : 'image_vision',
                messageCount: messages.length
            });

            const completion = await llmGatewayService.invoke({
                model: model.modelName,
                messages,
                temperature: 0.1,
                max_tokens: 2000,
                metadata: {
                    tenantId: ctx.tenantId,
                    userId: ctx?.id || 'system',
                    operation: 'hr_certificate_parse',
                },
            });
            console.log('[HR Certificate AI Parse] AI response received:', {
                provider: model.provider,
                hasChoices: Boolean(completion),
                choiceCount: completion ? 1 : 0
            });

            const rawResponse = completion?.content || '';
            console.log('[HR Certificate AI Parse] Raw response preview:', String(rawResponse).slice(0, 400));
            const parsed = parseJsonFromAiResponse(rawResponse);
            if (!parsed || typeof parsed !== 'object') {
                console.warn('[HR Certificate AI Parse] Parsed response is invalid object');
                errors.push(`${model.provider}: invalid response`);
                continue;
            }
            console.log('[HR Certificate AI Parse] Parsed JSON payload:', parsed);

            let ownerEntity = 'DSPHERE';
            try {
                ownerEntity = normalizeCertificateOwnerEntity(parsed.ownerEntity, 'DSPHERE');
            } catch {
                console.warn('[HR Certificate AI Parse] ownerEntity normalization failed, defaulting to DSPHERE');
                ownerEntity = 'DSPHERE';
            }

            const normalized = {
                type: parseType,
                name: String(parsed.name || '').trim(),
                ownerEntity,
                certifiedDate: toDateOnly(parsed.certifiedDate) || '',
                effectiveDate: toDateOnly(parsed.effectiveDate) || '',
                certificateNo: String(parsed.certificateNo || '').trim(),
                registerNumber: parseType === 'SOFTWARE_COPYRIGHT'
                    ? String(parsed.registerNumber || '').trim()
                    : ''
            };
            console.log('[HR Certificate AI Parse] Normalized parse result:', normalized);
            console.log('[HR Certificate AI Parse] Success with model:', model.provider);

            return {
                parsed: normalized,
                provider: model.provider,
                modelName: model.modelName
            };
        } catch (error) {
            console.error('[HR Certificate AI Parse] Model attempt failed:', {
                provider: model.provider,
                modelName: model.modelName,
                error: error?.message
            });
            if (singleModelOnly) throw error;
            errors.push(`${model.provider}: ${error.message}`);
        }
    }

    console.error('[HR Certificate AI Parse] All models failed', { errors });
    const error = new Error(`All active AI models failed to parse the ${String(parseType).toLowerCase()} certificate`);
    error.statusCode = 502;
    error.details = errors;
    throw error;
};

const mapHrAssetPurchaseContract = (row) => ({
    id: row.id,
    sellerName: row.seller_name,
    type: row.type,
    startDate: toDateOnly(row.start_date),
    endDate: toDateOnly(row.end_date),
    costCurrency: row.cost_currency || 'CNY',
    cost: row.cost != null ? Number(row.cost) : null,
    requirementFulfilled: Boolean(row.requirement_fulfilled),
    contractFileName: row.contract_file_name,
    contractFileUrl: row.contract_file_url,
    contractFilePath: row.contract_file_path,
    followingMember: row.following_member,
    notes: row.notes,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const normalizeHrAssetPurchaseContractPayload = (payload, fallback = null) => {
    const requirementRaw = payload.requirementFulfilled ?? fallback?.requirement_fulfilled;
    const requirementFulfilled = (
        requirementRaw === true
        || requirementRaw === 1
        || String(requirementRaw || '').trim().toLowerCase() === 'true'
        || String(requirementRaw || '').trim().toLowerCase() === 'yes'
    );

    const sellerName = String(payload.sellerName ?? fallback?.seller_name ?? '').trim();

    const normalized = {
        name: sellerName,
        type: normalizePurchaseContractType(payload.type, fallback?.type || 'RENT'),
        signDate: toDateOnly(payload.startDate ?? fallback?.start_date ?? fallback?.sign_date),
        counterparty: sellerName,
        amountCurrency: normalizePurchaseContractCurrency(payload.costCurrency, fallback?.cost_currency || fallback?.amount_currency || 'CNY'),
        amount: payload.cost != null && payload.cost !== '' ? toNumber(payload.cost, 0) : (fallback?.cost != null ? toNumber(fallback.cost, 0) : fallback?.amount != null ? toNumber(fallback.amount, 0) : null),
        requirementFulfilled,
        contractNo: String(payload.contractFileName ?? fallback?.contract_file_name ?? fallback?.contract_no ?? '').trim(),
        remark: String(payload.notes ?? fallback?.notes ?? fallback?.remark ?? '').trim(),
        followingMember: String(payload.followingMember ?? fallback?.following_member ?? '').trim(),
        // Keep original names for mapping back to frontend
        sellerName,
        startDate: toDateOnly(payload.startDate ?? fallback?.start_date),
        endDate: toDateOnly(payload.endDate ?? fallback?.end_date),
        costCurrency: normalizePurchaseContractCurrency(payload.costCurrency, fallback?.cost_currency || 'CNY'),
        cost: payload.cost != null && payload.cost !== '' ? toNumber(payload.cost, 0) : (fallback?.cost != null ? toNumber(fallback.cost, 0) : null),
        contractFileName: String(payload.contractFileName ?? fallback?.contract_file_name ?? '').trim(),
        contractFileUrl: String(payload.contractFileUrl ?? fallback?.contract_file_url ?? '').trim(),
        contractFilePath: String(payload.contractFilePath ?? fallback?.contract_file_path ?? '').trim(),
        notes: String(payload.notes ?? fallback?.notes ?? '').trim()
    };

    if (!normalized.name) {
        const error = new Error('name is required');
        error.statusCode = 400;
        throw error;
    }

    return normalized;
};

const mapHrAssetReport = (row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    fileName: row.file_name,
    date: toDateOnly(row.date),
    fileUrl: row.file_url,
    filePath: row.file_path,
    followingMember: row.following_member,
    description: row.description,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const normalizeHrAssetReportPayload = (payload, fallback = null) => {
    const normalized = {
        name: String(payload.name ?? fallback?.name ?? '').trim(),
        type: normalizeReportType(payload.type, fallback?.type || 'RECEIVED'),
        fileName: String(payload.fileName ?? fallback?.file_name ?? '').trim(),
        date: toDateOnly(payload.date ?? fallback?.date),
        fileUrl: String(payload.fileUrl ?? fallback?.file_url ?? '').trim(),
        filePath: String(payload.filePath ?? fallback?.file_path ?? '').trim(),
        followingMember: String(payload.followingMember ?? fallback?.following_member ?? '').trim(),
        description: String(payload.description ?? fallback?.description ?? '').trim()
    };

    if (!normalized.name) {
        const error = new Error('name is required');
        error.statusCode = 400;
        throw error;
    }

    return normalized;
};

export const getHrAssetHardwareList = async (ctx, { status, category, assetType, owner, page, limit }) => {
    ensureSalaryWriteAccess(ctx);
    const normalizedStatus = status ? toHardwareEnum(status, HARDWARE_STATUS_VALUES, 'status') : null;
    const normalizedCategory = category ? toHardwareEnum(category, HARDWARE_CATEGORY_VALUES, 'category') : null;
    const normalizedAssetType = assetType ? toHardwareEnum(assetType, HARDWARE_ASSET_TYPE_VALUES, 'assetType') : null;
    const result = await listHrAssetHardware({
        status: normalizedStatus,
        category: normalizedCategory,
        assetType: normalizedAssetType,
        owner: owner ? String(owner).trim() : null,
        page,
        limit,
        tenantId: ctx.tenantId
    });
    return {
        data: result.rows.map(mapHrAssetHardware),
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const createHrAssetHardwareRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const normalized = normalizeHrAssetHardwarePayload(payload);
    const duplicated = await findHrAssetHardwareByAssetNo(normalized.assetNo);
    if (duplicated) {
        const error = new Error('Asset no already exists');
        error.statusCode = 409;
        throw error;
    }
    const id = randomUUID();
    await createHrAssetHardware({
        id,
        ...normalized,
        createdBy: ctx.id,
        updatedBy: ctx.id
    });
    const created = await findHrAssetHardwareById(id, ctx.tenantId);
    return mapHrAssetHardware(created);
};

export const editHrAssetHardwareRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findHrAssetHardwareById(id, ctx.tenantId);
    if (!existing) {
        const error = new Error('Hardware asset not found');
        error.statusCode = 404;
        throw error;
    }
    const normalized = normalizeHrAssetHardwarePayload(payload, existing);
    const duplicated = await findHrAssetHardwareByAssetNo(normalized.assetNo, id);
    if (duplicated) {
        const error = new Error('Asset no already exists');
        error.statusCode = 409;
        throw error;
    }
    await updateHrAssetHardware(id, {
        ...normalized,
        updatedBy: ctx.id
    });
    const updated = await findHrAssetHardwareById(id, ctx.tenantId);
    return mapHrAssetHardware(updated);
};

export const getHrAssetSoftwareList = async (ctx, { type, owner, page, limit }) => {
    ensureSalaryWriteAccess(ctx);
    const normalizedType = type ? normalizeSoftwareType(type) : null;
    const result = await listHrAssetSoftware({
        type: normalizedType,
        owner: owner ? String(owner).trim() : null,
        page,
        limit,
        tenantId: ctx.tenantId
    });
    return {
        data: result.rows.map(mapHrAssetSoftware),
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const createHrAssetSoftwareRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const normalized = normalizeHrAssetSoftwarePayload(payload);
    const id = randomUUID();
    await createHrAssetSoftware({
        id,
        ...normalized,
        accessHolderIdsJson: JSON.stringify(normalized.accessHolderIds),
        createdBy: ctx.id,
        updatedBy: ctx.id
    });
    const created = await findHrAssetSoftwareById(id, ctx.tenantId);
    return mapHrAssetSoftware(created);
};

export const editHrAssetSoftwareRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findHrAssetSoftwareById(id, ctx.tenantId);
    if (!existing) {
        const error = new Error('Software asset not found');
        error.statusCode = 404;
        throw error;
    }
    const normalized = normalizeHrAssetSoftwarePayload(payload, existing);
    await updateHrAssetSoftware(id, {
        ...normalized,
        accessHolderIdsJson: JSON.stringify(normalized.accessHolderIds),
        updatedBy: ctx.id
    });
    const updated = await findHrAssetSoftwareById(id, ctx.tenantId);
    return mapHrAssetSoftware(updated);
};

export const getHrAssetCertificateList = async (ctx, { type, ownerEntity, name, page, limit }) => {
    ensureSalaryWriteAccess(ctx);
    const normalizedType = type ? normalizeCertificateType(type) : null;
    const normalizedOwnerEntity = ownerEntity ? normalizeCertificateOwnerEntity(ownerEntity) : null;
    const result = await listHrAssetCertificate({
        type: normalizedType,
        ownerEntity: normalizedOwnerEntity,
        name: name ? String(name).trim() : null,
        page,
        limit,
        tenantId: ctx.tenantId
    });
    return {
        data: result.rows.map(mapHrAssetCertificate),
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const createHrAssetCertificateRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const normalized = normalizeHrAssetCertificatePayload(payload);
    const id = randomUUID();
    await createHrAssetCertificate({
        id,
        ...normalized,
        createdBy: ctx.id,
        updatedBy: ctx.id
    });
    const created = await findHrAssetCertificateById(id, ctx.tenantId);
    return mapHrAssetCertificate(created);
};

export const editHrAssetCertificateRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findHrAssetCertificateById(id, ctx.tenantId);
    if (!existing) {
        const error = new Error('Certificate asset not found');
        error.statusCode = 404;
        throw error;
    }
    const normalized = normalizeHrAssetCertificatePayload(payload, existing);
    await updateHrAssetCertificate(id, {
        ...normalized,
        updatedBy: ctx.id
    });
    const updated = await findHrAssetCertificateById(id, ctx.tenantId);
    return mapHrAssetCertificate(updated);
};

export const getHrAssetPurchaseContractList = async (ctx, { type, followingMember, requirementFulfilled, page, limit }) => {
    ensureSalaryWriteAccess(ctx);
    const normalizedType = type ? normalizePurchaseContractType(type) : null;
    const normalizedRequirementFulfilled = requirementFulfilled == null || requirementFulfilled === ''
        ? null
        : (
            requirementFulfilled === true
            || requirementFulfilled === 1
            || String(requirementFulfilled).trim().toLowerCase() === 'true'
            || String(requirementFulfilled).trim().toLowerCase() === 'yes'
        );
    const result = await listHrAssetPurchaseContract({
        type: normalizedType,
        followingMember: followingMember ? String(followingMember).trim() : null,
        requirementFulfilled: normalizedRequirementFulfilled,
        page,
        limit,
        tenantId: ctx.tenantId
    });
    return {
        data: result.rows.map(mapHrAssetPurchaseContract),
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const createHrAssetPurchaseContractRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const normalized = normalizeHrAssetPurchaseContractPayload(payload);
    const id = randomUUID();
    await createHrAssetPurchaseContract({
        id,
        ...normalized,
        createdBy: ctx.id,
        updatedBy: ctx.id
    });
    const created = await findHrAssetPurchaseContractById(id, ctx.tenantId);
    return mapHrAssetPurchaseContract(created);
};

export const editHrAssetPurchaseContractRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findHrAssetPurchaseContractById(id, ctx.tenantId);
    if (!existing) {
        const error = new Error('Purchase contract asset not found');
        error.statusCode = 404;
        throw error;
    }
    const normalized = normalizeHrAssetPurchaseContractPayload(payload, existing);
    await updateHrAssetPurchaseContract(id, {
        ...normalized,
        updatedBy: ctx.id
    });
    const updated = await findHrAssetPurchaseContractById(id, ctx.tenantId);
    return mapHrAssetPurchaseContract(updated);
};

export const getHrAssetReportList = async (ctx, { type, followingMember, page, limit }) => {
    ensureSalaryWriteAccess(ctx);
    const normalizedType = type ? normalizeReportType(type) : null;
    const result = await listHrAssetReport({
        type: normalizedType,
        followingMember: followingMember ? String(followingMember).trim() : null,
        page,
        limit,
        tenantId: ctx.tenantId
    });
    return {
        data: result.rows.map(mapHrAssetReport),
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const createHrAssetReportRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const normalized = normalizeHrAssetReportPayload(payload);
    const id = randomUUID();
    await createHrAssetReport({
        id,
        ...normalized,
        createdBy: ctx.id,
        updatedBy: ctx.id
    });
    const created = await findHrAssetReportById(id, ctx.tenantId);
    return mapHrAssetReport(created);
};

export const editHrAssetReportRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findHrAssetReportById(id, ctx.tenantId);
    if (!existing) {
        const error = new Error('Report asset not found');
        error.statusCode = 404;
        throw error;
    }
    const normalized = normalizeHrAssetReportPayload(payload, existing);
    await updateHrAssetReport(id, {
        ...normalized,
        updatedBy: ctx.id
    });
    const updated = await findHrAssetReportById(id, ctx.tenantId);
    return mapHrAssetReport(updated);
};
