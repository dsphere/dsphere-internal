import { randomUUID } from 'crypto';
import { listEmployeeLaborContractsByUserIds } from './hrm.repository.js';
import { mapLaborContract } from './hrm.service.mappers.js';

export const isPlaceholderValue = (value) => {
    if (value === undefined || value === null) return true;
    const text = String(value).trim();
    return text.length === 0 || text === '-';
};

export const toNullableText = (value) => {
    if (isPlaceholderValue(value)) return null;
    return String(value).trim();
};

export const toNullableInt = (value) => {
    if (isPlaceholderValue(value)) return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) ? parsed : null;
};

export const toNullableNonNegativeInt = (value, fieldName) => {
    if (isPlaceholderValue(value)) return null;
    const parsed = Number.parseInt(String(value), 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
        const error = new Error(`Invalid ${fieldName}: ${value}`);
        error.statusCode = 400;
        throw error;
    }
    return parsed;
};

export const toNullableDecimal = (value) => {
    if (isPlaceholderValue(value)) return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return null;
    return Number(parsed.toFixed(2));
};

export const toNullableBoolean = (value) => {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value === 'boolean') return value;
    const normalized = String(value).trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'y') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === 'n') return false;
    return null;
};

export const toNullableEnumText = (value, allowedSet, fieldName) => {
    if (isPlaceholderValue(value)) return null;
    const normalized = String(value).trim().toUpperCase();
    if (!allowedSet.has(normalized)) {
        const error = new Error(`Invalid ${fieldName}: ${value}`);
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};

export const toNullableDate = (value) => {
    if (isPlaceholderValue(value)) return null;
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        return value.toISOString().slice(0, 10);
    }
    const text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10);
};

export const normalizeLaborContracts = (value) => {
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => ({
            id: randomUUID(),
            signedDate: toNullableDate(item?.signedDate),
            startDate: toNullableDate(item?.startDate),
            endDate: toNullableDate(item?.endDate),
            expirationReminderDays: toNullableNonNegativeInt(item?.expirationReminderDays, 'expirationReminderDays'),
            description: toNullableText(item?.description),
            contractFileUrl: toNullableText(item?.contractFileUrl)
        }))
        .filter((item) => item.signedDate || item.startDate || item.endDate || item.expirationReminderDays !== null || item.description || item.contractFileUrl);
};

export const attachLaborContractsToProfiles = async (rows, tenantId = null) => {
    if (!Array.isArray(rows) || rows.length === 0) return rows || [];
    const userIds = rows.map((row) => Number(row?.user_id)).filter((value) => Number.isFinite(value) && value > 0);
    if (userIds.length === 0) return rows;
    const contractRowsRaw = await listEmployeeLaborContractsByUserIds(userIds, tenantId);
    const contractRows = Array.isArray(contractRowsRaw) ? contractRowsRaw : [];
    const contractsByUserId = new Map();
    contractRows.forEach((contractRow) => {
        const key = String(contractRow.user_id);
        if (!contractsByUserId.has(key)) contractsByUserId.set(key, []);
        contractsByUserId.get(key).push(mapLaborContract(contractRow));
    });
    return rows.map((row) => ({
        ...row,
        labor_contracts: contractsByUserId.get(String(row.user_id)) || []
    }));
};

export const normalizeChecklistTemplateJson = (value) => {
    if (value == null) return null;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        try {
            JSON.parse(trimmed);
            return trimmed;
        } catch {
            const error = new Error('templateJson must be valid JSON');
            error.statusCode = 400;
            throw error;
        }
    }
    if (Array.isArray(value) || typeof value === 'object') {
        return JSON.stringify(value);
    }
    const error = new Error('templateJson must be a JSON object/array or JSON string');
    error.statusCode = 400;
    throw error;
};

export const toChecklistTasksArray = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

export const validateEmployeeRequiredFields = (employee) => {
    const errors = [];
    if (!employee.joinDate) {
        errors.push('入职日期为必填字段，用于假勤模块工龄计算');
    }
    if (!employee.firstWorkingDate) {
        errors.push('首次参加工作日期为必填字段，用于假勤模块年假额度计算');
    }
    if (!employee.bankCardNumber) {
        errors.push('银行卡号为必填字段，用于报销模块款项支付');
    }
    if (!employee.bankName) {
        errors.push('开户行为必填字段，用于报销模块款项支付');
    }
    if (employee.firstWorkingDate && employee.joinDate) {
        if (new Date(employee.firstWorkingDate) > new Date(employee.joinDate)) {
            errors.push('首次参加工作日期不能晚于入职日期');
        }
    }
    return errors;
};
