export const toDecimal = (value, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

export const toPagedData = (result, mapper) => ({
    data: result.rows.map(mapper),
    pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
    }
});

export const maskBankCardNumber = (cardNumber) => {
    if (!cardNumber) return '';
    const clean = String(cardNumber).replace(/\s/g, '');
    if (clean.length < 10) return clean;
    return clean.slice(0, 6) + '*'.repeat(clean.length - 10) + clean.slice(-4);
};

export const mapOrganization = (row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    parentOrgId: row.parent_org_id,
    status: row.status,
    managerUserId: row.manager_user_id,
    managerName: row.manager_name,
    description: row.description,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const mapEmployeeProfileBasic = (row) => ({
    id: row.id,
    userId: row.user_id,
    employeeNo: row.employee_no,
    userName: row.user_name,
    userEmail: row.user_email,
    orgName: row.org_name,
    positionId: row.position_id,
    lineManagerName: row.line_manager_name,
    joinDate: row.join_date,
    employmentStatus: row.employment_status,
    phone: row.phone,
    /** List query already selects these; required so HR UI (e.g. after bulk import) can show bank fields from GET /hrm/employees. */
    bankName: row.bank_name,
    bankCardNumber: row.bank_card_number,
    /** Education + emergency (same columns as mapEmployeeProfile); list SQL already selects them. */
    universityName: row.university_name,
    major: row.major,
    degree: row.degree,
    educationLevel: row.education_level,
    enrollmentDate: row.enrollment_date,
    graduationDate: row.graduation_date,
    isFullTime: row.is_full_time === null || row.is_full_time === undefined ? null : Boolean(row.is_full_time),
    campusPositionsHonors: row.campus_positions_honors,
    emergencyContactName: row.emergency_contact_name,
    emergencyContactRelationship: row.emergency_contact_relationship,
    emergencyContactPhone: row.emergency_contact_phone,
    emergencyContactAddress: row.emergency_contact_address
});

export const mapEmployeeProfile = (row, options = {}) => {
    const maskSensitive = options.maskSensitive !== false;
    return {
        id: row.id,
        teamId: row.team_id,
        userId: row.user_id,
        userName: row.user_name,
        userEmail: row.user_email,
        employeeNo: row.employee_no,
        orgId: row.org_id,
        orgName: row.org_name,
        positionId: row.position_id,
        lineManagerUserId: row.line_manager_user_id,
        lineManagerName: row.line_manager_name,
        birthDate: row.birth_date,
        joinDate: row.join_date,
        probationEndDate: row.probation_end_date,
        firstWorkingDate: row.first_working_date,
        lastWorkingDay: row.last_working_day,
        employmentStatus: row.employment_status,
        gender: row.gender,
        oneChild: Boolean(row.one_child),
        workLocation: row.work_location,
        phone: row.phone,
        laborContract: row.labor_contract,
        personalEmail: row.personal_email,
        employmentType: row.employment_type,
        chineseIdNumber: maskSensitive ? null : row.chinese_id_number,
        idExpiryDate: row.id_expiry_date,
        homeAddress: row.home_address,
        registeredResidenceCity: row.registered_residence_city,
        registeredResidenceFullAddress: row.registered_residence_full_address,
        nation: row.nation,
        chineseNationality: row.chinese_nationality,
        politicsStatus: row.politics_status,
        maritalStatus: row.marital_status,
        bankCardNumber: maskSensitive ? maskBankCardNumber(row.bank_card_number) : row.bank_card_number,
        bankName: row.bank_name,
        socialSecurityPaymentLocation: row.social_security_payment_location,
        socialSecurityContributionBase: row.social_security_contribution_base,
        universityName: row.university_name,
        major: row.major,
        degree: row.degree,
        educationLevel: row.education_level,
        enrollmentDate: row.enrollment_date,
        graduationDate: row.graduation_date,
        isFullTime: row.is_full_time === null || row.is_full_time === undefined ? null : Boolean(row.is_full_time),
        campusPositionsHonors: row.campus_positions_honors,
        emergencyContactName: row.emergency_contact_name,
        emergencyContactRelationship: row.emergency_contact_relationship,
        emergencyContactPhone: row.emergency_contact_phone,
        emergencyContactAddress: row.emergency_contact_address,
        laborContracts: Array.isArray(row.labor_contracts) ? row.labor_contracts : [],
        createdBy: row.created_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

export const mapLaborContract = (row) => ({
    id: row.id,
    userId: row.user_id,
    signedDate: row.signed_date,
    startDate: row.start_date,
    endDate: row.end_date,
    expirationReminderDays: row.expiration_reminder_days,
    description: row.description || '',
    contractFileUrl: row.contract_file_url || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const mapLifecycleHistory = (row) => ({
    id: row.id,
    teamMemberId: row.user_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    effectiveDate: row.effective_date,
    reason: row.reason,
    changedBy: row.changed_by,
    changedByName: row.changed_by_name,
    createdAt: row.created_at
});

export const mapAttendanceRecord = (row) => ({
    id: row.id,
    teamMemberId: row.user_id,
    userId: row.user_id,
    userName: row.user_name,
    workDate: row.work_date,
    status: row.status,
    checkInAt: row.check_in_at,
    checkOutAt: row.check_out_at,
    workedHours: toDecimal(row.worked_hours, 0),
    remark: row.remark,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const mapChecklistTemplate = (row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    triggerEvent: row.trigger_event,
    status: row.status,
    templateJson: row.template_json,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const mapChecklistInstance = (row) => ({
    id: row.id,
    templateId: row.template_id,
    templateName: row.template_name,
    teamMemberId: row.user_id,
    userId: row.user_id,
    employeeName: row.employee_name,
    instanceType: row.instance_type,
    status: row.status,
    dueDate: row.due_date,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const mapChecklistTask = (row) => ({
    id: row.id,
    instanceId: row.instance_id,
    title: row.title,
    ownerUserId: row.owner_user_id,
    ownerName: row.owner_name,
    status: row.status,
    dueDate: row.due_date,
    completedAt: row.completed_at,
    remark: row.remark,
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const mapPerformanceCycle = (row) => ({
    id: row.id,
    name: row.name,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const mapCompensationChange = (row, options = {}) => ({
    id: row.id,
    teamMemberId: row.user_id,
    userId: row.user_id,
    employeeName: row.employee_name,
    effectiveDate: row.effective_date,
    currency: row.currency,
    currentTotal: options.maskSensitive ? null : toDecimal(row.current_total, 0),
    proposedTotal: options.maskSensitive ? null : toDecimal(row.proposed_total, 0),
    changeType: row.change_type,
    status: row.status,
    reason: row.reason,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});
