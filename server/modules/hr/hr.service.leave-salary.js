import { randomUUID } from 'crypto';
import {
    createEmployeeAssurance,
    createSalary,
    createSalaryBase,
    createSickLeave,
    deleteSalary,
    deleteSickLeaveById,
    findEmployeeAssuranceById,
    findLatestSalaryByEmployee,
    findSalaryBaseById,
    findSalaryByEmployeeAndEffectiveDate,
    findSalaryById,
    findSickLeaveById,
    insertSalaryAudit,
    listEmployeeAssurance,
    listSalaryBase,
    listSalaryHistoryByEmployee,
    listSalaryRecords,
    listSickLeave,
    updateEmployeeAssurance,
    updateSalary,
    updateSalaryBase,
    updateSickLeave
} from './hr.repository.js';
import { resolveApprovalStepsFromStore } from '../approval_center/approvalFlowDefinition.service.js';
import { applyTaskAction, createApprovalInstance } from '../approval_center/kernel/approvalKernel.service.js';
import {
    enrichSickLeaveRowsWithApprovalPipeline,
    findCurrentPendingTaskForSickLeave
} from './hr.sickLeave.approval.js';
import { LOGGED_IN_USER_ROLE_NAME } from '../../config/permissions.js';
import {
    canManageSalary,
    canViewAllLeave,
    ensureAuthenticated,
    ensureLeaveOwnerOrAdmin,
    ensureLeaveViewAccess,
    ensureSalaryReadAccess,
    ensureSalaryWriteAccess
} from './hr.acl.js';
import {
    decryptNumber,
    encryptNumber,
    toDateOnly,
    toNumber,
    toPagedResult
} from './hr.service.shared.js';

/** Sick-leave self-service: block non-pending edits for baseline / legacy staff primary role (session `x-user-role`). */
const isPrimaryRoleRestrictedForLeaveSelfService = (role) => {
    const x = String(role || '').trim();
    return !x || x === LOGGED_IN_USER_ROLE_NAME || x === 'Employee';
};

const calcDays = (startDate, endDate) => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const ms = end.getTime() - start.getTime();
    return Math.max(Math.floor(ms / (1000 * 60 * 60 * 24)) + 1, 1);
};

const mapSickLeave = (row) => ({
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    leaveType: row.leave_type,
    startDate: toDateOnly(row.start_date),
    endDate: toDateOnly(row.end_date),
    days: toNumber(row.days),
    reason: row.reason,
    status: row.status,
    reviewComment: row.review_comment,
    reviewedBy: row.reviewed_by,
    reviewedByName: row.reviewed_by_name,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    approvalPipelineReady: row._approvalPipelineReady === true,
    approvalActionAllowed: row._approvalActionAllowed === true
});

