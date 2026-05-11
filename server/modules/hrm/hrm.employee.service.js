import { randomUUID } from 'crypto';
import {
    createEmployeeProfile,
    createLifecycleHistory,
    findEmployeeProfileById,
    findEmployeeProfileByUserId,
    listEmployeeProfiles,
    listLifecycleHistoryByTeamMember,
    replaceEmployeeLaborContracts,
    updateEmployeeProfile
} from './hrm.repository.js';
import {
    ensureAuthenticated,
    ensureHrmFeatureEnabled,
    ensureHrmMasterReadAccess,
    ensureHrmMasterWriteAccess
} from './hrm.acl.js';
import { notifyOnEmployeeOnboardingCreated } from './hrm.notifications.js';
import {
    attachLaborContractsToProfiles,
    EDUCATION_LEVELS,
    EMPLOYMENT_STATUSES,
    EMERGENCY_RELATIONSHIPS,
    mapEmployeeProfile,
    mapEmployeeProfileBasic,
    mapLifecycleHistory,
    normalizeLaborContracts,
    normalizeStatus,
    toNullableBoolean,
    toNullableDate,
    toNullableDecimal,
    toNullableEnumText,
    toNullableInt,
    toNullableText,
    toPagedData
} from './hrm.service.utils.js';

/**
 * Keys produced by bulk import (buildServicePayloadFromImportRow). When updating with
 * importOverwrite, these fields always follow the import row (empty → null), never merge with DB.
 */
const HRM_IMPORT_PROFILE_FIELD_KEYS = new Set([
    'employeeNo',
    'positionId',
    'birthDate',
    'joinDate',
    'probationEndDate',
    'firstWorkingDate',
    'employmentStatus',
    'gender',
    'phone',
    'chineseIdNumber',
    'idExpiryDate',
    'nation',
    'politicsStatus',
    'maritalStatus',
    'bankCardNumber',
    'bankName',
    'socialSecurityPaymentLocation',
    'socialSecurityContributionBase',
    'universityName',
    'major',
    'degree',
    'educationLevel',
    'enrollmentDate',
    'graduationDate',
    'emergencyContactName',
    'emergencyContactRelationship',
    'emergencyContactPhone',
    'emergencyContactAddress'
]);

export const listHrmEmployeeProfiles = async (ctx, query = {}, tenantId = null) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterReadAccess(ctx);
    const employmentStatus = query.employmentStatus
        ? normalizeStatus(query.employmentStatus, EMPLOYMENT_STATUSES, 'ACTIVE')
        : null;
    const result = await listEmployeeProfiles({
        orgId: query.orgId || null,
        employmentStatus,
        page: query.page,
        limit: query.limit,
        tenantId
    });
    return toPagedData(result, mapEmployeeProfileBasic);
};

/**
 * @param {object} [options]
 * @param {boolean} [options.skipOnboardingNotification] — when true, do not send welcome/stakeholder emails (e.g. bulk Excel import).
 */
