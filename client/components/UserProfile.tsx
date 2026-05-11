
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { api } from '../services/api';
import { useNotification } from '../contexts/useNotification';
import { Eye, EyeOff, HardDrive, Lock, Save, Search, Shield, Upload, User as UserIcon, FileSignature, CheckCircle2, XCircle, Tag, CalendarRange, FileText } from 'lucide-react';
import RichTextEditor from './uicontrols/RichTextEditor';
import { useLanguage } from '../contexts/useLanguage';
import { getPrivateAvatarProxyUrl } from '../utils/avatar';
import { Customer, Project, RDProject, Todo } from '../types';
import StandardDrawer from './uicontrols/StandardDrawer';
import DatePicker from './uicontrols/DatePicker';
import StandardCombox from './uicontrols/StandardCombox';
import PlainTextInput from './uicontrols/PlainTextInput';
import UiTextarea from './uicontrols/UiTextarea';
import { normalizeLeaveTypesResponse, normalizeMyLeaveBalanceRow } from '../utils/leaveApiNormalize';
import { formatUserFacingRolesSummary } from '../utils/userFacingRoleLabel';

type ProfileTab = 'GENERAL' | 'PREFERENCES' | 'STORAGE' | 'PAYROLL' | 'LEAVE_BALANCE' | 'CUSTOMER' | 'SALES_PROJECT' | 'RDPROJECTS' | 'TASKS' | 'SECURITY';

type ProfileStorageCategory = { key: string; label: string; bytes: string };

type ProfileStorageSnapshot = {
    totalBytes: string;
    categories: ProfileStorageCategory[];
    gb?: number;
};

type PayrollRecord = {
    id: string;
    effectiveDate?: string;
    periodLabel: string;
    grossSalary: number;
    deductions: number;
    netSalary: number;
    paymentDate: string;
    status: 'Paid' | 'Pending';
};

type LeaveBalanceRecord = {
    id: string;
    leaveTypeId: string;
    leaveType: string;
    usedDays: number;
    pendingDays: number;
    availableDays: number;
    year: number | string;
};

type LeaveRequestRecord = {
    id: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    days: number;
    reason: string;
    status: string;
    reviewComment?: string;
    reviewedByName?: string;
    reviewedAt?: string;
    createdAt?: string;
    approvalSteps?: Array<{
        key: string;
        label: string;
        assigneeName?: string | null;
        state: 'done' | 'current' | 'upcoming' | 'rejected';
    }>;
};

type TabCacheMap = Record<ProfileTab, boolean>;

const INITIAL_TAB_CACHE: TabCacheMap = {
    GENERAL: true,
    PREFERENCES: true,
    STORAGE: false,
    PAYROLL: false,
    LEAVE_BALANCE: false,
    CUSTOMER: false,
    SALES_PROJECT: false,
    RDPROJECTS: false,
    TASKS: false,
    SECURITY: true
};

const formatCurrency = (amount: number) => new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
}).format(Number(amount) || 0);

const formatBytes = (totalBytes: string | number | bigint | null | undefined) => {
    const raw = typeof totalBytes === 'bigint' ? totalBytes : BigInt(String(totalBytes ?? '0'));
    if (raw === 0n) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let v = Number(raw);
    let u = 0;
    while (v >= 1024 && u < units.length - 1) {
        v /= 1024;
        u += 1;
    }
    const decimals = u === 0 ? 0 : v >= 10 || u === 1 ? 1 : 2;
    return `${v.toFixed(decimals)} ${units[u]}`;
};
const PAYROLL_MASK_TEXT = '••••••';
const normalizeValueKey = (value: string | null | undefined) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** Default `leave_types.name` values from server bootstrap (Chinese) → full i18n keys under hr.leaveType */
const LEAVE_TYPE_ZH_NAME_TO_I18N_KEY: Record<string, string> = {
    病假: 'hr.leaveType.sick.leave',
    年假: 'hr.leaveType.paid.leave',
    年休假: 'hr.leaveType.paid.leave',
    事假: 'hr.leaveType.unpaid.leave',
    无薪假: 'hr.leaveType.unpaid.leave',
    调休假: 'hr.leaveType.shift.leave',
    婚假: 'hr.leaveType.marriage.leave',
    丧假: 'hr.leaveType.funeral.leave',
    产假: 'hr.leaveType.maternity.leave',
    育儿假: 'hr.leaveType.parental.leave',
    探亲假: 'hr.leaveType.home.leave',
    哺乳假: 'hr.leaveType.nursing.leave',
    女神假: 'hr.leaveType.godness.leave',
    婚育假: 'hr.leaveType.marital.leave',
    独生子女护理假: 'hr.leaveType.one.child.care.leave'
};

/** Leave type display name: API may return Chinese ("病假") or English ("Sick Leave"). Try hr.leaveType.* then profile.leave.type.*; otherwise show raw (same idea as SickLeaveSection). */
const resolveLeaveTypeLabel = (raw: string | null | undefined, translate: (key: string) => string): string => {
    const s = String(raw || '').trim();
    if (!s) return '-';
    const zhKey = LEAVE_TYPE_ZH_NAME_TO_I18N_KEY[s];
    if (zhKey) {
        const tr = translate(zhKey);
        if (tr && tr !== zhKey) return tr;
    }
    const slugFromAscii = s
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '');
    if (slugFromAscii) {
        const hrKey = `hr.leaveType.${slugFromAscii}`;
        const hr = translate(hrKey);
        if (hr && hr !== hrKey) return hr;
    }
    const profileKey = `profile.leave.type.${normalizeValueKey(s)}`;
    const pf = translate(profileKey);
    if (pf && pf !== profileKey) return pf;
    return s;
};

const formatPayrollDate = (value: string | null | undefined, locale: string = 'en-US') => {
    if (!value) return '-';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
};
const formatPayrollPeriod = (value: string | null | undefined, locale: string = 'en-US') => {
    if (!value) return '-';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
};
const addDaysToYmd = (ymd: string, offsetDays: number) => {
    const date = new Date(`${ymd}T00:00:00`);
    if (Number.isNaN(date.getTime())) return '';
    date.setDate(date.getDate() + offsetDays);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};
const formatDateOnly = (value: string | null | undefined) => {
    if (!value) return '-';
    const raw = String(value).trim();
    if (!raw) return '-';
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString('en-CA');
    }
    if (raw.includes('T')) return raw.split('T')[0];
    if (raw.includes(' ')) return raw.split(' ')[0];
    return raw;
};
const getLeaveStatusBadgeClass = (status: string) => {
    const normalized = String(status || '').toUpperCase();
    if (normalized === 'APPROVED') return 'bg-green-50 text-green-700';
    if (normalized === 'REJECTED') return 'bg-red-50 text-red-700';
    if (normalized === 'PENDING_HR') return 'bg-blue-50 text-blue-700';
    if (normalized === 'PENDING_MANAGER') return 'bg-amber-50 text-amber-700';
    return 'bg-gray-100 text-gray-700';
};
const getStatusDisplayText = (status: string) => {
    const normalized = String(status || '').trim().toUpperCase();
    if (!normalized) return '-';
    return normalized
        .split('_')
        .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
        .join(' ');
};

const normalizeWorkflowStepState = (value: unknown): 'done' | 'current' | 'upcoming' | 'rejected' => {
    const raw = String(value || '').trim().toLowerCase();
    if (raw === 'done' || raw === 'current' || raw === 'upcoming' || raw === 'rejected') return raw;
    return 'upcoming';
};

const mapApprovalStepsFromPayload = (raw: unknown): LeaveRequestRecord['approvalSteps'] => {
    if (!Array.isArray(raw)) return [];
    const normalized = raw
        .map((step, index) => {
            const row = step as Record<string, unknown>;
            const key = String(row.key || `step-${index + 1}`).trim();
            const label = String(row.label || '').trim();
            if (!label) return null;
            return {
                key,
                label,
                assigneeName:
                    row.assigneeName != null && String(row.assigneeName).trim() !== ''
                        ? String(row.assigneeName).trim()
                        : null,
                state: normalizeWorkflowStepState(row.state)
            };
        })
        .filter(Boolean);
    return normalized as NonNullable<LeaveRequestRecord['approvalSteps']>;
};

