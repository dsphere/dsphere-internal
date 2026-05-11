import { v4 as uuidv4 } from 'uuid';
import * as leaveRepository from './leave.repository.js';

/**
 * Default leave types to bootstrap when initializing the system.
 * Follows PRD v1 requirement: 10 default types including Maternity Leave.
 */
const DEFAULT_LEAVE_TYPES = [
    {
        name: '年假',
        paid_type: 'FULL',
        min_unit: 'HALF_DAY',
        issuance_rules: {
            issue_cycle: 'YEARLY',
            issue_amount_type: 'TIERED',
            work_seniority_rules: [
                { min_years: 0, max_years: 1, days: 0 },
                { min_years: 1, max_years: 10, days: 0 },
                { min_years: 10, max_years: 20, days: 10 },
                { min_years: 20, days: 14 }
            ],
            company_seniority_rules: [
                { min_years: 0, max_years: 1, days: 0 },
                { min_years: 1, max_years: 2, days: 5.5 },
                { min_years: 2, max_years: 3, days: 6.0 },
                { min_years: 3, max_years: 4, days: 6.5 },
                { min_years: 4, max_years: 5, days: 7.0 },
                { min_years: 5, max_years: 6, days: 7.5 },
                { min_years: 6, days: 8.0 }
            ],
            cap_days: 15,
            rounding_unit: 0.5
        },
        usage_rules: {
            applicable_scope: 'ALL',
            applicable_user_ids: [],
            allowed_date_types: ['WORKDAY', 'WEEKEND', 'HOLIDAY'],
            require_proof: false
        },
        sort_order: 1
    },
    {
        name: '事假',
        paid_type: 'UNPAID',
        min_unit: 'HALF_DAY',
        issuance_rules: { issue_cycle: 'YEARLY', issue_amount_type: 'FIXED', fixed_amount: 0 },
        usage_rules: { applicable_scope: 'ALL', applicable_user_ids: [], allowed_date_types: ['WORKDAY'], require_proof: false },
        sort_order: 2
    },
    {
        name: '病假',
        paid_type: 'PROPORTIONAL',
        paid_ratio: 0.8,
        min_unit: 'HALF_DAY',
        issuance_rules: { issue_cycle: 'YEARLY', issue_amount_type: 'FIXED', fixed_amount: 12 },
        usage_rules: {
            applicable_scope: 'ALL',
            applicable_user_ids: [],
            allowed_date_types: ['WORKDAY'],
            require_proof: true,
            proof_threshold: 1,
            proof_hint: '大于等于1天需提交医院就诊凭证'
        },
        sort_order: 3
    },
    {
        name: '调休假',
        paid_type: 'FULL',
        min_unit: 'HOUR',
        issuance_rules: { issue_cycle: 'COMPENSATORY', issue_amount_type: 'FIXED', fixed_amount: 0 },
        usage_rules: { applicable_scope: 'ALL', applicable_user_ids: [], allowed_date_types: ['WORKDAY', 'WEEKEND', 'HOLIDAY'], require_proof: false },
        sort_order: 4
    },
    {
        name: '婚假',
        paid_type: 'FULL',
        min_unit: 'DAY',
        issuance_rules: { issue_cycle: 'YEARLY', issue_amount_type: 'FIXED', fixed_amount: 3 },
        usage_rules: {
            applicable_scope: 'PARTIAL',
            applicable_target_type: 'EMPLOYEE',
            applicable_user_ids: [],
            applicable_team_ids: [],
            allowed_date_types: ['WORKDAY'],
            require_proof: true,
            proof_threshold: 3,
            proof_hint: '结婚证'
        },
        sort_order: 5
    },
    {
        name: '丧假',
        paid_type: 'FULL',
        min_unit: 'DAY',
        issuance_rules: { issue_cycle: 'MANUAL', issue_amount_type: 'FIXED', fixed_amount: 0 },
        usage_rules: { applicable_scope: 'ALL', applicable_user_ids: [], allowed_date_types: ['WORKDAY', 'WEEKEND', 'HOLIDAY'], require_proof: false },
        sort_order: 6
    },
    {
        name: '产检假',
        paid_type: 'FULL',
        min_unit: 'HALF_DAY',
        issuance_rules: { issue_cycle: 'MANUAL', issue_amount_type: 'FIXED', fixed_amount: 0 },
        usage_rules: { applicable_scope: 'PARTIAL', applicable_target_type: 'EMPLOYEE', applicable_user_ids: [], applicable_team_ids: [], allowed_date_types: ['WORKDAY'], require_proof: true, proof_threshold: 0, proof_hint: '产检预约单或就医记录' },
        sort_order: 7
    },
    {
        name: '陪产假',
        paid_type: 'FULL',
        min_unit: 'DAY',
        issuance_rules: { issue_cycle: 'YEARLY', issue_amount_type: 'FIXED', fixed_amount: 10 },
        usage_rules: {
            applicable_scope: 'PARTIAL',
            applicable_target_type: 'EMPLOYEE',
            applicable_user_ids: [],
            applicable_team_ids: [],
            allowed_date_types: ['WORKDAY'],
            require_proof: true,
            proof_threshold: 0,
            proof_hint: '子女出生医学证明'
        },
        sort_order: 8
    },
    {
        name: '产假',
        paid_type: 'FULL',
        min_unit: 'DAY',
        issuance_rules: { issue_cycle: 'YEARLY', issue_amount_type: 'FIXED', fixed_amount: 128 },
        usage_rules: {
            applicable_scope: 'PARTIAL',
            applicable_target_type: 'EMPLOYEE',
            applicable_user_ids: [],
            applicable_team_ids: [],
            allowed_date_types: ['WORKDAY', 'WEEKEND', 'HOLIDAY'],
            require_proof: true,
            proof_threshold: 0,
            proof_hint: '生育证明、预产期证明'
        },
        sort_order: 9
    },
    {
        name: '育儿假',
        paid_type: 'FULL',
        min_unit: 'HALF_DAY',
        issuance_rules: { issue_cycle: 'YEARLY', issue_amount_type: 'FIXED', fixed_amount: 5 },
        usage_rules: {
            applicable_scope: 'PARTIAL',
            applicable_target_type: 'EMPLOYEE',
            applicable_user_ids: [],
            applicable_team_ids: [],
            allowed_date_types: ['WORKDAY'],
            require_proof: true,
            proof_threshold: 0,
            proof_hint: '子女出生证明或户口本'
        },
        sort_order: 10
    }
];