export const createHrmEmployeeProfile = async (ctx, payload, options = {}, tenantId = null) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const userId = Number(payload.userId);
    if (!userId) throw new Error('userId is required');
    const existingByUser = await findEmployeeProfileByUserId(userId, tenantId);
    if (existingByUser) {
        const error = new Error('Employee profile already exists for this user');
        error.statusCode = 409;
        throw error;
    }
    const employeeNo = toNullableText(payload.employeeNo);
    if (!employeeNo) throw new Error('employeeNo is required');
    const employmentStatus = normalizeStatus(payload.employmentStatus || 'ACTIVE', EMPLOYMENT_STATUSES, 'ACTIVE');
    const userProfileId = await createEmployeeProfile({
        teamId: toNullableInt(payload.teamId),
        userId,
        employeeNo,
        orgId: toNullableText(payload.orgId),
        positionId: toNullableText(payload.positionId),
        lineManagerUserId: toNullableInt(payload.lineManagerUserId),
        birthDate: toNullableDate(payload.birthDate),
        joinDate: toNullableDate(payload.joinDate),
        probationEndDate: toNullableDate(payload.probationEndDate),
        firstWorkingDate: toNullableDate(payload.firstWorkingDate),
        lastWorkingDay: toNullableDate(payload.lastWorkingDay),
        employmentStatus,
        gender: toNullableText(payload.gender),
        workLocation: toNullableText(payload.workLocation),
        phone: toNullableText(payload.phone),
        laborContract: toNullableText(payload.laborContract),
        personalEmail: toNullableText(payload.personalEmail),
        employmentType: toNullableText(payload.employmentType),
        chineseIdNumber: toNullableText(payload.chineseIdNumber),
        idExpiryDate: toNullableDate(payload.idExpiryDate),
        homeAddress: toNullableText(payload.homeAddress),
        registeredResidenceCity: toNullableText(payload.registeredResidenceCity),
        registeredResidenceFullAddress: toNullableText(payload.registeredResidenceFullAddress),
        nation: toNullableText(payload.nation),
        chineseNationality: toNullableText(payload.chineseNationality),
        politicsStatus: toNullableText(payload.politicsStatus),
        maritalStatus: toNullableText(payload.maritalStatus),
        bankCardNumber: toNullableText(payload.bankCardNumber),
        bankName: toNullableText(payload.bankName),
        socialSecurityPaymentLocation: toNullableText(payload.socialSecurityPaymentLocation),
        socialSecurityContributionBase: toNullableDecimal(payload.socialSecurityContributionBase),
        universityName: toNullableText(payload.universityName),
        major: toNullableText(payload.major),
        degree: toNullableText(payload.degree),
        educationLevel: toNullableEnumText(payload.educationLevel, EDUCATION_LEVELS, 'educationLevel'),
        enrollmentDate: toNullableDate(payload.enrollmentDate),
        graduationDate: toNullableDate(payload.graduationDate),
        isFullTime: toNullableBoolean(payload.isFullTime),
        campusPositionsHonors: toNullableText(payload.campusPositionsHonors),
        emergencyContactName: toNullableText(payload.emergencyContactName),
        emergencyContactRelationship: toNullableEnumText(payload.emergencyContactRelationship, EMERGENCY_RELATIONSHIPS, 'emergencyContactRelationship'),
        emergencyContactPhone: toNullableText(payload.emergencyContactPhone),
        emergencyContactAddress: toNullableText(payload.emergencyContactAddress),
        createdBy: ctx.id
    }, tenantId);
    const laborContracts = normalizeLaborContracts(payload.laborContracts);
    await replaceEmployeeLaborContracts(userProfileId, laborContracts, tenantId);
    await createLifecycleHistory({
        id: randomUUID(),
        userId: userProfileId,
        fromStatus: null,
        toStatus: employmentStatus,
        effectiveDate: toNullableDate(payload.joinDate),
        reason: 'Initial profile creation',
        changedBy: ctx.id
    });
    const row = await findEmployeeProfileById(userProfileId, tenantId);
    const [rowWithContracts] = await attachLaborContractsToProfiles([row], tenantId);
    const createdProfile = mapEmployeeProfile(rowWithContracts);
    if (!options.skipOnboardingNotification) {
        await notifyOnEmployeeOnboardingCreated(createdProfile);
    }
    return createdProfile;
};

/**
 * @param {object} [options]
 * @param {boolean} [options.importOverwrite] — bulk import: replace import-managed fields from payload only (no merge with existing).
 */
