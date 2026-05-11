/**
 * Calculation utilities for leave entitlement generation.
 * - Year difference calculation
 * - Tiered rule matching
 * - Expiration date calculation
 * - Eligibility checking
 */

/**
 * Calculate full years between two dates for seniority calculation
 */
export const diffFullYears = (startDateLike, endDateLike) => {
    if (!startDateLike) return 0;
    const start = new Date(startDateLike);
    const end = new Date(endDateLike);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
    let years = end.getFullYear() - start.getFullYear();
    const endMonth = end.getMonth();
    const startMonth = start.getMonth();
    if (endMonth < startMonth || (endMonth === startMonth && end.getDate() < start.getDate())) {
        years -= 1;
    }
    return Math.max(0, years);
};

/**
 * Find the days amount for a given year count in tiered rules
 */
export const resolveTierRuleDays = (years, rules) => {
    if (!Array.isArray(rules)) return 0;
    for (const rule of rules) {
        const minYears = Number(rule?.min_years ?? 0);
        const maxYears = rule?.max_years == null ? null : Number(rule.max_years);
        const days = Number(rule?.days ?? 0);
        if (Number.isNaN(minYears) || Number.isNaN(days)) continue;
        if (years < minYears) continue;
        if (maxYears != null && !Number.isNaN(maxYears) && years >= maxYears) continue;
        return days;
    }
    return 0;
};

/**
 * Calculate the valid expiration date based on issuance rules
 */
export const calculateValidTo = ({ issuanceRules, validFrom, issueCycle, targetYear }) => {
    const validityType = issuanceRules?.validity_type || 'CYCLE_END';
    const fromDate = new Date(validFrom);

    if (validityType === 'PERMANENT') {
        return null;
    }

    let validTo;

    if (validityType === 'CYCLE_END') {
        if (issueCycle === 'YEARLY') {
            validTo = new Date(targetYear, 11, 31, 23, 59, 59, 999);
        } else {
            validTo = new Date(fromDate.getFullYear(), fromDate.getMonth() + 1, 0, 23, 59, 59, 999);
        }
    } else if (validityType === 'FIXED_PERIOD') {
        const years = Number(issuanceRules?.validity_years || 0);
        const months = Number(issuanceRules?.validity_months || 0);
        validTo = new Date(fromDate);
        if (years > 0) validTo.setFullYear(validTo.getFullYear() + years);
        if (months > 0) validTo.setMonth(validTo.getMonth() + months);
        validTo.setHours(23, 59, 59, 999);
    } else if (validityType === 'ANNUAL_DATE') {
        const month = Number(issuanceRules?.validity_month || 12) - 1;
        const day = Number(issuanceRules?.validity_day || 31);
        validTo = new Date(targetYear, month, day, 23, 59, 59, 999);
        if (validTo < fromDate) {
            validTo = new Date(targetYear + 1, month, day, 23, 59, 59, 999);
        }
    } else {
        if (issueCycle === 'YEARLY') {
            validTo = new Date(targetYear, 11, 31, 23, 59, 59, 999);
        } else {
            validTo = new Date(fromDate.getFullYear(), fromDate.getMonth() + 1, 0, 23, 59, 59, 999);
        }
    }

    const extendType = issuanceRules?.validity_extend_type;
    if (extendType === 'EXTEND_MONTHS' && validTo) {
        const extendMonths = Number(issuanceRules?.validity_extend_months || 0);
        if (extendMonths > 0) {
            const extended = new Date(validTo);
            extended.setMonth(extended.getMonth() + extendMonths);
            validTo = extended;
        }
    }

    return validTo;
};

/**
 * Check if we have valid anchor dates for tiered calculation
 */
export const hasValidSeniorityAnchorDate = (value) => {
    if (value === null || value === undefined) return false;
    const d = value instanceof Date ? value : new Date(value);
    return !Number.isNaN(d.getTime());
};

/**
 * Check if this issuance requires tiered calculation based on seniority
 */
export const issuanceRequiresTieredSeniority = (issuanceRules) => {
    if (!issuanceRules) return false;
    if (String(issuanceRules.issue_cycle || '').toUpperCase() !== 'YEARLY') return false;
    if (String(issuanceRules.issue_amount_type || '').toUpperCase() !== 'TIERED') return false;
    return true;
};

/**
 * Check which seniority fields are missing for tiered calculation
 */
export const missingSeniorityFields = (user) => {
    const missing = [];
    if (!hasValidSeniorityAnchorDate(user?.first_working_date)) {
        missing.push('first_working_date');
    }
    if (!hasValidSeniorityAnchorDate(user?.join_date)) {
        missing.push('join_date');
    }
    return missing;
};

/**
 * Calculate the amount for yearly tiered issuance
 */
export const resolveYearlyIssueAmount = ({ issuanceRules, user, validFrom }) => {
    const amountType = issuanceRules?.issue_amount_type;
    if (amountType === 'FIXED') {
        return Number(issuanceRules?.fixed_amount || 0);
    }
    if (amountType !== 'TIERED') {
        return 0;
    }

    const workYears = diffFullYears(user?.first_working_date, validFrom);
    const companyYears = diffFullYears(user?.join_date, validFrom);
    const workDays = resolveTierRuleDays(workYears, issuanceRules?.work_seniority_rules);
    const companyDays = resolveTierRuleDays(companyYears, issuanceRules?.company_seniority_rules);

    let total = Number(workDays || 0) + Number(companyDays || 0);
    const capDays = Number(issuanceRules?.cap_days ?? 15);
    if (!Number.isNaN(capDays) && capDays >= 0) {
        total = Math.min(total, capDays);
    }
    const roundingUnit = Number(issuanceRules?.rounding_unit ?? 0.5);
    if (!Number.isNaN(roundingUnit) && roundingUnit > 0) {
        total = Math.round(total / roundingUnit) * roundingUnit;
    }
    return Number(total.toFixed(2));
};

/**
 * Check if user matches the applicable scope for a leave type
 */
export const userMatchesLeaveTypeScope = (user, leaveType) => {
    let parseRule;
    try {
        parseRule = JSON.parse(leaveType.usage_rules || '{}');
    } catch {
        parseRule = {};
    }
    const scope = String(parseRule?.applicable_scope || 'ALL').toUpperCase();
    if (scope !== 'PARTIAL') return true;

    const targetType = parseRule?.applicable_target_type === 'DEPARTMENT' ? 'DEPARTMENT' : 'EMPLOYEE';
    const uid = Number(user?.id);
    if (targetType === 'EMPLOYEE') {
        const applicableUserIds = Array.isArray(parseRule?.applicable_user_ids)
            ? parseRule.applicable_user_ids.map((item) => Number(item)).filter((item) => !Number.isNaN(item))
            : [];
        return applicableUserIds.length > 0 && applicableUserIds.includes(uid);
    }

    const teamId = Number(user?.team_id || 0);
    const applicableTeamIds = Array.isArray(parseRule?.applicable_team_ids)
        ? parseRule.applicable_team_ids.map((item) => Number(item)).filter((item) => !Number.isNaN(item))
        : [];
    return applicableTeamIds.length > 0 && teamId > 0 && applicableTeamIds.includes(teamId);
};

/**
 * Convert hours to days based on configured conversion
 * Default is 8 hours = 1 day
 */
export const hoursToDays = (hours, hoursPerDay = 8) => {
    return hours / hoursPerDay;
};

/**
 * Convert days to hours
 */
export const daysToHours = (days, hoursPerDay = 8) => {
    return days * hoursPerDay;
};