const mapSalary = (row) => ({
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    effectiveDate: toDateOnly(row.effective_date),
    currency: row.currency,
    baseSalary: decryptNumber(row.base_salary_enc),
    bonus: decryptNumber(row.bonus_enc),
    allowance: decryptNumber(row.allowance_enc),
    totalComp: decryptNumber(row.total_comp_enc),
    fixedSalary: decryptNumber(row.fixed_salary_enc, decryptNumber(row.base_salary_enc) + decryptNumber(row.bonus_enc)),
    otherDeduction: decryptNumber(row.other_deduction_enc, decryptNumber(row.deduction_enc)),
    payableSalary: decryptNumber(row.payable_salary_enc, decryptNumber(row.total_comp_enc)),
    pension: decryptNumber(row.pension_enc, 0),
    medical: decryptNumber(row.medical_enc, 0),
    unemployment: decryptNumber(row.unemployment_enc, 0),
    housingFund: decryptNumber(row.housing_fund_enc, 0),
    preTaxSalary: decryptNumber(
        row.pre_tax_salary_enc,
        decryptNumber(row.total_comp_enc) - (
            decryptNumber(row.pension_enc, 0)
            + decryptNumber(row.medical_enc, 0)
            + decryptNumber(row.unemployment_enc, 0)
            + decryptNumber(row.housing_fund_enc, 0)
        )
    ),
    personalTax: decryptNumber(row.personal_tax_enc, 0),
    actualSalary: decryptNumber(
        row.actual_salary_enc,
        decryptNumber(row.pre_tax_salary_enc, decryptNumber(row.total_comp_enc)) - decryptNumber(row.personal_tax_enc, 0)
    ),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const mapSalaryBase = (row) => ({
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    effectiveDate: toDateOnly(row.effective_date),
    baseSalary: decryptNumber(row.base_salary_enc),
    bonus: decryptNumber(row.bonus_enc),
    allowance: decryptNumber(row.allowance_enc),
    allowanceDescription: row.allowance_description || '',
    houseFundingBase: decryptNumber(row.house_funding_base_enc),
    pension: decryptNumber(row.pension_enc),
    medical: decryptNumber(row.medical_enc),
    unemployment: decryptNumber(row.unemployment_enc),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const mapEmployeeAssurance = (row) => ({
    id: row.id,
    pension: decryptNumber(row.pension_enc),
    medical: decryptNumber(row.medical_enc),
    unemployment: decryptNumber(row.unemployment_enc),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const createSickLeaveRequest = async (ctx, payload) => {
    const employeeId = Number(payload.employeeId || ctx.id);
    ensureLeaveOwnerOrAdmin(ctx, employeeId);
    const startDate = payload.startDate;
    const endDate = payload.endDate;
    if (!startDate || !endDate) throw new Error('startDate and endDate are required');
    const id = randomUUID();
    const leaveTypeLabel = String(payload.leaveType || 'Sick Leave');
    await createSickLeave({
        id,
        employeeId,
        leaveType: leaveTypeLabel,
        startDate,
        endDate,
        days: calcDays(startDate, endDate),
        reason: payload.reason
    });
    try {
        const approvalSteps = await resolveApprovalStepsFromStore('sick_leave', employeeId, ctx.tenantId);
        await createApprovalInstance({
            domainType: 'sick_leave',
            domainId: id,
            title: `Sick leave: ${leaveTypeLabel}`,
            applicantUserId: employeeId,
            tasks: approvalSteps.map((step, i) => ({
                stepNo: i + 1,
                stepKey: `step_${i + 1}`,
                assigneeUserId: step.approver_id != null ? Number(step.approver_id) : null,
                assigneeRole: step.approver_role || null
            }))
        });
    } catch (err) {
        await deleteSickLeaveById(id);
        throw err;
    }
    return mapSickLeave(await findSickLeaveById(id));
};

export const getSickLeaveList = async (ctx, { employeeId, status, page, limit }) => {
    const resolvedEmployeeId = employeeId ? Number(employeeId) : null;
    if (resolvedEmployeeId) ensureLeaveViewAccess(ctx, resolvedEmployeeId);
    const scopeEmployeeId = resolvedEmployeeId || (!canViewAllLeave(ctx) ? ctx.id : null);
    const raw = await listSickLeave({ employeeId: scopeEmployeeId, status: status || null, page, limit, tenantId: ctx.tenantId });
    const enrichedRows = await enrichSickLeaveRowsWithApprovalPipeline(raw.rows, ctx);
    return toPagedResult({ ...raw, rows: enrichedRows }, mapSickLeave);
};

export const editSickLeaveRequest = async (ctx, id, payload) => {
    const existing = await findSickLeaveById(id);
    if (!existing) throw new Error('Sick leave request not found');
    ensureLeaveOwnerOrAdmin(ctx, existing.employee_id);
    if (existing.status !== 'Pending' && isPrimaryRoleRestrictedForLeaveSelfService(ctx.role)) {
        const error = new Error('Only pending requests can be edited');
        error.statusCode = 400;
        throw error;
    }
    await updateSickLeave(id, {
        leaveType: payload.leaveType || existing.leave_type,
        startDate: payload.startDate || existing.start_date,
        endDate: payload.endDate || existing.end_date,
        days: calcDays(payload.startDate || existing.start_date, payload.endDate || existing.end_date),
        reason: payload.reason ?? existing.reason
    });
    return mapSickLeave(await findSickLeaveById(id));
};

function assertSickLeavePendingForReview(existing) {
    const st = String(existing?.status || '').trim();
    if (st !== 'Pending') {
        const err = new Error(
            st === ''
                ? 'Sick leave request has no valid status'
                : `Sick leave request is not pending approval (current status: ${st})`
        );
        err.statusCode = 400;
        throw err;
    }
}

export const approveSickLeaveRequest = async (ctx, id, reviewComment) => {
    ensureAuthenticated(ctx);
    const existing = await findSickLeaveById(id);
    if (!existing) throw new Error('Sick leave request not found');
    assertSickLeavePendingForReview(existing);

    const task = await findCurrentPendingTaskForSickLeave(id);
    if (!task) {
        const err = new Error('No pending approval task for this sick leave request');
        err.statusCode = 400;
        err.errorCode = 'HR_SICK_LEAVE_NO_PENDING_TASK';
        throw err;
    }
    await applyTaskAction({
        taskId: task.id,
        actionKey: 'APPROVE',
        actorUserId: ctx.id,
        comment: reviewComment != null ? String(reviewComment) : null,
        clientEntry: 'hr_module'
    });
    return mapSickLeave(await findSickLeaveById(id));
};

export const rejectSickLeaveRequest = async (ctx, id, reviewComment) => {
    ensureAuthenticated(ctx);
    const existing = await findSickLeaveById(id);
    if (!existing) throw new Error('Sick leave request not found');
    assertSickLeavePendingForReview(existing);

    const task = await findCurrentPendingTaskForSickLeave(id);
    if (!task) {
        const err = new Error('No pending approval task for this sick leave request');
        err.statusCode = 400;
        err.errorCode = 'HR_SICK_LEAVE_NO_PENDING_TASK';
        throw err;
    }
    await applyTaskAction({
        taskId: task.id,
        actionKey: 'REJECT',
        actorUserId: ctx.id,
        comment: reviewComment != null ? String(reviewComment) : null,
        clientEntry: 'hr_module'
    });
    return mapSickLeave(await findSickLeaveById(id));
};

export const createSalaryRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const employeeId = Number(payload.employeeId);
    if (!employeeId) throw new Error('employeeId is required');
    const effectiveDate = toDateOnly(payload.effectiveDate);
    if (!effectiveDate) throw new Error('effectiveDate is required');
    const existingSalary = await findSalaryByEmployeeAndEffectiveDate({ employeeId, effectiveDate });
    if (existingSalary) {
        const error = new Error('Salary record already exists for this employee and effective date');
        error.statusCode = 409;
        throw error;
    }
    const baseSalary = toNumber(payload.baseSalary, 0);
    const bonus = toNumber(payload.bonus, 0);
    const allowance = toNumber(payload.allowance, 0);
    const fixedSalary = toNumber(payload.fixedSalary, baseSalary + bonus);
    const otherDeduction = toNumber(payload.otherDeduction, 0);
    const totalComp = baseSalary + bonus + allowance - otherDeduction;
    const payableSalary = toNumber(payload.payableSalary, totalComp);
    const pension = toNumber(payload.pension, 0);
    const medical = toNumber(payload.medical, 0);
    const unemployment = toNumber(payload.unemployment, 0);
    const housingFund = toNumber(payload.housingFund, 0);
    const preTaxSalary = toNumber(payload.preTaxSalary, payableSalary - (pension + medical + unemployment + housingFund));
    const personalTax = toNumber(payload.personalTax, 0);
    const actualSalary = toNumber(payload.actualSalary, preTaxSalary - personalTax);
    const id = randomUUID();
    await createSalary({
        id,
        employeeId,
        effectiveDate,
        currency: payload.currency || 'CNY',
        baseSalaryEnc: encryptNumber(baseSalary),
        bonusEnc: encryptNumber(bonus),
        allowanceEnc: encryptNumber(allowance),
        deductionEnc: encryptNumber(otherDeduction),
        totalCompEnc: encryptNumber(totalComp),
        fixedSalaryEnc: encryptNumber(fixedSalary),
        otherDeductionEnc: encryptNumber(otherDeduction),
        payableSalaryEnc: encryptNumber(payableSalary),
        pensionEnc: encryptNumber(pension),
        medicalEnc: encryptNumber(medical),
        unemploymentEnc: encryptNumber(unemployment),
        housingFundEnc: encryptNumber(housingFund),
        preTaxSalaryEnc: encryptNumber(preTaxSalary),
        personalTaxEnc: encryptNumber(personalTax),
        actualSalaryEnc: encryptNumber(actualSalary),
        createdBy: ctx.id
    });
    return mapSalary(await findSalaryById(id));
};

export const editSalaryRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findSalaryById(id);
    if (!existing) throw new Error('Salary record not found');
    const effectiveDate = toDateOnly(payload.effectiveDate || existing.effective_date);
    if (!effectiveDate) throw new Error('effectiveDate is required');
    const duplicateSalary = await findSalaryByEmployeeAndEffectiveDate({
        employeeId: Number(existing.employee_id),
        effectiveDate,
        excludeId: id
    });
    if (duplicateSalary) {
        const error = new Error('Salary record already exists for this employee and effective date');
        error.statusCode = 409;
        throw error;
    }
    const baseSalary = toNumber(payload.baseSalary, decryptNumber(existing.base_salary_enc));
    const bonus = toNumber(payload.bonus, decryptNumber(existing.bonus_enc));
    const allowance = toNumber(payload.allowance, decryptNumber(existing.allowance_enc));
    const fixedSalary = toNumber(payload.fixedSalary, decryptNumber(existing.fixed_salary_enc, baseSalary + bonus));
    const otherDeduction = toNumber(payload.otherDeduction, decryptNumber(existing.other_deduction_enc, decryptNumber(existing.deduction_enc)));
    const totalComp = baseSalary + bonus + allowance - otherDeduction;
    const payableSalary = toNumber(payload.payableSalary, decryptNumber(existing.payable_salary_enc, totalComp));
    const pension = toNumber(payload.pension, decryptNumber(existing.pension_enc, 0));
    const medical = toNumber(payload.medical, decryptNumber(existing.medical_enc, 0));
    const unemployment = toNumber(payload.unemployment, decryptNumber(existing.unemployment_enc, 0));
    const housingFund = toNumber(payload.housingFund, decryptNumber(existing.housing_fund_enc, 0));
    const preTaxSalary = toNumber(payload.preTaxSalary, decryptNumber(existing.pre_tax_salary_enc, payableSalary - (pension + medical + unemployment + housingFund)));
    const personalTax = toNumber(payload.personalTax, decryptNumber(existing.personal_tax_enc, 0));
    const actualSalary = toNumber(payload.actualSalary, decryptNumber(existing.actual_salary_enc, preTaxSalary - personalTax));
    await updateSalary(id, {
        effectiveDate,
        currency: payload.currency || existing.currency,
        baseSalaryEnc: encryptNumber(baseSalary),
        bonusEnc: encryptNumber(bonus),
        allowanceEnc: encryptNumber(allowance),
        deductionEnc: encryptNumber(otherDeduction),
        totalCompEnc: encryptNumber(totalComp),
        fixedSalaryEnc: encryptNumber(fixedSalary),
        otherDeductionEnc: encryptNumber(otherDeduction),
        payableSalaryEnc: encryptNumber(payableSalary),
        pensionEnc: encryptNumber(pension),
        medicalEnc: encryptNumber(medical),
        unemploymentEnc: encryptNumber(unemployment),
        housingFundEnc: encryptNumber(housingFund),
        preTaxSalaryEnc: encryptNumber(preTaxSalary),
        personalTaxEnc: encryptNumber(personalTax),
        actualSalaryEnc: encryptNumber(actualSalary)
    });
    return mapSalary(await findSalaryById(id));
};

export const removeSalaryRecord = async (ctx, id) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findSalaryById(id);
    if (!existing) throw new Error('Salary record not found');
    await deleteSalary(id);
    return { id: String(id) };
};

export const getMySalary = async (ctx) => {
    ensureSalaryReadAccess(ctx, ctx.id);
    const row = await findLatestSalaryByEmployee(ctx.id);
    if (!row) return null;
    await insertSalaryAudit({ actorUserId: ctx.id, targetEmployeeId: ctx.id, action: 'READ_SELF', reason: 'Self salary view' });
    return mapSalary(row);
};

export const getMySalaryHistory = async (ctx, { page, limit }) => getEmployeeSalaryHistory(ctx, ctx.id, { page, limit });

export const getEmployeeSalary = async (ctx, employeeId) => {
    ensureSalaryReadAccess(ctx, employeeId);
    const row = await findLatestSalaryByEmployee(employeeId);
    if (!row) return null;
    await insertSalaryAudit({ actorUserId: ctx.id, targetEmployeeId: Number(employeeId), action: 'READ', reason: 'Employee salary view' });
    return mapSalary(row);
};

export const getEmployeeSalaryHistory = async (ctx, employeeId, { page, limit }) => {
    ensureSalaryReadAccess(ctx, employeeId);
    const result = await listSalaryHistoryByEmployee(employeeId, { page, limit, tenantId: ctx.tenantId });
    await insertSalaryAudit({ actorUserId: ctx.id, targetEmployeeId: Number(employeeId), action: 'READ_HISTORY', reason: 'Employee salary history view' });
    return toPagedResult(result, mapSalary);
};

export const getSalaryRecordForPdf = async (ctx, id) => {
    const row = await findSalaryById(id);
    if (!row) throw new Error('Salary record not found');
    ensureSalaryReadAccess(ctx, row.employee_id);
    await insertSalaryAudit({ actorUserId: ctx.id, targetEmployeeId: Number(row.employee_id), action: 'READ_PAYSLIP', reason: 'Salary PDF download' });
    return mapSalary(row);
};

export const getSalaryRecords = async (ctx, { employeeId, page, limit }) => {
    const resolvedEmployeeId = employeeId ? Number(employeeId) : null;
    if (resolvedEmployeeId) {
        ensureSalaryReadAccess(ctx, resolvedEmployeeId);
    } else {
        ensureSalaryWriteAccess(ctx);
    }
    return toPagedResult(await listSalaryRecords({ employeeId: resolvedEmployeeId || null, page, limit, tenantId: ctx.tenantId }), mapSalary);
};

export const createSalaryBaseRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const employeeId = Number(payload.employeeId);
    if (!employeeId) throw new Error('employeeId is required');
    const effectiveDate = toDateOnly(payload.effectiveDate);
    if (!effectiveDate) throw new Error('effectiveDate is required');
    const id = randomUUID();
    await createSalaryBase({
        id,
        employeeId,
        effectiveDate,
        baseSalaryEnc: encryptNumber(toNumber(payload.baseSalary, 0)),
        bonusEnc: encryptNumber(toNumber(payload.bonus, 0)),
        allowanceEnc: encryptNumber(toNumber(payload.allowance, 0)),
        allowanceDescription: payload.allowanceDescription || null,
        houseFundingBaseEnc: encryptNumber(toNumber(payload.houseFundingBase, 0)),
        pensionEnc: encryptNumber(toNumber(payload.pension, 0)),
        medicalEnc: encryptNumber(toNumber(payload.medical, 0)),
        unemploymentEnc: encryptNumber(toNumber(payload.unemployment, 0)),
        createdBy: ctx.id
    });
    return mapSalaryBase(await findSalaryBaseById(id));
};

export const editSalaryBaseRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findSalaryBaseById(id);
    if (!existing) throw new Error('Salary base record not found');
    const effectiveDate = toDateOnly(payload.effectiveDate || existing.effective_date);
    if (!effectiveDate) throw new Error('effectiveDate is required');
    await updateSalaryBase(id, {
        effectiveDate,
        baseSalaryEnc: encryptNumber(toNumber(payload.baseSalary, decryptNumber(existing.base_salary_enc))),
        bonusEnc: encryptNumber(toNumber(payload.bonus, decryptNumber(existing.bonus_enc))),
        allowanceEnc: encryptNumber(toNumber(payload.allowance, decryptNumber(existing.allowance_enc))),
        allowanceDescription: payload.allowanceDescription ?? existing.allowance_description ?? null,
        houseFundingBaseEnc: encryptNumber(toNumber(payload.houseFundingBase, decryptNumber(existing.house_funding_base_enc))),
        pensionEnc: encryptNumber(toNumber(payload.pension, decryptNumber(existing.pension_enc))),
        medicalEnc: encryptNumber(toNumber(payload.medical, decryptNumber(existing.medical_enc))),
        unemploymentEnc: encryptNumber(toNumber(payload.unemployment, decryptNumber(existing.unemployment_enc)))
    });
    return mapSalaryBase(await findSalaryBaseById(id));
};

export const getSalaryBaseList = async (ctx, { employeeId, page, limit }) => {
    const requestedEmployeeId = employeeId ? Number(employeeId) : null;
    const isPrivileged = canManageSalary(ctx);
    const scopeEmployeeId = requestedEmployeeId || (!isPrivileged ? Number(ctx.id || 0) : null);
    if (scopeEmployeeId) {
        ensureSalaryReadAccess(ctx, scopeEmployeeId);
    } else {
        ensureSalaryWriteAccess(ctx);
    }
    return toPagedResult(await listSalaryBase({ employeeId: scopeEmployeeId || null, page, limit, tenantId: ctx.tenantId }), mapSalaryBase);
};

export const getEmployeeAssuranceList = async (ctx, { page, limit }) => {
    ensureSalaryWriteAccess(ctx);
    return toPagedResult(await listEmployeeAssurance({ page, limit, tenantId: ctx.tenantId }), mapEmployeeAssurance);
};

export const createEmployeeAssuranceRecord = async (ctx, payload) => {
    ensureSalaryWriteAccess(ctx);
    const id = randomUUID();
    await createEmployeeAssurance({
        id,
        pensionEnc: encryptNumber(toNumber(payload.pension, 0)),
        medicalEnc: encryptNumber(toNumber(payload.medical, 0)),
        unemploymentEnc: encryptNumber(toNumber(payload.unemployment, 0)),
        createdBy: ctx.id
    });
    return mapEmployeeAssurance(await findEmployeeAssuranceById(id));
};

export const editEmployeeAssuranceRecord = async (ctx, id, payload) => {
    ensureSalaryWriteAccess(ctx);
    const existing = await findEmployeeAssuranceById(id);
    if (!existing) throw new Error('Employee assurance record not found');
    await updateEmployeeAssurance(id, {
        pensionEnc: encryptNumber(toNumber(payload.pension, decryptNumber(existing.pension_enc))),
        medicalEnc: encryptNumber(toNumber(payload.medical, decryptNumber(existing.medical_enc))),
        unemploymentEnc: encryptNumber(toNumber(payload.unemployment, decryptNumber(existing.unemployment_enc)))
    });
    return mapEmployeeAssurance(await findEmployeeAssuranceById(id));
};