export const updateHrmEmployeeProfile = async (ctx, id, payload, options = {}, tenantId = null) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const existing = await findEmployeeProfileById(id, tenantId);
    if (!existing) {
        const error = new Error('Employee profile not found');
        error.statusCode = 404;
        throw error;
    }
    const importOverwrite = Boolean(options.importOverwrite);

    const pick = (fieldKey, fromImportRow, fromPatchMerge) => {
        if (importOverwrite && HRM_IMPORT_PROFILE_FIELD_KEYS.has(fieldKey)) {
            return fromImportRow();
        }
        return fromPatchMerge();
    };

    const nextStatus = importOverwrite
        ? normalizeStatus(payload.employmentStatus || 'ACTIVE', EMPLOYMENT_STATUSES, 'ACTIVE')
        : normalizeStatus(
              payload.employmentStatus || existing.employment_status,
              EMPLOYMENT_STATUSES,
              'ACTIVE'
          );

    const sanitizedEmployeeNo = importOverwrite
        ? toNullableText(payload.employeeNo) || ''
        : payload.employeeNo !== undefined
          ? (toNullableText(payload.employeeNo) || toNullableText(existing.employee_no) || '')
          : (toNullableText(existing.employee_no) || '');

    await updateEmployeeProfile(
        id,
        {
        employeeNo: sanitizedEmployeeNo,
        orgId: payload.orgId !== undefined ? toNullableText(payload.orgId) : toNullableText(existing.org_id),
        positionId: pick(
            'positionId',
            () => toNullableText(payload.positionId),
            () => (payload.positionId !== undefined ? toNullableText(payload.positionId) : toNullableText(existing.position_id))
        ),
        lineManagerUserId: payload.lineManagerUserId !== undefined ? toNullableInt(payload.lineManagerUserId) : toNullableInt(existing.line_manager_user_id),
        birthDate: pick(
            'birthDate',
            () => toNullableDate(payload.birthDate),
            () => (payload.birthDate !== undefined ? toNullableDate(payload.birthDate) : toNullableDate(existing.birth_date))
        ),
        joinDate: pick(
            'joinDate',
            () => toNullableDate(payload.joinDate),
            () => (payload.joinDate !== undefined ? toNullableDate(payload.joinDate) : toNullableDate(existing.join_date))
        ),
        probationEndDate: pick(
            'probationEndDate',
            () => toNullableDate(payload.probationEndDate),
            () =>
                payload.probationEndDate !== undefined
                    ? toNullableDate(payload.probationEndDate)
                    : toNullableDate(existing.probation_end_date)
        ),
        firstWorkingDate: pick(
            'firstWorkingDate',
            () => toNullableDate(payload.firstWorkingDate),
            () =>
                payload.firstWorkingDate !== undefined
                    ? toNullableDate(payload.firstWorkingDate)
                    : toNullableDate(existing.first_working_date)
        ),
        lastWorkingDay: payload.lastWorkingDay !== undefined ? toNullableDate(payload.lastWorkingDay) : toNullableDate(existing.last_working_day),
        employmentStatus: nextStatus,
        gender: pick(
            'gender',
            () => toNullableText(payload.gender),
            () => (payload.gender !== undefined ? toNullableText(payload.gender) : toNullableText(existing.gender))
        ),
        oneChild: payload.oneChild !== undefined ? toNullableBoolean(payload.oneChild) : toNullableBoolean(existing.one_child),
        workLocation: payload.workLocation !== undefined ? toNullableText(payload.workLocation) : toNullableText(existing.work_location),
        phone: pick(
            'phone',
            () => toNullableText(payload.phone),
            () => (payload.phone !== undefined ? toNullableText(payload.phone) : toNullableText(existing.phone))
        ),
        laborContract: payload.laborContract !== undefined ? toNullableText(payload.laborContract) : toNullableText(existing.labor_contract),
        personalEmail: payload.personalEmail !== undefined ? toNullableText(payload.personalEmail) : toNullableText(existing.personal_email),
        employmentType: payload.employmentType !== undefined ? toNullableText(payload.employmentType) : toNullableText(existing.employment_type),
        chineseIdNumber: pick(
            'chineseIdNumber',
            () => toNullableText(payload.chineseIdNumber),
            () =>
                payload.chineseIdNumber !== undefined
                    ? toNullableText(payload.chineseIdNumber)
                    : toNullableText(existing.chinese_id_number)
        ),
        idExpiryDate: pick(
            'idExpiryDate',
            () => toNullableDate(payload.idExpiryDate),
            () => (payload.idExpiryDate !== undefined ? toNullableDate(payload.idExpiryDate) : toNullableDate(existing.id_expiry_date))
        ),
        homeAddress: payload.homeAddress !== undefined ? toNullableText(payload.homeAddress) : toNullableText(existing.home_address),
        registeredResidenceCity: payload.registeredResidenceCity !== undefined ? toNullableText(payload.registeredResidenceCity) : toNullableText(existing.registered_residence_city),
        registeredResidenceFullAddress: payload.registeredResidenceFullAddress !== undefined
            ? toNullableText(payload.registeredResidenceFullAddress)
            : toNullableText(existing.registered_residence_full_address),
        nation: pick(
            'nation',
            () => toNullableText(payload.nation),
            () => (payload.nation !== undefined ? toNullableText(payload.nation) : toNullableText(existing.nation))
        ),
        chineseNationality: payload.chineseNationality !== undefined ? toNullableText(payload.chineseNationality) : toNullableText(existing.chinese_nationality),
        politicsStatus: pick(
            'politicsStatus',
            () => toNullableText(payload.politicsStatus),
            () =>
                payload.politicsStatus !== undefined ? toNullableText(payload.politicsStatus) : toNullableText(existing.politics_status)
        ),
        maritalStatus: pick(
            'maritalStatus',
            () => toNullableText(payload.maritalStatus),
            () =>
                payload.maritalStatus !== undefined ? toNullableText(payload.maritalStatus) : toNullableText(existing.marital_status)
        ),
        bankCardNumber: pick(
            'bankCardNumber',
            () => toNullableText(payload.bankCardNumber),
            () =>
                payload.bankCardNumber !== undefined ? toNullableText(payload.bankCardNumber) : toNullableText(existing.bank_card_number)
        ),
        bankName: pick(
            'bankName',
            () => toNullableText(payload.bankName),
            () => (payload.bankName !== undefined ? toNullableText(payload.bankName) : toNullableText(existing.bank_name))
        ),
        socialSecurityPaymentLocation: pick(
            'socialSecurityPaymentLocation',
            () => toNullableText(payload.socialSecurityPaymentLocation),
            () =>
                payload.socialSecurityPaymentLocation !== undefined
                    ? toNullableText(payload.socialSecurityPaymentLocation)
                    : toNullableText(existing.social_security_payment_location)
        ),
        socialSecurityContributionBase: pick(
            'socialSecurityContributionBase',
            () => toNullableDecimal(payload.socialSecurityContributionBase),
            () =>
                payload.socialSecurityContributionBase !== undefined
                    ? toNullableDecimal(payload.socialSecurityContributionBase)
                    : toNullableDecimal(existing.social_security_contribution_base)
        ),
        universityName: pick(
            'universityName',
            () => toNullableText(payload.universityName),
            () =>
                payload.universityName !== undefined ? toNullableText(payload.universityName) : toNullableText(existing.university_name)
        ),
        major: pick(
            'major',
            () => toNullableText(payload.major),
            () => (payload.major !== undefined ? toNullableText(payload.major) : toNullableText(existing.major))
        ),
        degree: pick(
            'degree',
            () => toNullableText(payload.degree),
            () => (payload.degree !== undefined ? toNullableText(payload.degree) : toNullableText(existing.degree))
        ),
        educationLevel: pick(
            'educationLevel',
            () => toNullableEnumText(payload.educationLevel, EDUCATION_LEVELS, 'educationLevel'),
            () =>
                payload.educationLevel !== undefined
                    ? toNullableEnumText(payload.educationLevel, EDUCATION_LEVELS, 'educationLevel')
                    : toNullableText(existing.education_level)
        ),
        enrollmentDate: pick(
            'enrollmentDate',
            () => toNullableDate(payload.enrollmentDate),
            () =>
                payload.enrollmentDate !== undefined ? toNullableDate(payload.enrollmentDate) : toNullableDate(existing.enrollment_date)
        ),
        graduationDate: pick(
            'graduationDate',
            () => toNullableDate(payload.graduationDate),
            () =>
                payload.graduationDate !== undefined ? toNullableDate(payload.graduationDate) : toNullableDate(existing.graduation_date)
        ),
        isFullTime: payload.isFullTime !== undefined ? toNullableBoolean(payload.isFullTime) : toNullableBoolean(existing.is_full_time),
        campusPositionsHonors: payload.campusPositionsHonors !== undefined ? toNullableText(payload.campusPositionsHonors) : toNullableText(existing.campus_positions_honors),
        emergencyContactName: pick(
            'emergencyContactName',
            () => toNullableText(payload.emergencyContactName),
            () =>
                payload.emergencyContactName !== undefined
                    ? toNullableText(payload.emergencyContactName)
                    : toNullableText(existing.emergency_contact_name)
        ),
        emergencyContactRelationship: pick(
            'emergencyContactRelationship',
            () => toNullableEnumText(payload.emergencyContactRelationship, EMERGENCY_RELATIONSHIPS, 'emergencyContactRelationship'),
            () =>
                payload.emergencyContactRelationship !== undefined
                    ? toNullableEnumText(payload.emergencyContactRelationship, EMERGENCY_RELATIONSHIPS, 'emergencyContactRelationship')
                    : toNullableText(existing.emergency_contact_relationship)
        ),
        emergencyContactPhone: pick(
            'emergencyContactPhone',
            () => toNullableText(payload.emergencyContactPhone),
            () =>
                payload.emergencyContactPhone !== undefined
                    ? toNullableText(payload.emergencyContactPhone)
                    : toNullableText(existing.emergency_contact_phone)
        ),
        emergencyContactAddress: pick(
            'emergencyContactAddress',
            () => toNullableText(payload.emergencyContactAddress),
            () =>
                payload.emergencyContactAddress !== undefined
                    ? toNullableText(payload.emergencyContactAddress)
                    : toNullableText(existing.emergency_contact_address)
        )
    },
        tenantId
    );
    if (payload.laborContracts !== undefined) {
        const laborContracts = normalizeLaborContracts(payload.laborContracts);
        await replaceEmployeeLaborContracts(id, laborContracts, tenantId);
    }
    if (String(existing.employment_status || '').toUpperCase() !== nextStatus) {
        await createLifecycleHistory({
            id: randomUUID(),
            userId: id,
            fromStatus: existing.employment_status,
            toStatus: nextStatus,
            effectiveDate: payload.effectiveDate || null,
            reason: payload.lifecycleReason || null,
            changedBy: ctx.id
        });
    }
    const updated = await findEmployeeProfileById(id, tenantId);
    const [updatedWithContracts] = await attachLaborContractsToProfiles([updated], tenantId);
    return mapEmployeeProfile(updatedWithContracts);
};

export const getHrmEmployeeLifecycleHistory = async (ctx, teamMemberId, tenantId = null) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    const profile = await findEmployeeProfileById(teamMemberId, tenantId);
    if (!profile) {
        const error = new Error('Employee profile not found');
        error.statusCode = 404;
        throw error;
    }
    if (Number(profile.user_id) !== Number(ctx.id)) {
        ensureHrmMasterReadAccess(ctx);
    }
    const rows = await listLifecycleHistoryByTeamMember(teamMemberId, tenantId);
    return rows.map(mapLifecycleHistory);
};