// The standard annual leave issuance rules matching PRD requirement
export const annualLeaveIssuanceRules = {
    issue_cycle: 'YEARLY',
    issue_amount_type: 'TIERED',
    work_seniority_rules: [
        { min_years: 0, max_years: 1, days: 0 },
        { min_years: 1, max_years: 10, days: 0 },
        { min_years: 10, max_years: 20, days: 10 },
        { min_years: 20, days: 14 }
    ],
    company_seniority_rules: [
        { min_years: 0, max_years: 1, days: 0 },
        { min_years: 1, max_years: 2, days: 5.5 },
        { min_years: 2, max_years: 3, days: 6.0 },
        { min_years: 3, max_years: 4, days: 6.5 },
        { min_years: 4, max_years: 5, days: 7.0 },
        { min_years: 5, max_years: 6, days: 7.5 },
        { min_years: 6, days: 8.0 }
    ],
    cap_days: 15,
    rounding_unit: 0.5
};

export const bootstrapDefaultLeaveTypes = async (userId, tenantId) => {
    const existing = await leaveRepository.getActiveLeaveTypes(tenantId);
    const existingByName = new Map(existing.map(t => [t.name, t]));

    let createdCount = 0;
    let updatedCount = 0;

    for (const item of DEFAULT_LEAVE_TYPES) {
        const existed = existingByName.get(item.name);
        if (!existed) {
            await leaveRepository.createLeaveType({
                id: uuidv4(),
                name: item.name,
                paid_type: item.paid_type,
                paid_ratio: item.paid_ratio || null,
                min_unit: item.min_unit,
                issuance_rules: JSON.stringify(item.issuance_rules),
                usage_rules: JSON.stringify(item.usage_rules),
                status: 'ACTIVE',
                sort_order: item.sort_order,
                created_by: Number(userId || 0),
                updated_by: Number(userId || 0)
            }, tenantId);
            createdCount += 1;
            continue;
        }

        if (item.name === '年假') {
            const rules = JSON.parse(existed.issuance_rules || '{}');
            const shouldUpdate =
                rules?.issue_cycle !== 'YEARLY' ||
                rules?.issue_amount_type !== 'TIERED' ||
                !Array.isArray(rules?.work_seniority_rules) ||
                !Array.isArray(rules?.company_seniority_rules) ||
                Number(rules?.cap_days ?? 0) !== 15 ||
                Number(rules?.rounding_unit ?? 0) !== 0.5;
            if (shouldUpdate) {
                await leaveRepository.updateLeaveType(existed.id, {
                    issuance_rules: JSON.stringify(annualLeaveIssuanceRules),
                    paid_type: item.paid_type,
                    min_unit: item.min_unit,
                    updated_by: Number(userId || 0)
                }, tenantId);
                updatedCount += 1;
            }
        }
    }

    return {
        createdCount,
        updatedCount,
        skipped: createdCount === 0 && updatedCount === 0
    };
};
