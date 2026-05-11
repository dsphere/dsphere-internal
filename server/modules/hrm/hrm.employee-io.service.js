import XLSX from 'xlsx';
import {
    canManageHrmMaster,
    ensureHrmEmployeeExportAccess,
    ensureHrmEmployeeImportAccess,
    ensureHrmFeatureEnabled
} from './hrm.acl.js';
import { createHrmEmployeeProfile, updateHrmEmployeeProfile } from './hrm.employee.service.js';
import { listEmployeeProfiles, findEmployeeProfileByUserId } from './hrm.repository.js';
import pool from './hrm.repository.shared.js';
import {
    attachLaborContractsToProfiles,
    EDUCATION_LEVELS,
    EMERGENCY_RELATIONSHIPS,
    EMPLOYMENT_STATUSES,
    mapEmployeeProfile,
    toNullableDate,
    toNullableDecimal,
    toNullableEnumText,
    toNullableText,
    validateEmployeeRequiredFields
} from './hrm.service.utils.js';

const formatDateCell = (value) => {
    if (value == null || value === '') return '';
    if (typeof value === 'string') return value;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value.toISOString().slice(0, 10);
    }
    return String(value);
};

const pickPrimaryLaborContract = (laborContracts) => {
    if (!Array.isArray(laborContracts) || laborContracts.length === 0) return null;
    const sorted = [...laborContracts].sort((a, b) => {
        const as = String(a?.startDate || a?.signedDate || '');
        const bs = String(b?.startDate || b?.signedDate || '');
        return bs.localeCompare(as);
    });
    return sorted[0] || null;
};

export const exportHrmEmployeeProfiles = async (ctx, query = {}, tenantId) => {
    ensureHrmFeatureEnabled();
    ensureHrmEmployeeExportAccess(ctx);
    const { orgId, employmentStatus, includeSensitive } = query;
    const result = await listEmployeeProfiles({
        orgId,
        employmentStatus,
        page: 1,
        limit: 1000,
        tenantId
    });
    const rowsWithContracts = await attachLaborContractsToProfiles(result.rows, tenantId);
    const includeSensitiveData = includeSensitive === 'true' && canManageHrmMaster(ctx);
    const data = rowsWithContracts.map((row) => {
        const mapped = mapEmployeeProfile(row, { maskSensitive: !includeSensitiveData });
        const primary = pickPrimaryLaborContract(mapped.laborContracts);
        return {
            '工号': mapped.employeeNo || '',
            '姓名': mapped.userName || '',
            '邮箱': mapped.userEmail || '',
            '手机号': mapped.phone || '',
            '性别': mapped.gender || '',
            '出生日期': formatDateCell(mapped.birthDate),
            '民族': mapped.nation || '',
            '婚姻状况': mapped.maritalStatus || '',
            '政治面貌': mapped.politicsStatus || '',
            '身份证号': includeSensitiveData ? mapped.chineseIdNumber || '' : '',
            '身份证有效期': formatDateCell(mapped.idExpiryDate),
            '组织': mapped.orgName || '',
            '职位': mapped.positionId || '',
            '直属经理': mapped.lineManagerName || '',
            '入职日期': formatDateCell(mapped.joinDate),
            '首次参加工作日期': formatDateCell(mapped.firstWorkingDate),
            '雇佣状态': mapped.employmentStatus || '',
            '试用期结束日期': formatDateCell(mapped.probationEndDate),
            '开户行': mapped.bankName || '',
            '户名': mapped.userName || '',
            '银行卡号': includeSensitiveData ? mapped.bankCardNumber || '' : mapped.bankCardNumber || '',
            '学历': mapped.educationLevel || '',
            '毕业院校': mapped.universityName || '',
            '入学日期': formatDateCell(mapped.enrollmentDate),
            '毕业日期': formatDateCell(mapped.graduationDate),
            '专业': mapped.major || '',
            '学位': mapped.degree || '',
            '紧急联系人姓名': mapped.emergencyContactName || '',
            '紧急联系人关系': mapped.emergencyContactRelationship || '',
            '紧急联系人电话': mapped.emergencyContactPhone || '',
            '紧急联系人地址': mapped.emergencyContactAddress || '',
            '合同类型': primary?.description || '',
            '合同开始日期': formatDateCell(primary?.startDate),
            '合同结束日期': formatDateCell(primary?.endDate),
            '社保缴纳地': mapped.socialSecurityPaymentLocation || '',
            '社保缴费基数':
                mapped.socialSecurityContributionBase != null && mapped.socialSecurityContributionBase !== ''
                    ? String(mapped.socialSecurityContributionBase)
                    : ''
        };
    });
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '员工信息');
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

