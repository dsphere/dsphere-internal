/**
 * leave.duration.service.js
 * 日历/节假日时长计算
 *
 * 职责：
 * - 根据公司日历计算请假时长
 * - 节假日/工作日/周末识别
 * - 请假时长精确到小时/半天/天
 *
 * 导出函数：
 * - calculateLeaveDuration(startTime, endTime, leaveTypeId)
 */

import * as leaveRepository from './leave.repository.js';

// ============================================================
// 辅助函数（被 calculateDurationHoursInternal 依赖）
// ============================================================

export const parseRuleSafe = (value) => {
    if (!value) return {};
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            return {};
        }
    }
    return value;
};

export const startOfDay = (value) => {
    const d = new Date(value);
    d.setHours(0, 0, 0, 0);
    return d;
};

export const endOfDay = (value) => {
    const d = new Date(value);
    d.setHours(23, 59, 59, 999);
    return d;
};

export const enumerateDays = (start, end) => {
    const days = [];
    const current = new Date(start);
    while (current <= end) {
        days.push(new Date(current));
        current.setDate(current.getDate() + 1);
    }
    return days;
};

export const isWeekend = (date) => {
    const day = date.getDay();
    return day === 0 || day === 6;
};

export const resolveAllowedDateTypes = (leaveType) => {
    const usageRules = parseRuleSafe(leaveType?.usage_rules);
    const defaultTypes = ['WORKDAY'];
    const rawAllowed = Array.isArray(usageRules.allowed_date_types)
        ? usageRules.allowed_date_types
            .map((v) => String(v || '').trim().toUpperCase())
            .filter(Boolean)
        : [];
    // Backward compatibility: some historical leave types persisted an empty array.
    // Treat it as default WORKDAY instead of "allow nothing" to avoid zero-duration surprises.
    const allowed = rawAllowed.length > 0 ? rawAllowed : defaultTypes;
    return {
        allowWorkday: allowed.includes('WORKDAY'),
        allowWeekend: allowed.includes('WEEKEND'),
        allowHoliday: allowed.includes('HOLIDAY')
    };
};

// ============================================================
// 核心时长计算
// ============================================================

const calculateDurationHoursInternal = async ({ startTime, endTime, leaveType, tenantId }) => {
    const start = new Date(startTime);
    const end = new Date(endTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        throw new Error('Invalid startTime or endTime');
    }
    if (end.getTime() < start.getTime()) {
        throw new Error('endTime must be greater than startTime');
    }

    const { allowWorkday, allowWeekend, allowHoliday } = resolveAllowedDateTypes(leaveType);
    const allDays = enumerateDays(startOfDay(start), startOfDay(end));

    // Resolve calendar region from leave type config (schema lacks effective_regions field for now)
    const issuanceRules = parseRuleSafe(leaveType?.issuance_rules);
    const region = String(issuanceRules?.region || 'CN').toUpperCase();

    // Fetch calendar workdays to determine holidays (fallback to weekend-only logic if not configured)
    const calendarRows = await leaveRepository.getWorkdaysInRange(
        region,
        startOfDay(start),
        endOfDay(end),
        tenantId
    );
    // Build a date-keyed map: dateString -> 'WORKDAY' | 'WEEKEND' | 'HOLIDAY'
    const calendarMap = new Map();
    for (const row of calendarRows) {
        const key = startOfDay(new Date(row.date)).toISOString().slice(0, 10);
        calendarMap.set(key, row.type); // 'WORKDAY' | 'WEEKEND' | 'HOLIDAY'
    }

    let countedDays = 0;

    for (const day of allDays) {
        const dayKey = day.toISOString().slice(0, 10);
        const calendarType = calendarMap.get(dayKey);
        const weekend = isWeekend(day);

        if (calendarType === 'HOLIDAY') {
            // Explicitly marked as holiday in calendar
            if (allowHoliday) {
                countedDays += 1;
            }
            continue;
        }

        if (calendarType === 'WORKDAY') {
            // Explicitly marked as workday (may include weekend-workdays)
            if (allowWorkday) {
                countedDays += 1;
            }
            continue;
        }

        // No calendar entry: fall back to weekend detection
        if (weekend) {
            if (allowWeekend) {
                countedDays += 1;
            }
            continue;
        }
        if (allowWorkday) {
            countedDays += 1;
        }
    }

    const minUnit = leaveType?.min_unit || 'HALF_DAY';
    // let hoursPerDay = 8;
    if (minUnit === 'HOUR') {
        // hoursPerDay = 1;
    }
    if (minUnit === 'DAY') {
        // hoursPerDay = 8;
    }
    if (minUnit === 'HALF_DAY') {
        // hoursPerDay = 4;
    }

    const fullDaysHours = countedDays * 8;
    if (countedDays <= 1) {
        const rawHours = Math.max(0, (end.getTime() - start.getTime()) / (1000 * 60 * 60));
        if (rawHours > 0 && rawHours < 8) {
            if (minUnit === 'DAY') return 8;
            if (minUnit === 'HALF_DAY') return rawHours <= 4 ? 4 : 8;
            return Math.max(1, Math.round(rawHours));
        }
    }

    if (minUnit === 'DAY') return countedDays * 8;
    if (minUnit === 'HALF_DAY') return Math.round(fullDaysHours / 4) * 4;
    return Math.round(fullDaysHours);
};

// ============================================================
// 公开 API
// ============================================================

export const calculateLeaveDuration = async ({ leaveTypeId, startTime, endTime, tenantId = null }) => {
    if (!leaveTypeId) {
        throw new Error('leaveTypeId is required');
    }
    const leaveType = await leaveRepository.getLeaveTypeById(leaveTypeId, tenantId);
    if (!leaveType) {
        throw new Error('Leave type not found');
    }
    const durationHours = await calculateDurationHoursInternal({ startTime, endTime, leaveType, tenantId });
    return { durationHours };
};