const UserProfile: React.FC = () => {
    const { user, login } = useAuth();
    const { showNotification } = useNotification();
    const { t, language } = useLanguage();
    const [searchParams, setSearchParams] = useSearchParams();
    const payrollLocale = language === 'zh' ? 'zh-CN' : 'en-US';

    // Profile State
    const [name, setName] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [signature, setSignature] = useState('');
    const [isUploading, setIsUploading] = useState(false);
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [quickCommandEnabled, setQuickCommandEnabled] = useState(false);
    const [rdTaskListInlineMetaEditEnabled, setRdTaskListInlineMetaEditEnabled] = useState(false);
    const [activeTab, setActiveTab] = useState<ProfileTab>('GENERAL');
    const [payrollKeyword, setPayrollKeyword] = useState('');
    const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
    const [isPayrollLoading, setIsPayrollLoading] = useState(false);
    const [isPayrollMasked, setIsPayrollMasked] = useState(true);
    const [involvedCustomers, setInvolvedCustomers] = useState<Customer[]>([]);
    const [involvedSalesProjects, setInvolvedSalesProjects] = useState<Project[]>([]);
    const [involvedRdProjects, setInvolvedRdProjects] = useState<RDProject[]>([]);
    const [involvedTasks, setInvolvedTasks] = useState<Todo[]>([]);
    const [isInvolvedDataLoading, setIsInvolvedDataLoading] = useState(false);
    const [leaveBalanceKeyword, setLeaveBalanceKeyword] = useState('');
    const [leaveBalanceRecords, setLeaveBalanceRecords] = useState<LeaveBalanceRecord[]>([]);
    /** ACTIVE leave types from API — used for apply-leave dropdown labels and ids */
    const [leaveTypesCatalog, setLeaveTypesCatalog] = useState<
        Array<{ id?: string; name?: string; status?: string }>
    >([]);
    const [isLeaveBalanceLoading, setIsLeaveBalanceLoading] = useState(false);
    const [leaveRequestRecords, setLeaveRequestRecords] = useState<LeaveRequestRecord[]>([]);
    const [isLeaveRequestLoading, setIsLeaveRequestLoading] = useState(false);
    const [selectedLeaveRequest, setSelectedLeaveRequest] = useState<LeaveRequestRecord | null>(null);
    const [isApplyLeaveOpen, setIsApplyLeaveOpen] = useState(false);
    const leaveBalanceFetchInFlightRef = React.useRef(false);
    const [isLeaveApplying, setIsLeaveApplying] = useState(false);
    const [leaveApplyForm, setLeaveApplyForm] = useState({
        leaveType: '',
        appliedDays: '',
        startDate: '',
        endDate: '',
        reason: ''
    });
    const [customerKeyword, setCustomerKeyword] = useState('');
    const [salesProjectKeyword, setSalesProjectKeyword] = useState('');
    const [rdProjectKeyword, setRdProjectKeyword] = useState('');
    const [taskKeyword, setTaskKeyword] = useState('');
    const [tabDataLoaded, setTabDataLoaded] = useState<TabCacheMap>(INITIAL_TAB_CACHE);
    const [profileStorage, setProfileStorage] = useState<ProfileStorageSnapshot | null>(null);
    const [isProfileStorageLoading, setIsProfileStorageLoading] = useState(false);

    // Security State
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSavingPassword, setIsSavingPassword] = useState(false);

    useEffect(() => {
        if (user) {
            setName(user.name);
            setAvatarUrl(user.avatarUrl || '');
            setSignature(user.signature || '');
            const prefs = (user as any).preferences || {};
            setQuickCommandEnabled(!!prefs.quickCommandPaletteEnabled);
            setRdTaskListInlineMetaEditEnabled(prefs.rdTaskListInlineMetaEditEnabled === true);
        }
    }, [
        user?.id,
        (user as any)?.preferences?.quickCommandPaletteEnabled,
        (user as any)?.preferences?.rdTaskListInlineMetaEditEnabled,
    ]);

    useEffect(() => {
        setTabDataLoaded(INITIAL_TAB_CACHE);
        setPayrollRecords([]);
        setLeaveBalanceRecords([]);
        setLeaveTypesCatalog([]);
        setLeaveRequestRecords([]);
        setInvolvedCustomers([]);
        setInvolvedSalesProjects([]);
        setInvolvedRdProjects([]);
        setInvolvedTasks([]);
        setProfileStorage(null);
    }, [user?.id]);

    useEffect(() => {
        if (!user?.tenantId) {
            setProfileStorage(null);
            setIsProfileStorageLoading(false);
            return;
        }
        let cancelled = false;
        setIsProfileStorageLoading(true);
        void api.getSubscription()
            .then((payload: { storage?: ProfileStorageSnapshot | null }) => {
                if (cancelled) return;
                setProfileStorage(payload?.storage ?? null);
            })
            .catch(() => {
                if (!cancelled) setProfileStorage(null);
            })
            .finally(() => {
                if (!cancelled) setIsProfileStorageLoading(false);
            });
        return () => { cancelled = true; };
    }, [user?.tenantId]);

    useEffect(() => {
        const tabParam = String(searchParams.get('tab') || '').trim().toUpperCase();
        const validTabs: ProfileTab[] = ['GENERAL', 'PREFERENCES', 'STORAGE', 'PAYROLL', 'LEAVE_BALANCE', 'CUSTOMER', 'SALES_PROJECT', 'RDPROJECTS', 'TASKS', 'SECURITY'];
        if (validTabs.includes(tabParam as ProfileTab)) {
            setActiveTab(tabParam as ProfileTab);
        }
        const action = String(searchParams.get('action') || '').trim().toLowerCase();
        if (action === 'apply-leave') {
            setActiveTab('LEAVE_BALANCE');
            setIsApplyLeaveOpen(true);
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.delete('action');
                return next;
            }, { replace: true });
        }
    }, [searchParams, setSearchParams]);

    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        try {
            // Upload to 'avatars' folder in OSS
            const uploadResponse = await api.uploadFile(file, 'avatars');
            // Extract just the URL from the response object
            const url = uploadResponse.url || uploadResponse.ossUrl || uploadResponse;
            setAvatarUrl(url);
            showNotification(t('profile.message.avatarUploaded'), 'success');
        } catch (e: any) {
            console.error(e);
            showNotification(e.message || t('profile.message.avatarUploadFailed'), 'error');
        } finally {
            setIsUploading(false);
        }
    };

    const saveProfile = async (overrides?: { quickCommandPaletteEnabled?: boolean; rdTaskListInlineMetaEditEnabled?: boolean }) => {
        if (!user) return;
        setIsSavingProfile(true);
        try {
            const quickEnabled = overrides?.quickCommandPaletteEnabled ?? quickCommandEnabled;
            const inlineListMeta = overrides?.rdTaskListInlineMetaEditEnabled ?? rdTaskListInlineMetaEditEnabled;
            const updatedData: any = {
                id: user.id,
                name,
                avatarUrl,
                signature,
            };
            const nextPreferences = {
                ...(user as any).preferences,
                quickCommandPaletteEnabled: quickEnabled,
                rdTaskListInlineMetaEditEnabled: inlineListMeta,
            };
            updatedData.preferences = nextPreferences;
            const res = await api.updateProfile(updatedData);

            login({ ...user, ...res.user });
            showNotification(t('profile.message.profileUpdated'), 'success');
        } catch (e) {
            console.error(e);
            showNotification(t('profile.message.profileUpdateFailed'), 'error');
        } finally {
            setIsSavingProfile(false);
        }
    };

    const handleSaveProfile = async () => {
        await saveProfile();
    };

    const payrollRows = useMemo(() => {
        const keyword = payrollKeyword.trim().toLowerCase();
        if (!keyword) return payrollRecords;
        return payrollRecords.filter((record) => (
            formatPayrollPeriod(record.effectiveDate, payrollLocale).toLowerCase().includes(keyword)
            || formatPayrollDate(record.effectiveDate, payrollLocale).toLowerCase().includes(keyword)
            || record.status.toLowerCase().includes(keyword)
        ));
    }, [payrollKeyword, payrollRecords, payrollLocale]);

    const customerRows = useMemo(() => {
        const keyword = customerKeyword.trim().toLowerCase();
        if (!keyword) return involvedCustomers;
        return involvedCustomers.filter((customer) => (
            String(customer.companyName || '').toLowerCase().includes(keyword)
            || String(customer.status || '').toLowerCase().includes(keyword)
            || String(customer.followingSalesMember || '').toLowerCase().includes(keyword)
        ));
    }, [customerKeyword, involvedCustomers]);

    const salesProjectRows = useMemo(() => {
        const keyword = salesProjectKeyword.trim().toLowerCase();
        if (!keyword) return involvedSalesProjects;
        return involvedSalesProjects.filter((project) => (
            String(project.name || '').toLowerCase().includes(keyword)
            || String(project.customerName || '').toLowerCase().includes(keyword)
            || String(project.status || '').toLowerCase().includes(keyword)
        ));
    }, [salesProjectKeyword, involvedSalesProjects]);

    const rdProjectRows = useMemo(() => {
        const keyword = rdProjectKeyword.trim().toLowerCase();
        if (!keyword) return involvedRdProjects;
        return involvedRdProjects.filter((project) => (
            String(project.name || '').toLowerCase().includes(keyword)
            || String(project.priority || '').toLowerCase().includes(keyword)
            || String(project.status || '').toLowerCase().includes(keyword)
        ));
    }, [rdProjectKeyword, involvedRdProjects]);

    const taskRows = useMemo(() => {
        const keyword = taskKeyword.trim().toLowerCase();
        if (!keyword) return involvedTasks;
        return involvedTasks.filter((task) => (
            String(task.title || '').toLowerCase().includes(keyword)
            || String(task.status || '').toLowerCase().includes(keyword)
            || String(task.dueDate || '').toLowerCase().includes(keyword)
        ));
    }, [taskKeyword, involvedTasks]);

    const leaveBalanceRows = useMemo(() => {
        const keyword = leaveBalanceKeyword.trim().toLowerCase();
        if (!keyword) return leaveBalanceRecords;
        return leaveBalanceRecords.filter((record) => (
            String(record.leaveType || '').toLowerCase().includes(keyword)
            || String(record.year || '').toLowerCase().includes(keyword)
        ));
    }, [leaveBalanceKeyword, leaveBalanceRecords]);

    const leaveTypeOptions = useMemo(() => {
        const map = new Map<string, { id: string; label: string }>();
        leaveTypesCatalog.forEach((row) => {
            const anyRow = row as any;
            const id = String(
                anyRow?.id
                ?? anyRow?.typeId
                ?? anyRow?.type_id
                ?? anyRow?.leave_type_id
                ?? ''
            ).trim();
            if (!id) return;
            const status = String(anyRow?.status || '').trim().toUpperCase();
            if (status && status !== 'ACTIVE') return;
            const label = String(anyRow?.name || anyRow?.typeName || anyRow?.type_name || id);
            if (!map.has(id)) {
                map.set(id, { id, label });
            }
        });
        // Keep backward compatibility: if balance rows contain a type absent from catalog payload,
        // still expose it in the picker so existing users can submit leave.
        leaveBalanceRecords.forEach((record) => {
            const id = String(record.leaveTypeId || '').trim();
            if (!id || map.has(id)) return;
            map.set(id, { id, label: record.leaveType || id });
        });
        return Array.from(map.values());
    }, [leaveBalanceRecords, leaveTypesCatalog]);
    const leaveTypeComboxOptions = useMemo(
        () => leaveTypeOptions.map((option) => ({ value: option.id, label: resolveLeaveTypeLabel(option.label, t) })),
        [leaveTypeOptions, t]
    );

    const selectedLeaveBalance = useMemo(() => {
        const selectedType = String(leaveApplyForm.leaveType || '').trim();
        if (!selectedType) return null;
        const matched = leaveBalanceRecords.filter((record) => String(record.leaveTypeId || '').trim() === selectedType);
        if (matched.length === 0) return null;
        return [...matched].sort((a, b) => Number(b.year || 0) - Number(a.year || 0))[0];
    }, [leaveApplyForm.leaveType, leaveBalanceRecords]);

    const remainedDaysInDrawer = selectedLeaveBalance ? Number(selectedLeaveBalance.availableDays || 0) : null;

    useEffect(() => {
        const startDate = String(leaveApplyForm.startDate || '').trim();
        const rawAppliedDays = Number(leaveApplyForm.appliedDays);
        if (!startDate || !Number.isFinite(rawAppliedDays) || rawAppliedDays <= 0) {
            if (leaveApplyForm.endDate) {
                setLeaveApplyForm((prev) => ({ ...prev, endDate: '' }));
            }
            return;
        }

        const effectiveAppliedDays = remainedDaysInDrawer !== null
            ? Math.min(rawAppliedDays, remainedDaysInDrawer)
            : rawAppliedDays;
        const calendarDays = Math.max(1, Math.ceil(effectiveAppliedDays));
        const nextEndDate = addDaysToYmd(startDate, calendarDays - 1);
        if (nextEndDate && nextEndDate !== leaveApplyForm.endDate) {
            setLeaveApplyForm((prev) => ({ ...prev, endDate: nextEndDate }));
        }
    }, [leaveApplyForm.startDate, leaveApplyForm.appliedDays, remainedDaysInDrawer]);

    const loadPayrollTabData = useCallback(async (force = false) => {
        if (!user?.id) return;
        if (!force && (tabDataLoaded.PAYROLL || isPayrollLoading)) return;
        setIsPayrollLoading(true);
        try {
            const response = await api.getHRMySalaryHistory({ page: 1, limit: 120 });
            const rawRows = Array.isArray(response?.data) ? response.data : [];
            const mappedRows: PayrollRecord[] = rawRows.map((row: any) => {
                const grossSalary = Number(row.totalComp || 0);
                const netSalary = Number(row.actualSalary || 0);
                const deductions = Math.max(
                    Number(row.otherDeduction || 0)
                    + Number(row.pension || 0)
                    + Number(row.medical || 0)
                    + Number(row.unemployment || 0)
                    + Number(row.housingFund || 0)
                    + Number(row.personalTax || 0),
                    0
                );
                return {
                    id: String(row.id || `${row.employeeId || user.id}-${row.effectiveDate || Math.random()}`),
                    effectiveDate: String(row.effectiveDate || ''),
                    periodLabel: formatPayrollPeriod(row.effectiveDate),
                    grossSalary,
                    deductions,
                    netSalary,
                    paymentDate: formatPayrollDate(row.effectiveDate),
                    status: 'Paid'
                };
            });
            setPayrollRecords(mappedRows);
            setTabDataLoaded((prev) => ({ ...prev, PAYROLL: true }));
        } catch (error: any) {
            setPayrollRecords([]);
            setTabDataLoaded((prev) => ({ ...prev, PAYROLL: true })); // Mark attempted so we don't retry on 403/no-permission
            showNotification(error?.message || t('profile.message.loadPayrollFailed') || 'Failed to load payroll records', 'error');
        } finally {
            setIsPayrollLoading(false);
        }
    }, [user?.id, tabDataLoaded.PAYROLL, isPayrollLoading, showNotification, t]);

    const loadLeaveBalanceTabData = useCallback(async (force = false) => {
        if (!user?.id) return;
        if (leaveBalanceFetchInFlightRef.current) return;
        if (!force && tabDataLoaded.LEAVE_BALANCE) return;
        leaveBalanceFetchInFlightRef.current = true;
        setIsLeaveBalanceLoading(true);
        setIsLeaveRequestLoading(true);
        try {
            const [typesResult, leaveBalancesResponse, leaveRequestsResponse] = await Promise.all([
                api.leave.getMyLeaveTypes().catch(() => ({ data: [] as unknown[] })),
                api.leave.getMyLeaveBalances(),
                api.leave.getMyLeaveRequests({ limit: 200 })
            ]);
            const catalog = normalizeLeaveTypesResponse(typesResult);
            setLeaveTypesCatalog(catalog as Array<{ id?: string; name?: string; status?: string }>);
            const balanceRowsRaw = Array.isArray(leaveBalancesResponse?.data) ? leaveBalancesResponse.data : [];
            const balanceRows = balanceRowsRaw.map((row: Record<string, unknown>) =>
                normalizeMyLeaveBalanceRow(row)
            );
            const requestRows = Array.isArray(leaveRequestsResponse?.data) ? leaveRequestsResponse.data : [];
            setLeaveBalanceRecords(
                balanceRows.map((row) => ({
                    id: String(row.typeId || `${user.id}-${row.typeName || 'LEAVE'}`),
                    leaveTypeId: String(row.typeId || ''),
                    leaveType: String(row.typeName || '-'),
                    usedDays: row.used,
                    pendingDays: row.frozen,
                    availableDays: row.available,
                    year: row.willExpireOn ? String(row.willExpireOn).slice(0, 4) : '-'
                }))
            );
            setLeaveRequestRecords(requestRows.map((row: any) => ({
                id: String(row.id || ''),
                leaveType: String(row.leave_type?.name || row.leave_type_id || '-'),
                startDate: String(row.start_time || ''),
                endDate: String(row.end_time || ''),
                days: Math.max(0, Number(row.duration_hours || 0) / 8),
                reason: String(row.reason || ''),
                status: String(row.status || ''),
                reviewComment: row.reviewComment || '',
                reviewedByName: row.reviewedByName || '',
                reviewedAt: row.reviewedAt || '',
                createdAt: row.created_at || ''
            })));
            setTabDataLoaded((prev) => ({ ...prev, LEAVE_BALANCE: true }));
        } catch {
            setLeaveBalanceRecords([]);
            setLeaveTypesCatalog([]);
            setLeaveRequestRecords([]);
            setTabDataLoaded((prev) => ({ ...prev, LEAVE_BALANCE: true })); // Mark attempted so we don't retry on 403/no-permission
        } finally {
            setIsLeaveBalanceLoading(false);
            setIsLeaveRequestLoading(false);
            leaveBalanceFetchInFlightRef.current = false;
        }
    }, [user?.id, tabDataLoaded.LEAVE_BALANCE]);

    const openLeaveRequestWorkflow = useCallback(async (record: LeaveRequestRecord) => {
        setSelectedLeaveRequest(record);
        try {
            const detailResp = await api.common.getApprovalCenterRecordDetail('leave', String(record.id));
            const detail = (detailResp as { data?: Record<string, unknown> })?.data ?? (detailResp as Record<string, unknown>);
            const approvalSteps = mapApprovalStepsFromPayload(detail?.approvalSteps);
            setSelectedLeaveRequest((prev) => {
                if (!prev || prev.id !== record.id) return prev;
                return {
                    ...prev,
                    status: String(detail?.status || prev.status || ''),
                    reviewComment: String(detail?.reviewComment || prev.reviewComment || ''),
                    reviewedByName: String(detail?.reviewedByName || prev.reviewedByName || ''),
                    reviewedAt: String(detail?.reviewedAt || prev.reviewedAt || ''),
                    approvalSteps: approvalSteps && approvalSteps.length > 0 ? approvalSteps : prev.approvalSteps
                };
            });
        } catch {
            // Keep basic leave-request payload if detail API is unavailable.
        }
    }, []);

    useEffect(() => {
        if (!user?.id || !isApplyLeaveOpen) return;
        void loadLeaveBalanceTabData();
    }, [isApplyLeaveOpen, user?.id, loadLeaveBalanceTabData]);

    const loadProfileScopeTabData = useCallback(async (force = false) => {
        if (!user?.id) return;
        const alreadyLoaded = tabDataLoaded.CUSTOMER && tabDataLoaded.SALES_PROJECT && tabDataLoaded.RDPROJECTS && tabDataLoaded.TASKS;
        if (!force && (alreadyLoaded || isInvolvedDataLoading)) return;
        setIsInvolvedDataLoading(true);
        try {
            const scopedResp = await api.getMyProfileScope();
            setInvolvedCustomers(Array.isArray(scopedResp?.customers) ? scopedResp.customers : []);
            setInvolvedSalesProjects(Array.isArray(scopedResp?.salesProjects) ? scopedResp.salesProjects : []);
            setInvolvedRdProjects(Array.isArray(scopedResp?.rdProjects) ? scopedResp.rdProjects : []);
            setInvolvedTasks(Array.isArray(scopedResp?.tasks) ? scopedResp.tasks : []);
            setTabDataLoaded((prev) => ({
                ...prev,
                CUSTOMER: true,
                SALES_PROJECT: true,
                RDPROJECTS: true,
                TASKS: true
            }));
        } catch {
            setInvolvedCustomers([]);
            setInvolvedSalesProjects([]);
            setInvolvedRdProjects([]);
            setInvolvedTasks([]);
            setTabDataLoaded((prev) => ({ ...prev, CUSTOMER: true, SALES_PROJECT: true, RDPROJECTS: true, TASKS: true })); // Mark attempted so we don't retry on 403
            showNotification(t('profile.message.loadScopedRecordsFailed') || 'Failed to load involved records', 'error');
        } finally {
            setIsInvolvedDataLoading(false);
        }
    }, [
        user?.id,
        tabDataLoaded.CUSTOMER,
        tabDataLoaded.SALES_PROJECT,
        tabDataLoaded.RDPROJECTS,
        tabDataLoaded.TASKS,
        isInvolvedDataLoading,
        showNotification
    ]);

    useEffect(() => {
        if (!user?.id) return;
        if (activeTab === 'PAYROLL') {
            void loadPayrollTabData();
            return;
        }
        if (activeTab === 'LEAVE_BALANCE') {
            void loadLeaveBalanceTabData();
            return;
        }
        if (activeTab === 'CUSTOMER' || activeTab === 'SALES_PROJECT' || activeTab === 'RDPROJECTS' || activeTab === 'TASKS') {
            void loadProfileScopeTabData();
        }
    }, [activeTab, user?.id, loadPayrollTabData, loadLeaveBalanceTabData, loadProfileScopeTabData]);

    const handleApplyLeave = async () => {
        if (!leaveApplyForm.leaveType.trim()) {
            showNotification(t('profile.leave.validation.leaveTypeRequired') || 'Leave type is required', 'warning');
            return;
        }
        if (!leaveApplyForm.startDate) {
            showNotification(t('profile.leave.validation.startDateRequired') || 'Start date is required', 'warning');
            return;
        }
        const appliedDays = Number(leaveApplyForm.appliedDays);
        if (!Number.isFinite(appliedDays) || appliedDays <= 0) {
            showNotification(t('profile.leave.validation.appliedDaysRequired') || 'Applied days must be greater than 0', 'warning');
            return;
        }
        if (remainedDaysInDrawer !== null && appliedDays > remainedDaysInDrawer) {
            showNotification(t('profile.leave.validation.appliedDaysExceedRemaining') || 'Applied days cannot exceed remaining days', 'warning');
            return;
        }
        if (!leaveApplyForm.reason.trim()) {
            showNotification(t('profile.leave.validation.reasonRequired') || 'Reason is required', 'warning');
            return;
        }
        setIsLeaveApplying(true);
        try {
            const startTime = `${leaveApplyForm.startDate}T00:00:00`;
            const endTime = `${leaveApplyForm.endDate}T23:59:59`;
            const durationRes = await api.leave.calculateLeaveDuration({
                leaveTypeId: leaveApplyForm.leaveType.trim(),
                startTime,
                endTime
            });
            const durationHours = Number(durationRes?.data?.durationHours || 0);
            if (durationHours <= 0) {
                showNotification(
                    t('profile.leave.validation.selectedRangeNoBillableDays')
                    || 'Selected date range has 0 applicable leave days for this leave type. Please choose valid workdays or adjust leave type rules.',
                    'warning'
                );
                return;
            }
            if (remainedDaysInDrawer !== null && durationHours / 8 > remainedDaysInDrawer) {
                showNotification(t('profile.leave.validation.appliedDaysExceedRemaining') || 'Applied days cannot exceed remaining days', 'warning');
                return;
            }
            await api.leave.createLeaveRequest({
                leaveTypeId: leaveApplyForm.leaveType.trim(),
                startTime,
                endTime,
                reason: leaveApplyForm.reason.trim()
            });
            showNotification(t('profile.message.leaveSubmitted') || 'Leave request submitted for Manager -> HR approval', 'success');
            setIsApplyLeaveOpen(false);
            setLeaveApplyForm({ leaveType: '', appliedDays: '', startDate: '', endDate: '', reason: '' });
            await loadLeaveBalanceTabData(true);
        } catch (error: any) {
            showNotification(error?.message || t('profile.message.leaveSubmitFailed') || 'Failed to submit leave request', 'error');
        } finally {
            setIsLeaveApplying(false);
        }
    };

    useEffect(() => {
        if (activeTab !== 'PAYROLL' || isPayrollMasked) return;
        const timer = window.setTimeout(() => {
            setIsPayrollMasked(true);
            showNotification(t('profile.message.payrollAutoMasked') || 'Payroll data has been automatically masked after 1 minute.', 'warning');
        }, 60 * 1000);
        return () => window.clearTimeout(timer);
    }, [activeTab, isPayrollMasked, showNotification]);

    const handleSavePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        if (newPassword.length < 6) {
            showNotification(t('profile.message.passwordTooShort'), 'error');
            return;
        }

        if (newPassword !== confirmPassword) {
            showNotification(t('profile.message.passwordMismatch'), 'error');
            return;
        }

        setIsSavingPassword(true);
        try {
            await api.updatePassword(user.id, newPassword);
            showNotification(t('profile.message.passwordUpdated'), 'success');
            setNewPassword('');
            setConfirmPassword('');
        } catch (e) {
            console.error(e);
            showNotification(t('profile.message.passwordUpdateFailed'), 'error');
        } finally {
            setIsSavingPassword(false);
        }
    };

    if (!user) return null;

    const managerDisplay = String(
        (user as any)?.managerName
        || (user as any)?.manager?.name
        || (user as any)?.manager_name
        || (user as any)?.supervisorName
        || '-'
    );
    const teamDisplay = String(
        (user as any)?.teamName
        || (user as any)?.team?.name
        || (user as any)?.team_name
        || '-'
    );
    const getLeaveTypeDisplay = (value: string) => resolveLeaveTypeLabel(value, t);
    const getSalesProjectStatusDisplay = (value: string) => t(`profile.salesProject.status.${normalizeValueKey(value)}`) || getStatusDisplayText(value);
    const getRdPriorityDisplay = (value: string) => t(`profile.rdProject.priority.${normalizeValueKey(value)}`) || getStatusDisplayText(value);
    const getRdStatusDisplay = (value: string) => t(`profile.rdProject.status.${normalizeValueKey(value)}`) || getStatusDisplayText(value);
    const getTaskStatusDisplay = (value: string) => t(`profile.task.status.${normalizeValueKey(value)}`) || getStatusDisplayText(value);

    return (
        <div className="mx-auto max-w-7xl space-y-5 pb-10 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-semibold text-gray-800">{t('profile.title') || 'My Profile'}</h1>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-[260px] items-center gap-4">
                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-gray-100">
                            {(() => {
                                const displayAvatarUrl = getPrivateAvatarProxyUrl(avatarUrl);
                                const displayName = name || user.name || '?';
                                const initial = displayName.slice(0, 1).toUpperCase();
                                return displayAvatarUrl && displayAvatarUrl.length > 10 ? (
                                    <img
                                        src={displayAvatarUrl}
                                        alt={t('profile.aria.avatar') || 'Avatar'}
                                        className="h-full w-full rounded-xl object-cover"
                                    />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center rounded-xl bg-blue-100 text-xl font-semibold text-blue-700">
                                        {initial}
                                    </div>
                                );
                            })()}
                            <label className={`absolute -bottom-1 -right-1 rounded-full border border-gray-200 bg-white p-1.5 shadow-sm transition-colors hover:bg-gray-50 ${isUploading ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                                <Upload size={12} className="text-gray-600" />
                                <input type="file" className="hidden" accept="image/*" onChange={handleAvatarUpload} disabled={isUploading} />
                            </label>
                        </div>
                        <div>
                            <div className="text-xl font-semibold text-gray-900">{name || user.name}</div>
                            <div className="text-sm text-gray-500">{user.email}</div>
                        </div>
                    </div>
                    <span className="inline-flex items-center rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                        {t('profile.status.active') || 'Active'}
                    </span>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-7">
                    <div className="border-l border-gray-200 pl-4 first:border-l-0 first:pl-0">
                        <div className="text-xs text-gray-500">{t('profile.card.organizationName') || 'Organization Name'}</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">{user.tenantName?.trim() || '-'}</div>
                    </div>
                    <div className="border-l border-gray-200 pl-4">
                        <div className="text-xs text-gray-500">{t('profile.card.role') || 'Role'}</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">
                            {formatUserFacingRolesSummary(user.role, user.roles) || '-'}
                        </div>
                    </div>
                    <div className="border-l border-gray-200 pl-4">
                        <div className="text-xs text-gray-500">{t('profile.card.status') || 'Status'}</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">{t('profile.status.active') || 'Active'}</div>
                    </div>
                    <div className="border-l border-gray-200 pl-4">
                        <div className="text-xs text-gray-500">{t('profile.card.manager') || 'Manager'}</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">{managerDisplay}</div>
                    </div>
                    <div className="border-l border-gray-200 pl-4">
                        <div className="text-xs text-gray-500">{t('profile.card.team') || 'Team'}</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">{teamDisplay}</div>
                    </div>
                    <div className="border-l border-gray-200 pl-4">
                        <div className="text-xs text-gray-500">{t('profile.card.workMode') || 'Work Mode'}</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">{t('profile.card.workModeHybrid') || 'Hybrid'}</div>
                    </div>
                    <div className="border-l border-gray-200 pl-4">
                        <div className="text-xs text-gray-500">{t('profile.card.storage') || 'Storage'}</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">
                            {!user.tenantId
                                ? '—'
                                : isProfileStorageLoading
                                    ? (t('profile.storage.loading') || '…')
                                    : formatBytes(profileStorage?.totalBytes ?? '0')}
                        </div>
                    </div>
                </div>
            </div>

            <div className="border-b border-gray-200">
                <div className="flex items-center gap-5 overflow-x-auto">
                    {[
                        { id: 'GENERAL' as ProfileTab, label: t('profile.tab.general') || 'General' },
                        { id: 'PREFERENCES' as ProfileTab, label: t('profile.tab.preferences') || 'Preferences' },
                        { id: 'STORAGE' as ProfileTab, label: t('profile.tab.storage') || 'Storage' },
                        { id: 'PAYROLL' as ProfileTab, label: t('profile.tab.payroll') || 'Payroll' },
                        { id: 'LEAVE_BALANCE' as ProfileTab, label: t('profile.tab.leaveBalance') || 'Leave Balance' },
                        { id: 'CUSTOMER' as ProfileTab, label: t('profile.tab.customer') || 'Customer' },
                        { id: 'SALES_PROJECT' as ProfileTab, label: t('profile.tab.salesProject') || 'Sales Project' },
                        { id: 'RDPROJECTS' as ProfileTab, label: t('profile.tab.rdprojects') || 'RDProjects' },
                        { id: 'TASKS' as ProfileTab, label: t('profile.tab.tasks') || 'Tasks' },
                        { id: 'SECURITY' as ProfileTab, label: t('profile.tab.security') || 'Security' }
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`border-b-2 pb-3 text-sm transition-colors ${
                                activeTab === tab.id
                                    ? 'border-blue-600 font-semibold text-blue-600'
                                    : 'border-transparent text-gray-500 hover:text-gray-700'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {activeTab === 'GENERAL' && (
                <div className="grid grid-cols-1 gap-5">
                    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                        <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-800">
                            <UserIcon size={18} className="text-blue-600" />
                            {t('profile.section.details') || 'Profile Details'}
                        </h3>
                        <div className="space-y-4">
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">{t('profile.field.fullName') || 'Full Name'}</label>
                                <input
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                />
                            </div>
                            <div>
                                <label className="mb-1 flex items-center gap-2 text-sm font-medium text-gray-700">
                                    <FileSignature size={15} />
                                    {t('profile.field.signature') || 'Signature'}
                                </label>
                                <div className="overflow-hidden rounded-xl border border-gray-300 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
                                    <RichTextEditor
                                        value={signature}
                                        onChange={setSignature}
                                        placeholder={t('profile.field.signaturePlaceholder') || 'Write your signature...'}
                                        className="rounded-none border-0 shadow-none"
                                    />
                                </div>
                                <p className="mt-1 text-xs text-gray-500">{t('profile.field.signatureHint') || 'Signature is used in documents and approvals.'}</p>
                            </div>
                        </div>
                        <div className="mt-4 flex justify-end">
                            <button
                                onClick={handleSaveProfile}
                                disabled={isSavingProfile}
                                className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-70 shadow-sm"
                            >
                                <Save size={16} />
                                {isSavingProfile ? (t('common.saving') || 'Saving...') : (t('profile.button.saveChanges') || 'Save')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'PREFERENCES' && (
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-800">
                        <Shield size={18} className="text-indigo-600" />
                        {t('profile.section.preferences') || 'Preferences'}
                    </h3>
                    <div className="space-y-3">
                        <label className="flex items-center justify-between gap-4 rounded-xl border border-gray-100 bg-gray-50 p-4">
                            <div>
                                <div className="text-sm font-medium text-gray-900">
                                    {t('profile.quickCommand.label') || 'Enable global quick command palette'}
                                </div>
                                <div className="mt-0.5 text-xs text-gray-500">
                                    {t('profile.quickCommand.description') || 'Use Command + P / Win + P to quickly navigate modules.'}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={async () => {
                                    const next = !quickCommandEnabled;
                                    setQuickCommandEnabled(next);
                                    await saveProfile({ quickCommandPaletteEnabled: next });
                                }}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                    quickCommandEnabled ? 'bg-blue-600' : 'bg-gray-300'
                                }`}
                            >
                                <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                                        quickCommandEnabled ? 'translate-x-5' : 'translate-x-1'
                                    }`}
                                />
                            </button>
                        </label>
                        <label className="flex items-center justify-between gap-4 rounded-xl border border-gray-100 bg-gray-50 p-4">
                            <div>
                                <div className="text-sm font-medium text-gray-900">
                                    {t('profile.rdTaskListInlineMetaEdit.label') || 'RD Task List Inline Editing'}
                                </div>
                                <div className="mt-0.5 text-xs text-gray-500">
                                    {t('profile.rdTaskListInlineMetaEdit.description') || 'Edit fields directly in the task list table.'}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={async () => {
                                    const next = !rdTaskListInlineMetaEditEnabled;
                                    setRdTaskListInlineMetaEditEnabled(next);
                                    await saveProfile({ rdTaskListInlineMetaEditEnabled: next });
                                }}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                    rdTaskListInlineMetaEditEnabled ? 'bg-blue-600' : 'bg-gray-300'
                                }`}
                            >
                                <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                                        rdTaskListInlineMetaEditEnabled ? 'translate-x-5' : 'translate-x-1'
                                    }`}
                                />
                            </button>
                        </label>
                    </div>
                </div>
            )}

            {activeTab === 'STORAGE' && (
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-800">
                        <HardDrive size={18} className="text-blue-600" />
                        {t('profile.storage.sectionTitle') || 'Billable Storage'}
                    </h3>
                    {!user.tenantId ? (
                        <p className="text-sm text-gray-600">{t('profile.storage.unavailable') || 'Storage usage is available for organization accounts.'}</p>
                    ) : isProfileStorageLoading ? (
                        <p className="text-sm text-gray-500">{t('profile.storage.loading') || 'Loading storage usage...'}</p>
                    ) : (
                        <div className="space-y-4">
                            <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                                <div className="text-xs text-gray-500">{t('profile.storage.total') || 'Total'}</div>
                                <div className="mt-1 text-lg font-semibold text-gray-900">
                                    {formatBytes(profileStorage?.totalBytes ?? '0')}
                                </div>
                                <p className="mt-2 text-xs text-gray-500">{t('profile.storage.hint') || ''}</p>
                            </div>
                            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                                {(profileStorage?.categories ?? []).map((cat) => {
                                    const i18nKey = `profile.storage.category.${cat.key}`;
                                    const translated = t(i18nKey);
                                    const label = translated && translated !== i18nKey ? translated : cat.label;
                                    return (
                                        <li key={cat.key} className="flex items-center justify-between gap-3 px-4 py-3">
                                            <span className="text-sm font-medium text-gray-800">{label}</span>
                                            <span className="text-sm text-gray-600">{formatBytes(cat.bytes)}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'PAYROLL' && (
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <span className="font-semibold">{t('profile.payroll.warningTitle') || 'Credential Warning:'}</span>{' '}
                        {t('profile.payroll.warningBody') || 'Payroll data is confidential. Do not share screenshots, exports, or salary details with unauthorized users.'}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="relative w-full max-w-md">
                            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={payrollKeyword}
                                onChange={(e) => setPayrollKeyword(e.target.value)}
                                placeholder={t('profile.payroll.searchPlaceholder') || 'Search payroll information'}
                                className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsPayrollMasked((prev) => !prev)}
                            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
                        >
                            {isPayrollMasked ? <Eye size={15} /> : <EyeOff size={15} />}
                            {isPayrollMasked
                                ? (t('profile.payroll.button.unmask') || 'Unmask Payroll Data')
                                : (t('profile.payroll.button.mask') || 'Mask Payroll Data')}
                        </button>
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    <tr>
                                        <th className="px-5 py-3">{t('profile.payroll.table.period') || 'Payroll Period'}</th>
                                        <th className="px-5 py-3">{t('profile.payroll.table.grossSalary') || 'Gross Salary'}</th>
                                        <th className="px-5 py-3">{t('profile.payroll.table.deductions') || 'Deductions'}</th>
                                        <th className="px-5 py-3">{t('profile.payroll.table.netSalary') || 'Net Salary'}</th>
                                        <th className="px-5 py-3">{t('profile.payroll.table.paymentDate') || 'Payment Date'}</th>
                                        <th className="px-5 py-3">{t('profile.payroll.table.status') || 'Status'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isPayrollLoading ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={6}>
                                                {t('profile.payroll.loading') || 'Loading payroll records...'}
                                            </td>
                                        </tr>
                                    ) : payrollRows.length === 0 ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={6}>
                                                {t('profile.payroll.empty') || 'No payroll records match your search.'}
                                            </td>
                                        </tr>
                                    ) : payrollRows.map((row) => (
                                        <tr key={row.id} className="border-t border-gray-100">
                                            <td className="px-5 py-4 text-gray-800">{formatPayrollPeriod(row.effectiveDate, payrollLocale)}</td>
                                            <td className="px-5 py-4 text-gray-700">{isPayrollMasked ? PAYROLL_MASK_TEXT : formatCurrency(row.grossSalary)}</td>
                                            <td className="px-5 py-4 text-gray-700">{isPayrollMasked ? PAYROLL_MASK_TEXT : formatCurrency(row.deductions)}</td>
                                            <td className="px-5 py-4 font-medium text-gray-900">{isPayrollMasked ? PAYROLL_MASK_TEXT : formatCurrency(row.netSalary)}</td>
                                            <td className="px-5 py-4 text-gray-700">{formatPayrollDate(row.effectiveDate, payrollLocale)}</td>
                                            <td className="px-5 py-4">
                                                <span className="inline-flex rounded-lg bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700">
                                                    {t(`profile.payroll.status.${String(row.status || '').toLowerCase()}`) || row.status}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'SECURITY' && (
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-800">
                        <Shield className="text-green-600" size={18} />
                        {t('profile.section.security') || 'Security'}
                    </h3>
                    <form onSubmit={handleSavePassword} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">{t('profile.field.newPassword') || 'New Password'}</label>
                                <div className="relative">
                                    <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        type="password"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                        placeholder="••••••••"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">{t('profile.field.confirmPassword') || 'Confirm Password'}</label>
                                <div className="relative">
                                    <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        type="password"
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                        placeholder="••••••••"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={isSavingPassword || !newPassword}
                                className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
                            >
                                <Lock size={16} />
                                {isSavingPassword ? (t('common.saving') || 'Saving...') : (t('profile.button.updatePassword') || 'Update Password')}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {activeTab === 'CUSTOMER' && (
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <span className="font-semibold">{t('profile.scopedView.title') || 'Scoped View:'}</span>{' '}
                        {t('profile.customer.scopedHint') || 'Showing only customer records where you are involved.'}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="relative w-full max-w-md">
                            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={customerKeyword}
                                onChange={(e) => setCustomerKeyword(e.target.value)}
                                placeholder={t('profile.customer.searchPlaceholder') || 'Search customer information'}
                                className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            />
                        </div>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    <tr>
                                        <th className="px-5 py-3">{t('profile.customer.table.company') || 'Company'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isInvolvedDataLoading ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={1}>
                                                {t('profile.customer.loading') || 'Loading customers...'}
                                            </td>
                                        </tr>
                                    ) : customerRows.length === 0 ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={1}>
                                                {t('profile.customer.empty') || 'No involved customers found.'}
                                            </td>
                                        </tr>
                                    ) : customerRows.map((customer) => (
                                        <tr key={customer.id} className="border-t border-gray-100">
                                            <td className="px-5 py-4 text-gray-800">{customer.companyName}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'LEAVE_BALANCE' && (
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <span className="font-semibold">{t('profile.leave.approvalFlow.title') || 'Approval Flow:'}</span>{' '}
                        {t('profile.leave.approvalFlow.body') || 'Leave requests are reviewed by your manager first, then HR for final approval.'}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="relative w-full max-w-md">
                            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={leaveBalanceKeyword}
                                onChange={(e) => setLeaveBalanceKeyword(e.target.value)}
                                placeholder={t('profile.leave.searchPlaceholder') || 'Search leave balance information'}
                                className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsApplyLeaveOpen(true)}
                            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
                        >
                            {t('profile.leave.button.applyLeave') || 'Apply Leave'}
                        </button>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    <tr>
                                        <th className="px-5 py-3">{t('profile.leave.table.leaveType') || 'Leave Type'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.table.usedDays') || 'Used Days'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.table.pendingDays') || 'Pending Days'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.table.availableDays') || 'Available Days'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.table.year') || 'Year'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isLeaveBalanceLoading ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={5}>
                                                {t('profile.leave.balanceLoading') || 'Loading leave balances...'}
                                            </td>
                                        </tr>
                                    ) : leaveBalanceRows.length === 0 ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={5}>
                                                {t('profile.leave.balanceEmpty') || 'No leave balance records found.'}
                                            </td>
                                        </tr>
                                    ) : leaveBalanceRows.map((record) => (
                                        <tr key={record.id} className="border-t border-gray-100">
                                            <td className="px-5 py-4 text-gray-800">{getLeaveTypeDisplay(record.leaveType)}</td>
                                            <td className="px-5 py-4 text-gray-700">{record.usedDays}</td>
                                            <td className="px-5 py-4 text-gray-700">{record.pendingDays}</td>
                                            <td className="px-5 py-4 text-gray-700">{record.availableDays}</td>
                                            <td className="px-5 py-4 text-gray-700">{record.year}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    <tr>
                                        <th className="px-5 py-3">{t('profile.leave.requestTable.leaveType') || 'Leave Type'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.requestTable.period') || 'Period'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.requestTable.days') || 'Days'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.requestTable.reason') || 'Reason'}</th>
                                        <th className="px-5 py-3">{t('profile.leave.requestTable.status') || 'Status'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isLeaveRequestLoading ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={5}>
                                                {t('profile.leave.requestLoading') || 'Loading leave requests...'}
                                            </td>
                                        </tr>
                                    ) : leaveRequestRecords.length === 0 ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={5}>
                                                {t('profile.leave.requestEmpty') || 'No leave requests found.'}
                                            </td>
                                        </tr>
                                    ) : leaveRequestRecords.map((record) => (
                                        <tr
                                            key={record.id}
                                            className="cursor-pointer border-t border-gray-100 hover:bg-blue-50/40"
                                            onClick={() => void openLeaveRequestWorkflow(record)}
                                        >
                                            <td className="px-5 py-4 text-gray-800">{getLeaveTypeDisplay(record.leaveType)}</td>
                                            <td className="px-5 py-4 text-gray-700">{formatDateOnly(record.startDate)} - {formatDateOnly(record.endDate)}</td>
                                            <td className="px-5 py-4 text-gray-700">{record.days}</td>
                                            <td className="px-5 py-4 text-gray-700">{record.reason || '-'}</td>
                                            <td className="px-5 py-4 text-gray-700">
                                                <span className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-medium ${getLeaveStatusBadgeClass(record.status)}`}>
                                                    {t(`profile.leave.status.${String(record.status || '').toLowerCase()}`) || getStatusDisplayText(record.status)}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'SALES_PROJECT' && (
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <span className="font-semibold">{t('profile.scopedView.title') || 'Scoped View:'}</span>{' '}
                        {t('profile.salesProject.scopedHint') || 'Showing only sales projects where you are involved.'}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="relative w-full max-w-md">
                            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={salesProjectKeyword}
                                onChange={(e) => setSalesProjectKeyword(e.target.value)}
                                placeholder={t('profile.salesProject.searchPlaceholder') || 'Search sales project information'}
                                className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            />
                        </div>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    <tr>
                                        <th className="px-5 py-3">{t('profile.salesProject.table.project') || 'Project'}</th>
                                        <th className="px-5 py-3">{t('profile.salesProject.table.customer') || 'Customer'}</th>
                                        <th className="px-5 py-3">{t('profile.salesProject.table.status') || 'Status'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isInvolvedDataLoading ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={3}>
                                                {t('profile.salesProject.loading') || 'Loading sales projects...'}
                                            </td>
                                        </tr>
                                    ) : salesProjectRows.length === 0 ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={3}>
                                                {t('profile.salesProject.empty') || 'No involved sales projects found.'}
                                            </td>
                                        </tr>
                                    ) : salesProjectRows.map((project) => (
                                        <tr key={project.id} className="border-t border-gray-100">
                                            <td className="px-5 py-4 text-gray-800">{project.name}</td>
                                            <td className="px-5 py-4 text-gray-700">{project.customerName || '-'}</td>
                                            <td className="px-5 py-4 text-gray-700">{getSalesProjectStatusDisplay(String(project.status || ''))}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'RDPROJECTS' && (
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <span className="font-semibold">{t('profile.scopedView.title') || 'Scoped View:'}</span>{' '}
                        {t('profile.rdProject.scopedHint') || 'Showing only R&D projects where you are involved.'}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="relative w-full max-w-md">
                            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={rdProjectKeyword}
                                onChange={(e) => setRdProjectKeyword(e.target.value)}
                                placeholder={t('profile.rdProject.searchPlaceholder') || 'Search RD project information'}
                                className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            />
                        </div>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    <tr>
                                        <th className="px-5 py-3">{t('profile.rdProject.table.project') || 'Project'}</th>
                                        <th className="px-5 py-3">{t('profile.rdProject.table.priority') || 'Priority'}</th>
                                        <th className="px-5 py-3">{t('profile.rdProject.table.status') || 'Status'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isInvolvedDataLoading ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={3}>
                                                {t('profile.rdProject.loading') || 'Loading RD projects...'}
                                            </td>
                                        </tr>
                                    ) : rdProjectRows.length === 0 ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={3}>
                                                {t('profile.rdProject.empty') || 'No involved RD projects found.'}
                                            </td>
                                        </tr>
                                    ) : rdProjectRows.map((project) => (
                                        <tr key={project.id} className="border-t border-gray-100">
                                            <td className="px-5 py-4 text-gray-800">{project.name}</td>
                                            <td className="px-5 py-4 text-gray-700">{getRdPriorityDisplay(String(project.priority || ''))}</td>
                                            <td className="px-5 py-4 text-gray-700">{getRdStatusDisplay(String(project.status || ''))}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'TASKS' && (
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <span className="font-semibold">{t('profile.scopedView.title') || 'Scoped View:'}</span>{' '}
                        {t('profile.task.scopedHint') || 'Showing only tasks where you are involved.'}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="relative w-full max-w-md">
                            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={taskKeyword}
                                onChange={(e) => setTaskKeyword(e.target.value)}
                                placeholder={t('profile.task.searchPlaceholder') || 'Search task information'}
                                className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            />
                        </div>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    <tr>
                                        <th className="px-5 py-3">{t('profile.task.table.task') || 'Task'}</th>
                                        <th className="px-5 py-3">{t('profile.task.table.status') || 'Status'}</th>
                                        <th className="px-5 py-3">{t('profile.task.table.dueDate') || 'Due Date'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isInvolvedDataLoading ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={3}>
                                                {t('profile.task.loading') || 'Loading tasks...'}
                                            </td>
                                        </tr>
                                    ) : taskRows.length === 0 ? (
                                        <tr>
                                            <td className="px-5 py-6 text-center text-sm text-gray-500" colSpan={3}>
                                                {t('profile.task.empty') || 'No involved tasks found.'}
                                            </td>
                                        </tr>
                                    ) : taskRows.map((task) => (
                                        <tr key={task.id} className="border-t border-gray-100">
                                            <td className="px-5 py-4 text-gray-800">{task.title}</td>
                                            <td className="px-5 py-4 text-gray-700">{getTaskStatusDisplay(String(task.status || ''))}</td>
                                            <td className="px-5 py-4 text-gray-700">{task.dueDate || '-'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            <StandardDrawer
                isOpen={isApplyLeaveOpen}
                onClose={() => setIsApplyLeaveOpen(false)}
                title={t('profile.leave.drawer.title') || 'Apply Leave'}
                subtitle={t('profile.leave.drawer.subtitle') || 'Submit leave request'}
                headerIcon={<div className="bg-white/20 p-2 rounded-lg"><FileSignature size={20} className="text-white" /></div>}
                widthClass="w-full md:w-[720px]"
                footerRightActions={[
                    {
                        id: 'leave-drawer-cancel',
                        label: t('common.cancel') || 'Cancel',
                        onClick: () => setIsApplyLeaveOpen(false),
                        variant: 'secondary'
                    },
                    {
                        id: 'leave-drawer-submit',
                        label: isLeaveApplying
                            ? (t('profile.leave.drawer.submitting') || 'Submitting...')
                            : (t('profile.leave.drawer.submit') || 'Submit Leave Request'),
                        onClick: handleApplyLeave,
                        disabled: isLeaveApplying,
                        variant: 'primary'
                    }
                ]}
            >
                <div className="space-y-5">
                    {/* Leave Details Card */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <Tag size={16} className="text-gray-400" />
                            {t('profile.leave.drawer.sectionDetails') || 'Leave Details'}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="text-xs font-medium text-gray-500">{t('profile.leave.field.leaveType') || 'Leave Type'}</label>
                                <StandardCombox
                                    options={leaveTypeComboxOptions}
                                    value={leaveApplyForm.leaveType}
                                    onChange={(next) => {
                                        if (typeof next === 'string') {
                                            setLeaveApplyForm((prev) => ({ ...prev, leaveType: next }));
                                        }
                                    }}
                                    placeholder={t('profile.leave.field.leaveTypePlaceholder') || 'Select leave type'}
                                    className="mt-1"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-medium text-gray-500">{t('profile.leave.field.appliedDays') || 'Applied Days'}</label>
                                <PlainTextInput
                                    type="text"
                                    inputMode="decimal"
                                    pattern="^[0-9]*[.]?[0-9]*$"
                                    value={leaveApplyForm.appliedDays}
                                    onChange={(e) => setLeaveApplyForm((prev) => ({ ...prev, appliedDays: e.target.value }))}
                                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none transition-all focus:ring-2 focus:ring-blue-500"
                                    placeholder={t('profile.leave.field.appliedDaysPlaceholder') || 'e.g. 1 or 0.5'}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-medium text-gray-500">{t('profile.leave.field.remainingDays') || 'Remaining Days'}</label>
                                <div className="mt-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
                                    {remainedDaysInDrawer === null ? '-' : remainedDaysInDrawer}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Date Range Card */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <CalendarRange size={16} className="text-gray-400" />
                            {t('profile.leave.drawer.sectionDateRange') || 'Date Range'}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="text-xs font-medium text-gray-500">{t('profile.leave.field.startDate') || 'Start Date'}</label>
                                <div className="mt-1">
                                    <DatePicker
                                        value={leaveApplyForm.startDate}
                                        onChange={(value) => setLeaveApplyForm((prev) => ({ ...prev, startDate: value }))}
                                        placeholder={t('profile.leave.field.startDatePlaceholder') || 'Select start date'}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="text-xs font-medium text-gray-500">{t('profile.leave.field.endDate') || 'End Date'}</label>
                                <div className="mt-1">
                                    <DatePicker
                                        value={leaveApplyForm.endDate}
                                        onChange={() => undefined}
                                        placeholder={t('profile.leave.field.endDatePlaceholder') || 'Select end date'}
                                        disabled
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Reason Card */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <FileText size={16} className="text-gray-400" />
                            {t('profile.leave.drawer.sectionReason') || (t('profile.leave.field.reason') || 'Reason')}
                        </h3>
                        <UiTextarea
                            value={leaveApplyForm.reason}
                            onChange={(e) => setLeaveApplyForm((prev) => ({ ...prev, reason: e.target.value }))}
                            rows={4}
                            placeholder={t('profile.leave.field.reasonPlaceholder') || 'Describe your leave reason'}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none transition-all focus:ring-2 focus:ring-blue-500"
                        />
                    </div>
                </div>
            </StandardDrawer>

            <StandardDrawer
                isOpen={!!selectedLeaveRequest}
                onClose={() => setSelectedLeaveRequest(null)}
                title={t('profile.leave.workflow.title') || 'Leave Request Workflow'}
                subtitle={selectedLeaveRequest
                    ? `${t('profile.leave.workflow.requestPrefix') || 'Request #'}${selectedLeaveRequest.id}`
                    : (t('profile.leave.workflow.subtitle') || 'Request details')}
                widthClass="w-full md:w-[760px]"
                footerRightActions={[
                    {
                        id: 'leave-request-close',
                        label: t('common.close') || 'Close',
                        onClick: () => setSelectedLeaveRequest(null),
                        variant: 'secondary'
                    }
                ]}
            >
                {selectedLeaveRequest ? (
                    <div className="space-y-4">
                        <div className="rounded-xl border border-gray-200 bg-white p-4">
                            <div className="mb-3 text-sm font-semibold text-gray-800">{t('profile.leave.workflow.sectionTitle') || 'Workflow'}</div>
                            <div className="flex items-center justify-between relative z-10">
                                {(() => {
                                    const steps = Array.isArray(selectedLeaveRequest.approvalSteps)
                                        ? selectedLeaveRequest.approvalSteps
                                        : [];
                                    if (steps.length === 0) {
                                        return (
                                            <div className="w-full py-4 text-center text-sm text-gray-500">
                                                {t('profile.leave.workflow.stepsEmpty') || 'No BPM workflow steps available for this request.'}
                                            </div>
                                        );
                                    }

                                    return steps.map((step, index) => (
                                        <div key={step.key} className="flex flex-col items-center flex-1 relative group">
                                            {index > 0 && (
                                                <div className={`absolute top-4 -left-1/2 w-full h-1 -z-10 ${
                                                    step.state === 'done' || step.state === 'current' || step.state === 'rejected'
                                                        ? 'bg-blue-600'
                                                        : 'bg-gray-200'
                                                }`} />
                                            )}
                                            <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                                                step.state === 'done' || step.state === 'rejected'
                                                    ? (step.state === 'rejected' ? 'bg-red-600 border-red-600 text-white' : 'bg-blue-600 border-blue-600 text-white')
                                                    : step.state === 'current'
                                                        ? 'bg-white border-blue-600 text-blue-600 shadow-[0_0_0_4px_rgba(37,99,235,0.2)]'
                                                        : 'bg-white border-gray-300 text-gray-300'
                                            }`}>
                                                {step.state === 'done' || step.state === 'rejected'
                                                    ? (step.state === 'rejected' ? <XCircle size={16} /> : <CheckCircle2 size={16} />)
                                                    : <span className="text-xs font-bold">{index + 1}</span>}
                                            </div>
                                            <span className={`mt-2 text-xs font-medium text-center ${
                                                step.state === 'done' || step.state === 'current' || step.state === 'rejected'
                                                    ? 'text-gray-800'
                                                    : 'text-gray-400'
                                            }`}>
                                                {step.label}
                                            </span>
                                            <span className={`mt-1 text-[11px] text-center ${
                                                step.state === 'done' || step.state === 'current' || step.state === 'rejected'
                                                    ? 'text-gray-600'
                                                    : 'text-gray-400'
                                            }`}>
                                                {step.assigneeName || '-'}
                                            </span>
                                        </div>
                                    ));
                                })()}
                            </div>
                        </div>

                        <div className="rounded-xl border border-gray-200 bg-white p-4">
                            <div className="mb-3 text-sm font-semibold text-gray-800">{t('profile.leave.workflow.detailsTitle') || 'Request Details'}</div>
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                <div>
                                    <div className="text-xs text-gray-500">{t('profile.leave.field.leaveType') || 'Leave Type'}</div>
                                    <div className="mt-1 text-sm text-gray-900">{getLeaveTypeDisplay(selectedLeaveRequest.leaveType)}</div>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500">{t('profile.leave.requestTable.status') || 'Status'}</div>
                                    <div className="mt-1 text-sm text-gray-900">
                                        {t(`profile.leave.status.${String(selectedLeaveRequest.status || '').toLowerCase()}`) || getStatusDisplayText(selectedLeaveRequest.status)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500">{t('profile.leave.requestTable.period') || 'Period'}</div>
                                    <div className="mt-1 text-sm text-gray-900">{selectedLeaveRequest.startDate} - {selectedLeaveRequest.endDate}</div>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500">{t('profile.leave.field.appliedDays') || 'Applied Days'}</div>
                                    <div className="mt-1 text-sm text-gray-900">{selectedLeaveRequest.days}</div>
                                </div>
                                <div className="md:col-span-2">
                                    <div className="text-xs text-gray-500">{t('profile.leave.field.reason') || 'Reason'}</div>
                                    <div className="mt-1 text-sm text-gray-900">{selectedLeaveRequest.reason || '-'}</div>
                                </div>
                                <div className="md:col-span-2">
                                    <div className="text-xs text-gray-500">{t('profile.leave.workflow.reviewComment') || 'Review Comment'}</div>
                                    <div className="mt-1 text-sm text-gray-900">{selectedLeaveRequest.reviewComment || '-'}</div>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500">{t('profile.leave.workflow.reviewedBy') || 'Reviewed By'}</div>
                                    <div className="mt-1 text-sm text-gray-900">{selectedLeaveRequest.reviewedByName || '-'}</div>
                                </div>
                                <div>
                                    <div className="text-xs text-gray-500">{t('profile.leave.workflow.reviewedAt') || 'Reviewed At'}</div>
                                    <div className="mt-1 text-sm text-gray-900">{selectedLeaveRequest.reviewedAt || '-'}</div>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : null}
            </StandardDrawer>
        </div>
    );
};

export default UserProfile;