const excelCellToIsoDateString = (value) => {
    if (value == null || value === '') return '';
    if (typeof value === 'number' && Number.isFinite(value)) {
        const parsed = XLSX.SSF.parse_date_code(value);
        if (parsed) {
            const m = String(parsed.m).padStart(2, '0');
            const d = String(parsed.d).padStart(2, '0');
            return `${parsed.y}-${m}-${d}`;
        }
    }
    const s = String(value).trim();
    if (!s) return '';
    const num = Number(s);
    if (Number.isFinite(num) && s === String(num) && !s.includes('-') && !s.includes('/')) {
        const parsed = XLSX.SSF.parse_date_code(num);
        if (parsed) {
            const m = String(parsed.m).padStart(2, '0');
            const d = String(parsed.d).padStart(2, '0');
            return `${parsed.y}-${m}-${d}`;
        }
    }
    return s;
};

export const parseHrmEmployeeExcel = async (ctx, fileBuffer) => {
    ensureHrmFeatureEnabled();
    ensureHrmEmployeeImportAccess(ctx);
    const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
    if (data.length < 2) {
        throw new Error('Excel 文件至少需要包含标题行和一行数据');
    }
    const headers = data[0].map((header) => String(header || '').trim());
    const headerMap = new Map();
    headers.forEach((header, index) => {
        headerMap.set(header, index);
        const base = header.replace(/\*+$/u, '').trim();
        if (base && base !== header && !headerMap.has(base)) {
            headerMap.set(base, index);
        }
    });
    const requiredHeaders = ['工号', '姓名', '邮箱', '入职日期', '首次参加工作日期', '开户行', '银行卡号'];
    const missingHeaders = requiredHeaders.filter((header) => !headerMap.has(header));
    if (missingHeaders.length > 0) {
        throw new Error(`Excel 文件缺少必要的列: ${missingHeaders.join(', ')}`);
    }
    const results = [];
    for (let i = 1; i < data.length; i += 1) {
        const row = data[i];
        const getValue = (header) => {
            const index = headerMap.get(header);
            return index !== undefined ? row[index] : undefined;
        };
        const employee = {
            employeeNo: String(getValue('工号') || '').trim(),
            userName: String(getValue('姓名') || '').trim(),
            userEmail: String(getValue('邮箱') || '').trim(),
            phone: String(getValue('手机号') || '').trim(),
            gender: String(getValue('性别') || '').trim(),
            birthDate: excelCellToIsoDateString(getValue('出生日期')),
            nation: String(getValue('民族') || '').trim(),
            maritalStatus: String(getValue('婚姻状况') || '').trim(),
            politicsStatus: String(getValue('政治面貌') || '').trim(),
            chineseIdNumber: String(getValue('身份证号') || '').trim(),
            idExpiryDate: excelCellToIsoDateString(getValue('身份证有效期')),
            orgName: String(getValue('组织') || '').trim(),
            positionId: String(getValue('职位') || '').trim(),
            lineManagerName: String(getValue('直属经理') || '').trim(),
            joinDate: excelCellToIsoDateString(getValue('入职日期')),
            firstWorkingDate: excelCellToIsoDateString(getValue('首次参加工作日期')),
            employmentStatus: String(getValue('雇佣状态') || 'ACTIVE').trim(),
            probationEndDate: excelCellToIsoDateString(getValue('试用期结束日期')),
            bankName: String(getValue('开户行') || '').trim(),
            bankCardNumber: String(getValue('银行卡号') || '').trim(),
            educationLevel: String(getValue('学历') || '').trim(),
            universityName: String(getValue('毕业院校') || '').trim(),
            enrollmentDate: excelCellToIsoDateString(getValue('入学日期')),
            graduationDate: excelCellToIsoDateString(getValue('毕业日期')),
            major: String(getValue('专业') || '').trim(),
            degree: String(getValue('学位') || '').trim(),
            emergencyContactName: String(getValue('紧急联系人姓名') || '').trim(),
            emergencyContactRelationship: String(getValue('紧急联系人关系') || '').trim(),
            emergencyContactPhone: String(getValue('紧急联系人电话') || '').trim(),
            emergencyContactAddress: String(getValue('紧急联系人地址') || '').trim(),
            contractType: String(getValue('合同类型') || '').trim(),
            contractStartDate: excelCellToIsoDateString(getValue('合同开始日期')),
            contractEndDate: excelCellToIsoDateString(getValue('合同结束日期')),
            socialSecurityPaymentLocation: String(getValue('社保缴纳地') || '').trim(),
            socialSecurityContributionBase: getValue('社保缴费基数')
        };
        const errors = validateEmployeeRequiredFields(employee);
        results.push({
            rowIndex: i,
            employee,
            errors,
            isValid: errors.length === 0
        });
    }
    return {
        totalRows: results.length,
        validRows: results.filter((item) => item.isValid).length,
        invalidRows: results.filter((item) => !item.isValid).length,
        results
    };
};

const normalizeEmploymentStatusForImport = (value) => {
    const raw = String(value || 'ACTIVE').trim().toUpperCase();
    if (EMPLOYMENT_STATUSES.has(raw)) return raw;
    return 'ACTIVE';
};

const findUserIdByEmail = async (email) => {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;
    const [rows] = await pool.query(
        'SELECT id FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1',
        [normalized]
    );
    return rows[0]?.id != null ? Number(rows[0].id) : null;
};

/**
 * Create a minimal users row when the import email has no account yet.
 * No password is set — user can sign in via OTP (see auth routes).
 * New accounts rely on implicit `LoggedInUser` baseline permissions only (empty `role_ids`).
 */
const ensureUserForHrmImport = async (employee) => {
    const email = String(employee.userEmail || '').trim().toLowerCase();
    const name = toNullableText(employee.userName);
    if (!name) {
        return { error: 'USER_NAME_REQUIRED' };
    }
    const roleIdsJson = '[]';
    const phone = toNullableText(employee.phone);

    try {
        const [ins] = await pool.query(
            `INSERT INTO users (name, email, role_ids, phone) VALUES (?, ?, ?, ?)`,
            [name, email, roleIdsJson, phone]
        );
        return { userId: Number(ins.insertId), created: true };
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) {
            const retryId = await findUserIdByEmail(employee.userEmail);
            if (retryId) {
                return { userId: retryId, created: false };
            }
        }
        throw e;
    }
};

const safeEnumOrNull = (value, allowedSet, fieldName) => {
    try {
        return toNullableEnumText(value, allowedSet, fieldName);
    } catch {
        return null;
    }
};

/**
 * Import spreadsheet fields only. Does not set org, line manager, or labor contracts (handled elsewhere / unchanged).
 */
const buildServicePayloadFromImportRow = (employee) => {
    const employmentStatus = normalizeEmploymentStatusForImport(employee.employmentStatus);
    return {
        employeeNo: toNullableText(employee.employeeNo),
        positionId: toNullableText(employee.positionId),
        birthDate: toNullableDate(employee.birthDate),
        joinDate: toNullableDate(employee.joinDate),
        probationEndDate: toNullableDate(employee.probationEndDate),
        firstWorkingDate: toNullableDate(employee.firstWorkingDate),
        employmentStatus,
        gender: toNullableText(employee.gender),
        phone: toNullableText(employee.phone),
        chineseIdNumber: toNullableText(employee.chineseIdNumber),
        idExpiryDate: toNullableDate(employee.idExpiryDate),
        nation: toNullableText(employee.nation),
        politicsStatus: toNullableText(employee.politicsStatus),
        maritalStatus: toNullableText(employee.maritalStatus),
        bankCardNumber: toNullableText(employee.bankCardNumber),
        bankName: toNullableText(employee.bankName),
        socialSecurityPaymentLocation: toNullableText(employee.socialSecurityPaymentLocation),
        socialSecurityContributionBase: toNullableDecimal(employee.socialSecurityContributionBase),
        universityName: toNullableText(employee.universityName),
        major: toNullableText(employee.major),
        degree: toNullableText(employee.degree),
        educationLevel: safeEnumOrNull(employee.educationLevel, EDUCATION_LEVELS, 'educationLevel'),
        enrollmentDate: toNullableDate(employee.enrollmentDate),
        graduationDate: toNullableDate(employee.graduationDate),
        emergencyContactName: toNullableText(employee.emergencyContactName),
        emergencyContactRelationship: safeEnumOrNull(
            employee.emergencyContactRelationship,
            EMERGENCY_RELATIONSHIPS,
            'emergencyContactRelationship'
        ),
        emergencyContactPhone: toNullableText(employee.emergencyContactPhone),
        emergencyContactAddress: toNullableText(employee.emergencyContactAddress)
    };
};

const applyImportedDisplayName = async (userId, userName) => {
    const name = toNullableText(userName);
    if (!name) return;
    await pool.query('UPDATE users SET name = ? WHERE id = ?', [name, userId]);
};

export const importHrmEmployeeProfiles = async (ctx, employees, tenantId) => {
    ensureHrmFeatureEnabled();
    ensureHrmEmployeeImportAccess(ctx);
    const results = [];
    for (const employee of employees) {
        try {
            const errors = validateEmployeeRequiredFields(employee);
            if (!toNullableText(employee.userEmail)) {
                errors.push('EMAIL_REQUIRED');
            }
            if (!toNullableText(employee.employeeNo)) {
                errors.push('EMPLOYEE_NO_REQUIRED');
            }
            if (errors.length > 0) {
                results.push({
                    success: false,
                    employeeNo: employee.employeeNo,
                    userName: employee.userName,
                    errors
                });
                continue;
            }

            let userId = await findUserIdByEmail(employee.userEmail);
            let createdUser = false;
            if (!userId) {
                const ensured = await ensureUserForHrmImport(employee);
                if (ensured.error) {
                    results.push({
                        success: false,
                        employeeNo: employee.employeeNo,
                        userName: employee.userName,
                        errors: [ensured.error]
                    });
                    continue;
                }
                userId = ensured.userId;
                createdUser = ensured.created;
            }

            const payload = buildServicePayloadFromImportRow(employee);
            const existingProfile = await findEmployeeProfileByUserId(userId, tenantId);

            if (existingProfile) {
                await applyImportedDisplayName(userId, employee.userName);
                await updateHrmEmployeeProfile(ctx, userId, payload, { importOverwrite: true });
                results.push({
                    success: true,
                    employeeNo: employee.employeeNo,
                    userName: employee.userName,
                    message: 'UPDATED',
                    createdUser
                });
            } else {
                await createHrmEmployeeProfile(
                    ctx,
                    {
                        userId,
                        ...payload,
                        laborContracts: []
                    },
                    { skipOnboardingNotification: true }
                );
                await applyImportedDisplayName(userId, employee.userName);
                results.push({
                    success: true,
                    employeeNo: employee.employeeNo,
                    userName: employee.userName,
                    message: 'CREATED',
                    createdUser
                });
            }
        } catch (error) {
            results.push({
                success: false,
                employeeNo: employee?.employeeNo,
                userName: employee?.userName,
                errors: [error?.message || 'IMPORT_FAILED']
            });
        }
    }
    return {
        total: results.length,
        success: results.filter((item) => item.success).length,
        failed: results.filter((item) => !item.success).length,
        results
    };
};
