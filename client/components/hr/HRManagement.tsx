import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import MemberSeatLimitDialog from '../uicontrols/MemberSeatLimitDialog';
import { getMemberSeatLimitFromApiError } from '../../utils/memberSeatLimitError';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { SalesMember, Team, SystemRole } from '../../types';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import SalaryRecordDrawerContainer from './SalaryRecordDrawerContainer';
import { SalaryFormState } from './SalaryDrawer';
import SalaryBaseDrawer from './SalaryBaseDrawer';
import EmployeeAssuranceDrawer from './EmployeeAssuranceDrawer.tsx';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import ComboBox from '../uicontrols/ComboBox';
import CardListActionButton from '../uicontrols/CardListActionButton';
import StandardCardList from '../uicontrols/StandardCardList';
import { fetchAndDecryptFile, isEncryptedFile, revokeObjectURL, getOssProxyUrl, isPdfFile, getFilePath, getFileName } from '../../utils/previewEncryptedFile';
import { uploadEncryptedFile } from '../../utils/uploadEncryptedFile';
import useEmployeeDrawerForm, { toLaborContractRows } from './employee-drawer/useEmployeeDrawerForm';
import SalaryRecordsTable from './hr-management/SalaryRecordsTable';
import SalaryBaseTable from './hr-management/SalaryBaseTable';
import AssuranceCards from './hr-management/AssuranceCards';
import BatchSalaryModal from './hr-management/BatchSalaryModal';
import PeopleDirectoryTable from './hr-management/PeopleDirectoryTable';
import SalarySectionTabs from './hr-management/SalarySectionTabs';
import SickLeaveSection from './hr-management/SickLeaveSection';
import LeaveSectionTabs from './hr-management/LeaveSectionTabs';
import LeaveTypeList from '../leave/LeaveTypeList';
import LeaveBalanceList from '../leave/LeaveBalanceList';
import LeaveTypeEdit from '../leave/LeaveTypeEdit';
import SickLeaveList from './SickLeaveList';
import SickLeaveDrawer from './SickLeaveDrawer';
import {
  parseHrLeaveSection,
  parseHrMainTab,
  parseHrSalaryTab,
  type HrLeaveSection,
  type HrMainTab
} from './hr-management/hrUrlParams';
import EmployeeProfileDrawer from './hr-management/EmployeeProfileDrawer';
import EmployeeUploadDrawer from './hr-management/EmployeeUploadDrawer';
import HRDialogs from './hr-management/HRDialogs';
import HRTopBar from './hr-management/HRTopBar';
import AssetInventorySection from './hr-management/AssetInventorySection';
import { useLeaveBalanceViewModel } from './hr-management/hooks/useLeaveBalanceViewModel';
import { aggregateEntitlementsToTeamPivotRows } from './hr-management/aggregateEntitlementsToTeamPivotRows';
import { normalizeLeaveTypesResponse } from '../../utils/leaveApiNormalize';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { useBatchSalary } from './hr-management/hooks/useBatchSalary';
import {
  formatDateCell,
  formatMoneyCell,
  formatYearMonthCell
} from './hr-management/salaryFormatters';
import { buildSalaryTableRows } from './hr-management/salaryTableRows';
import { canViewPageTab, hasApiPermission, hasPermissionKey } from '../../utils/accessControl';
import {
  API_HR_EMPLOYEES_EXPORT,
  API_HR_EMPLOYEES_IMPORT,
  HR_TAB_KEY,
  LOGGED_IN_USER_ROLE_NAME,
  type HrTabId
} from '../../constants/permissions';

type ModuleTab = 'SICK_LEAVE' | 'SALARY' | 'PEOPLE' | 'ASSET_INVENTORY';
type SalaryAdminTab = 'RECORDS' | 'SALARY_BASE' | 'ASSURANCE';
type EmployeeDrawerTab = 'PROFILE' | 'ORGANIZATION_ROLE' | 'BANK_ACCOUNT' | 'EDUCATION' | 'EMERGENCY_CONTACT' | 'RESUME' | 'LABOR_CONTRACT';

const HRManagement: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const allowedHrTabs = useMemo(() => {
    const all: HrTabId[] = ['people', 'leave', 'salary', 'assets'];
    return all.filter((id) => canViewPageTab(user, HR_TAB_KEY, id));
  }, [user]);
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const tt = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const [loading, setLoading] = useState(true);
  const [memberStorageStats, setMemberStorageStats] = useState<{
    byUserId: Record<string, string>;
    perUserQuotaBytes: string | null;
    seatCount: number;
    unlimited: boolean;
  } | null>(null);
  const [memberStorageLoading, setMemberStorageLoading] = useState(false);
  const [memberSeatLimitDialog, setMemberSeatLimitDialog] = useState<{ current: number; max: number } | null>(null);

  const mainTabKey = parseHrMainTab(searchParams.get('tab'));
  const leaveSection = parseHrLeaveSection(searchParams.get('section'));
  const salaryTabKey = parseHrSalaryTab(searchParams.get('salaryTab'));
  const editLeaveTypeId = String(searchParams.get('edit') || '').trim();

  const activeModule: ModuleTab = useMemo(() => {
    if (mainTabKey === 'leave') return 'SICK_LEAVE';
    if (mainTabKey === 'salary') return 'SALARY';
    if (mainTabKey === 'assets') return 'ASSET_INVENTORY';
    return 'PEOPLE';
  }, [mainTabKey]);

  const salaryAdminTab: SalaryAdminTab = useMemo(() => {
    if (salaryTabKey === 'base') return 'SALARY_BASE';
    if (salaryTabKey === 'assurance') return 'ASSURANCE';
    return 'RECORDS';
  }, [salaryTabKey]);

  const setHrMainTab = useCallback(
    (t: HrMainTab) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('tab', t);
          if (t !== 'leave') {
            p.delete('edit');
            p.delete('section');
          }
          if (t === 'leave' && !p.get('section')) {
            p.set('section', 'types');
          }
          if (t !== 'salary') {
            p.delete('salaryTab');
          }
          if (t === 'salary' && !p.get('salaryTab')) {
            p.set('salaryTab', 'records');
          }
          return p;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setLeaveSection = useCallback(
    (section: HrLeaveSection) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('tab', 'leave');
          p.set('section', section);
          p.delete('edit');
          return p;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const openLeaveTypeEdit = useCallback(
    (id: string) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('tab', 'leave');
          p.set('section', 'types');
          p.set('edit', id);
          return p;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const closeLeaveTypeEdit = useCallback(() => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.delete('edit');
        return p;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const setSalaryTabFromUrl = useCallback(
    (tab: SalaryAdminTab) => {
      const key = tab === 'SALARY_BASE' ? 'base' : tab === 'ASSURANCE' ? 'assurance' : 'records';
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('tab', 'salary');
          p.set('salaryTab', key);
          return p;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    if (!searchParams.get('tab')) {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('tab', allowedHrTabs[0] || 'people');
          return p;
        },
        { replace: true }
      );
    }
  }, [searchParams, setSearchParams, allowedHrTabs]);

  useEffect(() => {
    if (allowedHrTabs.length === 0) return;
    if (!allowedHrTabs.includes(mainTabKey)) {
      setHrMainTab(allowedHrTabs[0]);
    }
  }, [allowedHrTabs, mainTabKey, setHrMainTab]);

  useEffect(() => {
    if (activeModule !== 'PEOPLE') return;
    let cancelled = false;
    setMemberStorageLoading(true);
    void api
      .getHrMemberStorageStats()
      .then((data) => {
        if (!cancelled) setMemberStorageStats(data);
      })
      .catch(() => {
        if (!cancelled) setMemberStorageStats(null);
      })
      .finally(() => {
        if (!cancelled) setMemberStorageLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeModule]);

  /** Align with server `canReadHrmMaster` / `canManageHrmMaster` (`hrm.acl.js`) — no role-name allowlists. */
  const hasHrmMasterRead =
    hasApiPermission(user, 'HR', 'READ') || hasApiPermission(user, 'HR', 'EDIT');
  const hasHrmMasterEdit = hasApiPermission(user, 'HR', 'EDIT');
  /** Load and navigate HR master data (any employee). */
  const isHrRole = hasHrmMasterRead;
  /** Employee directory and other HRM writes. */
  const isHrmAdmin = hasHrmMasterEdit;
  const canImportEmployees = hasPermissionKey(user, API_HR_EMPLOYEES_IMPORT);
  const canExportEmployees = hasPermissionKey(user, API_HR_EMPLOYEES_EXPORT);
  const canExportEmployeeDirectoryWithSensitive = hasApiPermission(user, 'HR', 'EDIT');

  const userId = Number(user?.id || 0);

  const [salaryData, setSalaryData] = useState<any[]>([]);
  const [salaryBaseData, setSalaryBaseData] = useState<any[]>([]);
  const [employeeAssuranceData, setEmployeeAssuranceData] = useState<any[]>([]);
  const [members, setMembers] = useState<SalesMember[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedPeopleTeamId, setSelectedPeopleTeamId] = useState<string | null>(null);
  const [roles, setRoles] = useState<SystemRole[]>([]);
  const [hrmEmployees, setHrmEmployees] = useState<any[]>([]);
  const [compensationChanges, setCompensationChanges] = useState<any[]>([]);
  const [payrollBatches, setPayrollBatches] = useState<any[]>([]);
  const [leaveBalances, setLeaveBalances] = useState<any[]>([]);
  /** Loaded with team balance; `undefined` until first fetch (view model uses legacy columns until then) */
  const [leaveTypesForTeamBalance, setLeaveTypesForTeamBalance] = useState<any[] | undefined>(undefined);
  const [leaveAutoSeedFailedYear, setLeaveAutoSeedFailedYear] = useState<number | null>(null);
  const [salaryEmployeeFilter, setSalaryEmployeeFilter] = useState<string>('');
  const [salarySearch, setSalarySearch] = useState('');
  const [peopleSearchTerm, setPeopleSearchTerm] = useState('');
  const [salaryPdfDownloadingId, setSalaryPdfDownloadingId] = useState<string | null>(null);
  const [sickLeaveRecords, setSickLeaveRecords] = useState<any[]>([]);
  const [sickLeaveSearch, setSickLeaveSearch] = useState('');
  const [leavePolicySearch, setLeavePolicySearch] = useState('');
  const [leaveRequestHistoryRows, setLeaveRequestHistoryRows] = useState<any[]>([]);
  const [leaveTypeReloadKey, setLeaveTypeReloadKey] = useState(0);
  const [sickLeaveDrawerOpen, setSickLeaveDrawerOpen] = useState(false);
  const [sickLeaveSaving, setSickLeaveSaving] = useState(false);
  const [sickLeaveForm, setSickLeaveForm] = useState({
    employeeId: '' as number | string,
    leaveType: 'Sick Leave',
    startDate: '',
    endDate: '',
    reason: ''
  });
  const [salaryDrawerOpen, setSalaryDrawerOpen] = useState(false);
  const [salaryBaseDrawerOpen, setSalaryBaseDrawerOpen] = useState(false);
  const [assuranceDrawerOpen, setAssuranceDrawerOpen] = useState(false);
  const [employeeDrawerOpen, setEmployeeDrawerOpen] = useState(false);
  const [salaryDeleteConfirmOpen, setSalaryDeleteConfirmOpen] = useState(false);
  const [employeeEditingId, setEmployeeEditingId] = useState<string | null>(null);
  const [employeeDrawerEditMode, setEmployeeDrawerEditMode] = useState(false);
  const [employeeDrawerTab, setEmployeeDrawerTab] = useState<EmployeeDrawerTab>('PROFILE');
  const [employeeResumeUploading, setEmployeeResumeUploading] = useState(false);
  const [employeeLaborContractUploadingId, setEmployeeLaborContractUploadingId] = useState<string | null>(null);
  const [employeeUploadDrawerOpen, setEmployeeUploadDrawerOpen] = useState(false);
  const [employeeUploadTarget, setEmployeeUploadTarget] = useState<{ type: 'RESUME' | 'LABOR_CONTRACT'; contractId?: string } | null>(null);
  const [employeeUploadFile, setEmployeeUploadFile] = useState<File | null>(null);
  const [employeeContractDeleteVerifyOpen, setEmployeeContractDeleteVerifyOpen] = useState(false);
  const [pendingDeleteLaborContractId, setPendingDeleteLaborContractId] = useState<string | null>(null);
  const [employeeUploadLaborDraft, setEmployeeUploadLaborDraft] = useState({
    contractId: '',
    signedDate: '',
    startDate: '',
    endDate: '',
    expirationReminderDays: '',
    description: '',
    contractFileUrl: ''
  });
  const [employeeSaving, setEmployeeSaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPdfPreviewState, setShowPdfPreviewState] = useState(false);
  const [previewUrlState, setPreviewUrlState] = useState('');
  const [previewTitleState, setPreviewTitleState] = useState('');
  const [salaryEditingId, setSalaryEditingId] = useState<string | undefined>(undefined);
  const [employeeAssuranceEditingId, setEmployeeAssuranceEditingId] = useState<string | undefined>(undefined);
  const {
    employeeForm,
    setEmployeeForm,
    resetEmployeeForm,
    removeLaborContractRow,
    updateLaborContractRow
  } = useEmployeeDrawerForm();

  const createDefaultSalaryForm = (): SalaryFormState => ({
    id: undefined,
    employeeId: '',
    effectiveDate: '',
    currency: 'CNY',
    baseSalary: '',
    bonus: '',
    fixedSalary: '',
    otherDeduction: '',
    payableSalary: '',
    pension: '',
    medical: '',
    unemployment: '',
    housingFund: '',
    preTaxSalary: '',
    personalTax: '',
    actualSalary: '',
    allowance: '',
    allowanceDescription: '',
    houseFundingBase: ''
  });
  const [salaryForm, setSalaryForm] = useState<SalaryFormState>(createDefaultSalaryForm);
  const effectiveHrmEmployees = useMemo(
    () => (hrmEmployees.length > 0
      ? hrmEmployees
      : members.map((member) => ({
        id: String(member.id),
        userId: Number(member.id),
        userName: member.name || '',
        userEmail: member.email || '',
        employmentStatus: member.role || 'ACTIVE'
      }))),
    [hrmEmployees, members]
  );
  const profileIdByUserId = useMemo(() => {
    const map = new Map<string, string>();
    effectiveHrmEmployees.forEach((employee) => {
      if (employee?.userId && employee?.id) {
        map.set(String(employee.userId), String(employee.id));
      }
    });
    return map;
  }, [effectiveHrmEmployees]);
  const userIdByProfileId = useMemo(() => {
    const map = new Map<string, string>();
    effectiveHrmEmployees.forEach((employee) => {
      if (employee?.userId && employee?.id) {
        map.set(String(employee.id), String(employee.userId));
      }
    });
    return map;
  }, [effectiveHrmEmployees]);
  const employeeMembers = useMemo(
    () => members.filter((member) => profileIdByUserId.has(String(member.id))),
    [members, profileIdByUserId]
  );
  const peopleDirectoryRows = useMemo(() => {
    if (members.length > 0) {
      return members.map((member) => ({
        id: String(member.id),
        userId: String(member.id),
        name: member.name || '-',
        email: member.email || '-',
        phone: member.phone || '-',
        roles: (member.roles && member.roles.length > 0) ? member.roles.join(', ') : (member.role || '-'),
        location: member.location || '-',
        teamName: member.teamName || '-',
        teamId: member.teamId || null,
        employeeNo: member.employeeNo || '-',
        employmentStatus: member.employmentStatus || '-',
        orgId: member.orgId || '-',
        positionId: member.positionId || '-',
        managerId: member.managerId || '',
        managerName: member.managerName || '',
        lineManagerUserId: member.lineManagerUserId || '',
        workLocation: member.workLocation || '-',
        resumeFileUrl: member.resumeFileUrl || '',
        laborContract: member.laborContract || '',
        laborContracts: toLaborContractRows((member as any).laborContracts),
        birthDate: member.birthDate || '-',
        joinDate: member.joinDate || '-',
        probationEndDate: member.probationEndDate || '-',
        lastWorkingDay: member.lastWorkingDay || '-',
        firstWorkingDate: member.firstWorkingDate || '-',
        avatarUrl: member.avatarUrl
      }));
    }
    return effectiveHrmEmployees.map((employee) => ({
      id: String(employee.id || employee.userId || ''),
      userId: String(employee.userId ?? employee.id ?? ''),
      name: employee.userName || employee.userEmail || String(employee.userId || '-'),
      email: employee.userEmail || '-',
      phone: employee.phone || '-',
      roles: employee.role || '-',
      location: employee.location || '-',
      teamName: employee.teamName || '-',
      teamId: employee.teamId || null,
      employeeNo: employee.employeeNo || '-',
      employmentStatus: employee.employmentStatus || '-',
      orgId: employee.orgId || '-',
      positionId: employee.positionId || '-',
      managerId: employee.managerId || '',
      managerName: employee.managerName || '',
      lineManagerUserId: employee.lineManagerUserId || '',
      workLocation: employee.workLocation || '-',
      resumeFileUrl: employee.resumeFileUrl || '',
      laborContract: employee.laborContract || '',
      laborContracts: toLaborContractRows(employee.laborContracts),
      birthDate: employee.birthDate || '-',
      joinDate: employee.joinDate || '-',
      probationEndDate: employee.probationEndDate || '-',
      lastWorkingDay: employee.lastWorkingDay || '-',
      firstWorkingDate: employee.firstWorkingDate || '-',
      avatarUrl: employee.avatarUrl
    }));
  }, [members, effectiveHrmEmployees]);
  const filteredPeopleDirectoryRows = useMemo(() => {
    const keyword = String(peopleSearchTerm || '').trim().toLowerCase();
    if (!keyword) return peopleDirectoryRows;
    return peopleDirectoryRows.filter((row) => (
      String(row.name || '').toLowerCase().includes(keyword)
      || String(row.email || '').toLowerCase().includes(keyword)
      || String(row.phone || '').toLowerCase().includes(keyword)
      || String(row.roles || '').toLowerCase().includes(keyword)
      || String(row.teamName || '').toLowerCase().includes(keyword)
      || String(row.employeeNo || '').toLowerCase().includes(keyword)
    ));
  }, [peopleDirectoryRows, peopleSearchTerm]);

  const {
    teamBalancePivotYear,
    teamBalanceLeaveTypeColumns,
    filteredTeamBalanceMatrixRows,
    leaveBalanceEmployeeFilter,
    setLeaveBalanceEmployeeFilter,
    leaveBalanceEmployeeOptions,
    showLeaveBalanceEmployeeFilter,
    setShowLeaveBalanceEmployeeFilter
  } = useLeaveBalanceViewModel(leaveBalances, members, leaveTypesForTeamBalance);

  const dataLoadedRef = useRef({
    core: false,
    salaryRecords: false,
    salaryBase: false,
    assurance: false,
    leaveBalance: false,
    sickLeave: false,
    leaveHistory: false
  });
  const leaveBalanceAutoSeedAttemptedRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (leaveSection !== 'sick') {
      dataLoadedRef.current.sickLeave = false;
    }
  }, [leaveSection]);

  const fetchCoreData = async (force = false) => {
    if (dataLoadedRef.current.core && !force) return;
    const [membersResp, teamsResp, rolesResp, hrmEmpResp, compChangesResp, payrollBatchResp] = await Promise.all([
      api.getMembers().catch(() => []),
      api.getTeams().catch(() => []),
      api.getRoles().catch(() => []),
      typeof (api as any).getHRMEmployees === 'function'
        ? (api as any).getHRMEmployees({ limit: 200 }).catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
      typeof (api as any).getHRMCompensationChanges === 'function'
        ? (api as any).getHRMCompensationChanges({ limit: 100 }).catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
      typeof (api as any).getHRMPayrollInputBatches === 'function'
        ? (api as any).getHRMPayrollInputBatches({ limit: 100 }).catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] })
    ]);
    setMembers(Array.isArray(membersResp) ? membersResp : []);
    setTeams(Array.isArray(teamsResp) ? teamsResp : []);
    setRoles(Array.isArray(rolesResp) ? rolesResp : []);
    setHrmEmployees(Array.isArray(hrmEmpResp?.data) ? hrmEmpResp.data : []);
    setCompensationChanges(Array.isArray(compChangesResp?.data) ? compChangesResp.data : []);
    setPayrollBatches(Array.isArray(payrollBatchResp?.data) ? payrollBatchResp.data : []);
    dataLoadedRef.current.core = true;
  };

  const fetchSalaryRecordsData = async (force = false) => {
    if (dataLoadedRef.current.salaryRecords && !force) return;
    const targetEmployeeId = Number(salaryEmployeeFilter || userId || 0);
    const salaryResp = await (
      isHrRole
        ? (api as any).getHRSalary({
          employeeId: salaryEmployeeFilter ? targetEmployeeId : undefined,
          page: 1,
          limit: 500
        }).catch(() => ({ data: [] }))
        : api.getHRMySalary().then((d: any) => ({ data: d ? [d] : [] }))
    );
    setSalaryData(Array.isArray(salaryResp?.data) ? salaryResp.data : []);
    dataLoadedRef.current.salaryRecords = true;
  };

  const fetchSalaryBaseData = async (force = false) => {
    if (dataLoadedRef.current.salaryBase && !force) return;
    const targetEmployeeId = Number(salaryEmployeeFilter || userId || 0);
    const salaryBaseResp = typeof (api as any).getHRSalaryBase === 'function'
      ? await (api as any).getHRSalaryBase({
        employeeId: isHrRole ? undefined : targetEmployeeId,
        page: 1,
        limit: 500
      }).catch(() => ({ data: [] }))
      : { data: [] };
    setSalaryBaseData(Array.isArray(salaryBaseResp?.data) ? salaryBaseResp.data : []);
    dataLoadedRef.current.salaryBase = true;
  };

  const fetchAssuranceData = async (force = false) => {
    if (dataLoadedRef.current.assurance && !force) return;
    const targetEmployeeId = Number(salaryEmployeeFilter || userId || 0);
    const employeeAssuranceResp = typeof (api as any).getHREmployeeAssurance === 'function'
      ? await (api as any).getHREmployeeAssurance({
        employeeId: isHrRole ? undefined : targetEmployeeId,
        page: 1,
        limit: 500
      }).catch(() => ({ data: [] }))
      : { data: [] };
    setEmployeeAssuranceData(Array.isArray(employeeAssuranceResp?.data) ? employeeAssuranceResp.data : []);
    dataLoadedRef.current.assurance = true;
  };

  const fetchLeaveBalanceData = async (force = false) => {
    if (dataLoadedRef.current.leaveBalance && !force) return;
    const [typesResp, entResp] = await Promise.all([
      api.leave.getLeaveTypes().catch(() => ({})),
      api.leave.getLeaveBalances({ page: 1, limit: 5000 }).catch(() => ({ data: [] }))
    ]);
    const leaveTypes = normalizeLeaveTypesResponse(typesResp);
    setLeaveTypesForTeamBalance(leaveTypes);

    let entItems = Array.isArray(entResp?.data) ? entResp.data : [];
    const activeLeaveTypes = Array.isArray(leaveTypes)
      ? leaveTypes.filter((item: any) => String(item?.status || '').toUpperCase() === 'ACTIVE')
      : [];

    // Embedded HR leave views do not expose the yearly-generate action.
    // Auto-seed current-year balances once when there are active leave types but zero rows.
    if (entItems.length === 0 && activeLeaveTypes.length > 0) {
      const year = new Date().getFullYear();
      if (!leaveBalanceAutoSeedAttemptedRef.current.has(year)) {
        leaveBalanceAutoSeedAttemptedRef.current.add(year);
        try {
          await api.leave.generateLeaveBalances({ year });
          const refill = await api.leave.getLeaveBalances({ page: 1, limit: 5000 }).catch(() => ({ data: [] }));
          entItems = Array.isArray(refill?.data) ? refill.data : [];
          if (entItems.length > 0) {
            setLeaveAutoSeedFailedYear(null);
          }
        } catch {
          setLeaveAutoSeedFailedYear(year);
          // Keep rendering empty balances if generation fails (non-blocking fallback).
        }
      }
    }

    if (entItems.length > 0 && leaveAutoSeedFailedYear != null) {
      setLeaveAutoSeedFailedYear(null);
    }

    setLeaveBalances(aggregateEntitlementsToTeamPivotRows(entItems));
    dataLoadedRef.current.leaveBalance = true;
  };

  const fetchSickLeaveRecords = async (force = false) => {
    if (!force && dataLoadedRef.current.sickLeave) return;
    try {
      const resp = await api.getHRSickLeave({ page: 1, limit: 500 });
      setSickLeaveRecords(Array.isArray(resp?.data) ? resp.data : []);
    } catch {
      setSickLeaveRecords([]);
    }
    dataLoadedRef.current.sickLeave = true;
  };

  const fetchLeaveRequestHistory = async (force = false) => {
    if (!force && dataLoadedRef.current.leaveHistory) return;
    try {
      const resp = await api.leave.getLeaveRequestHistory({ page: 1, limit: 500 });
      setLeaveRequestHistoryRows(Array.isArray(resp?.data) ? resp.data : []);
    } catch {
      setLeaveRequestHistoryRows([]);
    }
    dataLoadedRef.current.leaveHistory = true;
  };

  const loadData = async (options?: {
    force?: boolean;
    module?: ModuleTab;
    salaryTab?: SalaryAdminTab;
    includeCore?: boolean;
  }) => {
    try {
      const targetModule = options?.module || activeModule;
      const targetSalaryTab = options?.salaryTab || salaryAdminTab;
      const force = options?.force === true;
      const includeCore = options?.includeCore !== false;
      setLoading(true);
      if (includeCore) {
        await fetchCoreData(force);
      }
      if (targetModule === 'SICK_LEAVE') {
        const shouldForceLeaveBalanceReload =
          force || leaveSection === 'balances' || leaveSection === 'overview';
        await fetchLeaveBalanceData(shouldForceLeaveBalanceReload);
        if (leaveSection === 'sick') {
          await fetchSickLeaveRecords(force);
        }
        if (leaveSection === 'flow') {
          await fetchLeaveRequestHistory(force);
        }
      }
      if (targetModule === 'SALARY') {
        if (targetSalaryTab === 'RECORDS') {
          await fetchSalaryRecordsData(force);
        }
        if (targetSalaryTab === 'SALARY_BASE') {
          await fetchSalaryBaseData(force);
        }
        if (targetSalaryTab === 'ASSURANCE') {
          await fetchAssuranceData(force);
        }
      }
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.loadDataFailed', 'Failed to load HR data'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    if (!isHrRole && !salaryEmployeeFilter && userId) setSalaryEmployeeFilter(String(userId));
    dataLoadedRef.current = {
      core: false,
      salaryRecords: false,
      salaryBase: false,
      assurance: false,
      leaveBalance: false,
      sickLeave: false,
      leaveHistory: false
    };
    setLeaveTypesForTeamBalance(undefined);
    setLeaveAutoSeedFailedYear(null);
    leaveBalanceAutoSeedAttemptedRef.current = new Set();
    loadData({ force: true });
  }, [user?.id, isHrRole]);

  useEffect(() => {
    if (!user) return;
    loadData();
  }, [user?.id, activeModule, salaryAdminTab, salaryEmployeeFilter, leaveSection]);

  useEffect(() => {
    if (!showLeaveBalanceEmployeeFilter) return;
    const onClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.filter-dropdown') && !target.closest('.filter-button')) {
        setShowLeaveBalanceEmployeeFilter(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [showLeaveBalanceEmployeeFilter]);

  const {
    currentYear,
    batchSalaryModalOpen,
    setBatchSalaryModalOpen,
    batchSalarySaving,
    batchSalaryMonth,
    setBatchSalaryMonth,
    batchMonthOptions,
    batchSalaryPreviewRows,
    openBatchSalaryModal,
    handleBatchCreateSalary
  } = useBatchSalary({
    employeeAssuranceData,
    salaryBaseData,
    tt,
    showNotification,
    loadData: () => loadData({ force: true, module: 'SALARY', salaryTab: 'RECORDS', includeCore: false })
  });

  const hydrateSalaryForm = (salary?: any) => {
    const asText = (value: any) => String(value ?? '');
    const pickFirst = (keys: string[]) => {
      for (const key of keys) {
        const value = salary?.[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') return value;
      }
      return '';
    };
    if (salary?.id) {
      setSalaryEditingId(String(salary.id));
      setSalaryForm({
        id: String(salary.id),
        employeeId: String(salary.employeeId || ''),
        effectiveDate: String(salary.effectiveDate || ''),
        currency: String(salary.currency || 'CNY'),
        baseSalary: asText(pickFirst(['baseSalary', 'basicSalary'])),
        bonus: asText(pickFirst(['bonus', 'performanceSalary'])),
        fixedSalary: asText(pickFirst(['fixedSalary'])),
        otherDeduction: asText(pickFirst(['otherDeduction', 'deduction'])),
        payableSalary: asText(pickFirst(['payableSalary', 'totalComp'])),
        pension: asText(pickFirst(['pension', 'socialSecurityPension', 'siPension'])),
        medical: asText(pickFirst(['medical', 'socialSecurityMedical', 'siMedical'])),
        unemployment: asText(pickFirst(['unemployment', 'socialSecurityUnemployment', 'siUnemployment'])),
        housingFund: asText(pickFirst(['housingFund', 'providentFund', 'siHousingFund'])),
        preTaxSalary: asText(pickFirst(['preTaxSalary', 'beforeTaxSalary', 'taxableSalary'])),
        personalTax: asText(pickFirst(['personalTax', 'incomeTax', 'tax'])),
        actualSalary: asText(pickFirst(['actualSalary', 'netSalary', 'takeHomeSalary', 'finalSalary'])),
        allowance: asText(pickFirst(['allowance'])),
        allowanceDescription: asText(pickFirst(['allowanceDescription', 'allowance_description'])),
        houseFundingBase: asText(pickFirst(['houseFundingBase', 'house_funding_base']))
      });
    } else {
      setSalaryEditingId(undefined);
      setSalaryForm(createDefaultSalaryForm());
    }
  };

  const openSalaryDrawer = (salary?: any) => {
    hydrateSalaryForm(salary);
    setEmployeeAssuranceEditingId(undefined);
    setSalaryDrawerOpen(true);
    setSalaryBaseDrawerOpen(false);
    setAssuranceDrawerOpen(false);
  };

  const openSalaryBaseDrawer = (salary?: any) => {
    hydrateSalaryForm(salary);
    setEmployeeAssuranceEditingId(undefined);
    setSalaryBaseDrawerOpen(true);
    setSalaryDrawerOpen(false);
    setAssuranceDrawerOpen(false);
  };

  const openAssuranceDrawer = (assurance?: any) => {
    const asText = (value: any) => String(value ?? '');
    const pickFirst = (keys: string[]) => {
      for (const key of keys) {
        const value = assurance?.[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') return value;
      }
      return '';
    };
    if (assurance?.id) {
      setEmployeeAssuranceEditingId(String(assurance.id));
      setSalaryForm((prev) => ({
        ...prev,
        id: String(assurance.id),
        employeeId: prev.employeeId || String(userId || ''),
        effectiveDate: asText(pickFirst(['effectiveDate'])) || new Date().toISOString().slice(0, 10),
        pension: asText(pickFirst(['pension', 'socialSecurityPension', 'siPension'])),
        medical: asText(pickFirst(['medical', 'socialSecurityMedical', 'siMedical'])),
        unemployment: asText(pickFirst(['unemployment', 'socialSecurityUnemployment', 'siUnemployment']))
      }));
    } else {
      setEmployeeAssuranceEditingId(undefined);
      setSalaryForm((prev) => ({
        ...createDefaultSalaryForm(),
        employeeId: String(userId || ''),
        effectiveDate: new Date().toISOString().slice(0, 10),
        pension: prev.pension || '',
        medical: prev.medical || '',
        unemployment: prev.unemployment || ''
      }));
    }
    setSalaryEditingId(undefined);
    setAssuranceDrawerOpen(true);
    setSalaryDrawerOpen(false);
    setSalaryBaseDrawerOpen(false);
  };

  const closeDrawers = () => {
    setSalaryDrawerOpen(false);
    setSalaryBaseDrawerOpen(false);
    setAssuranceDrawerOpen(false);
    setEmployeeDrawerOpen(false);
    setSalaryDeleteConfirmOpen(false);
    setSalaryEditingId(undefined);
    setEmployeeAssuranceEditingId(undefined);
    setEmployeeEditingId(null);
  };

  const openEmployeeDrawerForCreate = () => {
    setEmployeeEditingId(null);
    setEmployeeDrawerEditMode(true);
    setEmployeeDrawerTab('PROFILE');
    resetEmployeeForm();
    setEmployeeDrawerOpen(true);
  };

  const handleExportEmployeeDirectory = useCallback(async () => {
    if (typeof (api as any).exportHRMEmployeeProfiles !== 'function') return;
    try {
      const blob = await (api as any).exportHRMEmployeeProfiles({
        includeSensitive: canExportEmployeeDirectoryWithSensitive
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `employee_profiles_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showNotification(tt('hr.message.employeesExported', 'Employee list exported'), 'success');
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.employeesExportFailed', 'Failed to export employees'), 'error');
    }
  }, [canExportEmployeeDirectoryWithSensitive, showNotification, tt]);

  const openEmployeeDrawerForEdit = (row: any) => {
    const employeeId = String(row?.id || '');
    const member = members.find((m) => String(m.id) === employeeId);
    const matchedHrmEmployee = effectiveHrmEmployees.find((employee) => (
      String(employee?.id || '') === employeeId || String(employee?.userId || '') === employeeId
    ));
    const pickEmployeeField = (...values: any[]) => {
      for (const value of values) {
        if (value !== undefined && value !== null && String(value).trim() !== '') {
          return value;
        }
      }
      return '';
    };
    const editingId = String(member?.id || employeeId);
    if (!editingId) return;
    setEmployeeEditingId(editingId);
    setEmployeeForm({
      fullName: member?.name || row?.name || '',
      email: member?.email || row?.email || '',
      personalEmail: String(pickEmployeeField((member as any)?.personalEmail, row?.personalEmail, (matchedHrmEmployee as any)?.personalEmail, (matchedHrmEmployee as any)?.personal_email)),
      role: (member?.roles && member.roles.length > 0 ? member.roles[0] : (member?.role || row?.roles || LOGGED_IN_USER_ROLE_NAME)),
      roles: (Array.isArray(member?.roles) && member.roles.length > 0
        ? member.roles
        : String(member?.role || row?.roles || LOGGED_IN_USER_ROLE_NAME)
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)),
      employmentType: String(pickEmployeeField((member as any)?.employmentType, row?.employmentType, (matchedHrmEmployee as any)?.employmentType, (matchedHrmEmployee as any)?.employment_type, 'Full Time')),
      managerId: member?.managerId ? String(member.managerId) : (row?.lineManagerUserId ? String(row.lineManagerUserId) : ''),
      teamId: member?.teamId ? String(member.teamId) : '',
      employeeNo: member?.employeeNo || row?.employeeNo || '',
      employmentStatus: member?.employmentStatus || row?.employmentStatus || 'ACTIVE',
      workLocation: member?.workLocation || member?.location || row?.workLocation || row?.location || '',
      resumeFileUrl: member?.resumeFileUrl || row?.resumeFileUrl || '',
      laborContract: member?.laborContract || row?.laborContract || '',
      laborContracts: toLaborContractRows((member as any)?.laborContracts || row?.laborContracts || matchedHrmEmployee?.laborContracts),
      phone: member?.phone || row?.phone || '',
      chineseIdNumber: String(pickEmployeeField((member as any)?.chineseIdNumber, row?.chineseIdNumber, (matchedHrmEmployee as any)?.chineseIdNumber, (matchedHrmEmployee as any)?.chinese_id_number)),
      homeAddress: String(pickEmployeeField((member as any)?.homeAddress, row?.homeAddress, (matchedHrmEmployee as any)?.homeAddress, (matchedHrmEmployee as any)?.home_address)),
      registeredResidenceCity: String(pickEmployeeField((member as any)?.registeredResidenceCity, row?.registeredResidenceCity, (matchedHrmEmployee as any)?.registeredResidenceCity, (matchedHrmEmployee as any)?.registered_residence_city)),
      registeredResidenceFullAddress: String(pickEmployeeField((member as any)?.registeredResidenceFullAddress, row?.registeredResidenceFullAddress, (matchedHrmEmployee as any)?.registeredResidenceFullAddress, (matchedHrmEmployee as any)?.registered_residence_full_address)),
      nation: String(pickEmployeeField((member as any)?.nation, row?.nation, (matchedHrmEmployee as any)?.nation)),
      chineseNationality: String(pickEmployeeField((member as any)?.chineseNationality, row?.chineseNationality, (matchedHrmEmployee as any)?.chineseNationality, (matchedHrmEmployee as any)?.chinese_nationality)),
      politicsStatus: String(pickEmployeeField((member as any)?.politicsStatus, row?.politicsStatus, (matchedHrmEmployee as any)?.politicsStatus, (matchedHrmEmployee as any)?.politics_status)),
      bankCardNumber: String(pickEmployeeField((member as any)?.bankCardNumber, row?.bankCardNumber, (matchedHrmEmployee as any)?.bankCardNumber, (matchedHrmEmployee as any)?.bank_card_number)),
      bankName: String(pickEmployeeField((member as any)?.bankName, row?.bankName, (matchedHrmEmployee as any)?.bankName, (matchedHrmEmployee as any)?.bank_name)),
      socialSecurityPaymentLocation: String(pickEmployeeField((member as any)?.socialSecurityPaymentLocation, row?.socialSecurityPaymentLocation, (matchedHrmEmployee as any)?.socialSecurityPaymentLocation, (matchedHrmEmployee as any)?.social_security_payment_location)),
      socialSecurityContributionBase: String(pickEmployeeField((member as any)?.socialSecurityContributionBase, row?.socialSecurityContributionBase, (matchedHrmEmployee as any)?.socialSecurityContributionBase, (matchedHrmEmployee as any)?.social_security_contribution_base)),
      universityName: String(
        pickEmployeeField(
          (member as any)?.universityName,
          row?.universityName,
          (matchedHrmEmployee as any)?.universityName,
          (matchedHrmEmployee as any)?.university_name
        )
      ),
      major: String(
        pickEmployeeField((member as any)?.major, row?.major, (matchedHrmEmployee as any)?.major)
      ),
      educationLevel: String(
        pickEmployeeField(
          (member as any)?.educationLevel,
          row?.educationLevel,
          (matchedHrmEmployee as any)?.educationLevel,
          (matchedHrmEmployee as any)?.education_level
        )
      ),
      enrollmentDate: String(
        pickEmployeeField(
          (member as any)?.enrollmentDate,
          row?.enrollmentDate,
          (matchedHrmEmployee as any)?.enrollmentDate,
          (matchedHrmEmployee as any)?.enrollment_date
        )
      ),
      graduationDate: String(
        pickEmployeeField(
          (member as any)?.graduationDate,
          row?.graduationDate,
          (matchedHrmEmployee as any)?.graduationDate,
          (matchedHrmEmployee as any)?.graduation_date
        )
      ),
      isFullTime:
        (matchedHrmEmployee as any)?.isFullTime === true ||
        (member as any)?.isFullTime === true ||
        row?.isFullTime === true
          ? 'true'
          : (matchedHrmEmployee as any)?.isFullTime === false ||
              (member as any)?.isFullTime === false ||
              row?.isFullTime === false
            ? 'false'
            : '',
      campusPositionsHonors: String(
        pickEmployeeField(
          (member as any)?.campusPositionsHonors,
          row?.campusPositionsHonors,
          (matchedHrmEmployee as any)?.campusPositionsHonors,
          (matchedHrmEmployee as any)?.campus_positions_honors
        )
      ),
      emergencyContactName: String(
        pickEmployeeField(
          (member as any)?.emergencyContactName,
          row?.emergencyContactName,
          (matchedHrmEmployee as any)?.emergencyContactName,
          (matchedHrmEmployee as any)?.emergency_contact_name
        )
      ),
      emergencyContactRelationship: String(
        pickEmployeeField(
          (member as any)?.emergencyContactRelationship,
          row?.emergencyContactRelationship,
          (matchedHrmEmployee as any)?.emergencyContactRelationship,
          (matchedHrmEmployee as any)?.emergency_contact_relationship
        )
      ),
      emergencyContactPhone: String(
        pickEmployeeField(
          (member as any)?.emergencyContactPhone,
          row?.emergencyContactPhone,
          (matchedHrmEmployee as any)?.emergencyContactPhone,
          (matchedHrmEmployee as any)?.emergency_contact_phone
        )
      ),
      emergencyContactAddress: String(
        pickEmployeeField(
          (member as any)?.emergencyContactAddress,
          row?.emergencyContactAddress,
          (matchedHrmEmployee as any)?.emergencyContactAddress,
          (matchedHrmEmployee as any)?.emergency_contact_address
        )
      ),
      birthDate: member?.birthDate || row?.birthDate || '',
      joinDate: member?.joinDate || row?.joinDate || '',
      probationEndDate: member?.probationEndDate || row?.probationEndDate || '',
      firstWorkingDate: member?.firstWorkingDate || row?.firstWorkingDate || '',
      lastWorkingDay: member?.lastWorkingDay || row?.lastWorkingDay || '',
      gender: member?.gender || row?.gender || '',
      oneChild: Boolean(member?.oneChild ?? row?.oneChild)
    });
    setEmployeeDrawerEditMode(false);
    setEmployeeDrawerTab('PROFILE');
    setEmployeeDrawerOpen(true);
  };

  const handleSaveSalary = async () => {
    try {
      setSaving(true);
      const baseSalary = Number(salaryForm.baseSalary || 0);
      const bonus = Number(salaryForm.bonus || 0);
      const allowance = Number(salaryForm.allowance || 0);
      const otherDeduction = Number(salaryForm.otherDeduction || 0);
      const fixedSalary = baseSalary + bonus;
      const payableSalary = fixedSalary - otherDeduction + allowance;
      const pension = Number(salaryForm.pension || 0);
      const medical = Number(salaryForm.medical || 0);
      const unemployment = Number(salaryForm.unemployment || 0);
      const housingFund = Number((Number(salaryForm.houseFundingBase || 0) * 0.12 * 2).toFixed(2));
      const preTaxSalary = payableSalary - pension - medical - unemployment - housingFund;
      const personalTax = Number(salaryForm.personalTax || 0);
      const actualSalary = preTaxSalary - personalTax;
      const payload = {
        ...salaryForm,
        employeeId: Number(salaryForm.employeeId),
        baseSalary,
        bonus,
        allowance,
        otherDeduction,
        fixedSalary,
        payableSalary,
        pension,
        medical,
        unemployment,
        housingFund,
        preTaxSalary,
        personalTax,
        actualSalary
      };
      if (salaryEditingId) {
        await api.updateHRSalary(salaryEditingId, payload);
        reportUsage('HR', 'edit');
      } else {
        await api.createHRSalary({
          ...payload
        });
        reportUsage('HR', 'create');
      }
      showNotification(tt('hr.message.savedSuccess', 'Saved successfully'), 'success');
      closeDrawers();
      await loadData({ force: true, module: 'SALARY', salaryTab: 'RECORDS', includeCore: false });
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.saveFailed', 'Save failed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSalary = async () => {
    if (!salaryEditingId) return;
    setSalaryDeleteConfirmOpen(true);
  };

  const confirmDeleteSalary = async () => {
    if (!salaryEditingId) return;
    try {
      setSaving(true);
      await (api as any).deleteHRSalary(salaryEditingId);
      showNotification(tt('hr.message.deletedSuccess', 'Deleted successfully'), 'success');
      setSalaryDeleteConfirmOpen(false);
      closeDrawers();
      await loadData({ force: true, module: 'SALARY', salaryTab: 'RECORDS', includeCore: false });
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.saveFailed', 'Save failed'), 'error');
    } finally {
      setSaving(false);
    }
  };


  const submitEmployeeProfile = async () => {
    if (!isHrmAdmin || typeof (api as any).createHRMEmployee !== 'function') return;
    const fullNameValue = String(employeeForm.fullName || '').trim();
    const emailValue = String(employeeForm.email || '').trim().toLowerCase();
    if (!fullNameValue || !emailValue) {
      showNotification(tt('hr.message.employeeNameAndEmailRequired', 'Full name and email are required'), 'warning');
      return;
    }
    try {
      setEmployeeSaving(true);
      let selectedMember = members.find((member) => String(member.email || '').trim().toLowerCase() === emailValue);
      const selectedRoles = (
        Array.isArray(employeeForm.roles) && employeeForm.roles.length > 0
          ? employeeForm.roles
          : [String(employeeForm.role || '').trim() || LOGGED_IN_USER_ROLE_NAME]
      )
        .map((item) => String(item || '').trim())
        .filter(Boolean);
      const selectedRole = selectedRoles[0] || LOGGED_IN_USER_ROLE_NAME;

      if (!selectedMember && typeof (api as any).createMember === 'function') {
        const created = await (api as any).createMember({
          name: fullNameValue,
          email: emailValue,
          role: selectedRole,
          roles: selectedRoles,
          managerId: employeeForm.managerId || undefined,
          teamId: employeeForm.teamId || undefined,
          lineManagerUserId: employeeForm.managerId || undefined,
          phone: employeeForm.phone || undefined,
          location: employeeForm.workLocation || undefined,
          birthDate: employeeForm.birthDate || undefined,
          resumeFileUrl: employeeForm.resumeFileUrl || undefined,
          laborContract: employeeForm.laborContract || undefined,
          gender: employeeForm.gender || undefined,
          oneChild: !!employeeForm.oneChild
        });
        const createdMemberId = created?.id ? String(created.id) : '';
        if (createdMemberId) {
          selectedMember = {
            id: createdMemberId,
            name: created?.name || fullNameValue,
            email: created?.email || emailValue,
            teamId: created?.teamId ? String(created.teamId) : undefined
          } as any;
        }
      }

      const userIdValue = Number(selectedMember?.id || 0);
      if (!userIdValue) {
        showNotification(tt('hr.message.employeeUserNotFoundByEmail', 'No user found for this email. Please create the member first.'), 'warning');
        return;
      }

      const targetId = String(employeeEditingId || userIdValue);
      const employeeNoValue = String(employeeForm.employeeNo || '').trim() || `EMP-${userIdValue}`;
      const profilePayload = {
        teamId: employeeForm.teamId ? Number(employeeForm.teamId) : (selectedMember?.teamId ? Number(selectedMember.teamId) : undefined),
        employeeNo: employeeNoValue,
        employmentStatus: employeeForm.employmentStatus || 'ACTIVE',
        lineManagerUserId: employeeForm.managerId || undefined,
        workLocation: employeeForm.workLocation || undefined,
        phone: employeeForm.phone || undefined,
        personalEmail: employeeForm.personalEmail || undefined,
        employmentType: employeeForm.employmentType || undefined,
        birthDate: employeeForm.birthDate || undefined,
        joinDate: employeeForm.joinDate || undefined,
        probationEndDate: employeeForm.probationEndDate || undefined,
        firstWorkingDate: employeeForm.firstWorkingDate || undefined,
        lastWorkingDay: employeeForm.lastWorkingDay || undefined,
        gender: employeeForm.gender || undefined,
        oneChild: !!employeeForm.oneChild,
        laborContract: employeeForm.laborContract || undefined,
        chineseIdNumber: employeeForm.chineseIdNumber || undefined,
        homeAddress: employeeForm.homeAddress || undefined,
        registeredResidenceCity: employeeForm.registeredResidenceCity || undefined,
        registeredResidenceFullAddress: employeeForm.registeredResidenceFullAddress || undefined,
        nation: employeeForm.nation || undefined,
        chineseNationality: employeeForm.chineseNationality || undefined,
        politicsStatus: employeeForm.politicsStatus || undefined,
        bankCardNumber: employeeForm.bankCardNumber || undefined,
        bankName: employeeForm.bankName || undefined,
        socialSecurityPaymentLocation: employeeForm.socialSecurityPaymentLocation || undefined,
        socialSecurityContributionBase: employeeForm.socialSecurityContributionBase || undefined,
        universityName: employeeForm.universityName || undefined,
        major: employeeForm.major || undefined,
        educationLevel: employeeForm.educationLevel || undefined,
        enrollmentDate: employeeForm.enrollmentDate || undefined,
        graduationDate: employeeForm.graduationDate || undefined,
        isFullTime: employeeForm.isFullTime === '' ? undefined : employeeForm.isFullTime === 'true',
        campusPositionsHonors: employeeForm.campusPositionsHonors || undefined,
        emergencyContactName: employeeForm.emergencyContactName || undefined,
        emergencyContactRelationship: employeeForm.emergencyContactRelationship || undefined,
        emergencyContactPhone: employeeForm.emergencyContactPhone || undefined,
        emergencyContactAddress: employeeForm.emergencyContactAddress || undefined,
        laborContracts: employeeForm.laborContracts
          .map((item) => ({
            signedDate: String(item.signedDate || '').trim() || undefined,
            startDate: String(item.startDate || '').trim() || undefined,
            endDate: String(item.endDate || '').trim() || undefined,
            expirationReminderDays: String(item.expirationReminderDays || '').trim() || undefined,
            description: String(item.description || '').trim() || undefined,
            contractFileUrl: String(item.contractFileUrl || '').trim() || undefined
          }))
          .filter((item) => item.signedDate || item.startDate || item.endDate || item.expirationReminderDays || item.description || item.contractFileUrl)
      };

      if (employeeEditingId) {
        if (typeof (api as any).updateMember === 'function') {
          await (api as any).updateMember({
            id: targetId,
            name: fullNameValue,
            email: emailValue,
            role: selectedRole,
            roles: selectedRoles,
            managerId: employeeForm.managerId || undefined,
            teamId: employeeForm.teamId || undefined,
            lineManagerUserId: employeeForm.managerId || undefined,
            phone: employeeForm.phone || undefined,
            personalEmail: employeeForm.personalEmail || undefined,
            employmentType: employeeForm.employmentType || undefined,
            location: employeeForm.workLocation || undefined,
            employeeNo: employeeNoValue,
            employmentStatus: employeeForm.employmentStatus || undefined,
            birthDate: employeeForm.birthDate || undefined,
            joinDate: employeeForm.joinDate || undefined,
            probationEndDate: employeeForm.probationEndDate || undefined,
            firstWorkingDate: employeeForm.firstWorkingDate || undefined,
            lastWorkingDay: employeeForm.lastWorkingDay || undefined,
            resumeFileUrl: employeeForm.resumeFileUrl || undefined,
            laborContract: employeeForm.laborContract || undefined,
            chineseIdNumber: employeeForm.chineseIdNumber || undefined,
            homeAddress: employeeForm.homeAddress || undefined,
            registeredResidenceCity: employeeForm.registeredResidenceCity || undefined,
            registeredResidenceFullAddress: employeeForm.registeredResidenceFullAddress || undefined,
            nation: employeeForm.nation || undefined,
            chineseNationality: employeeForm.chineseNationality || undefined,
            politicsStatus: employeeForm.politicsStatus || undefined,
            bankCardNumber: employeeForm.bankCardNumber || undefined,
            bankName: employeeForm.bankName || undefined,
            socialSecurityPaymentLocation: employeeForm.socialSecurityPaymentLocation || undefined,
            socialSecurityContributionBase: employeeForm.socialSecurityContributionBase || undefined,
            universityName: employeeForm.universityName || undefined,
            major: employeeForm.major || undefined,
            educationLevel: employeeForm.educationLevel || undefined,
            enrollmentDate: employeeForm.enrollmentDate || undefined,
            graduationDate: employeeForm.graduationDate || undefined,
            isFullTime: employeeForm.isFullTime === '' ? undefined : employeeForm.isFullTime === 'true',
            campusPositionsHonors: employeeForm.campusPositionsHonors || undefined,
            emergencyContactName: employeeForm.emergencyContactName || undefined,
            emergencyContactRelationship: employeeForm.emergencyContactRelationship || undefined,
            emergencyContactPhone: employeeForm.emergencyContactPhone || undefined,
            emergencyContactAddress: employeeForm.emergencyContactAddress || undefined,
            gender: employeeForm.gender || undefined,
            oneChild: !!employeeForm.oneChild
          });
        }
        if (typeof (api as any).updateHRMEmployee === 'function') {
          await (api as any).updateHRMEmployee(targetId, profilePayload);
        }
        reportUsage('HR', 'edit');
        showNotification(tt('hr.message.employeeProfileUpdated', 'Employee updated successfully'), 'success');
      } else {
        await (api as any).createHRMEmployee({
          userId: userIdValue,
          ...profilePayload
        });
        reportUsage('HR', 'create');
        showNotification(tt('hr.message.employeeProfileCreated', 'Employee added successfully'), 'success');
      }

      setEmployeeDrawerOpen(false);
      setEmployeeEditingId(null);
      setEmployeeDrawerEditMode(false);
      resetEmployeeForm();
      await loadData({ force: true, module: 'PEOPLE', includeCore: true });
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.createEmployeeProfileFailed', 'Failed to create employee profile'), 'error');
    } finally {
      setEmployeeSaving(false);
    }
  };

  const openResumeUploadDrawer = () => {
    if (!employeeDrawerEditMode) return;
    setEmployeeUploadTarget({ type: 'RESUME' });
    setEmployeeUploadFile(null);
    setEmployeeUploadDrawerOpen(true);
  };

  const openLaborContractDrawer = (contractId: string) => {
    if (!employeeDrawerEditMode) return;
    const existing = employeeForm.laborContracts.find((item) => item.id === contractId);
    setEmployeeUploadTarget({ type: 'LABOR_CONTRACT', contractId });
    setEmployeeUploadLaborDraft({
      contractId,
      signedDate: String(existing?.signedDate || ''),
      startDate: String(existing?.startDate || ''),
      endDate: String(existing?.endDate || ''),
      expirationReminderDays: String(existing?.expirationReminderDays || ''),
      description: String(existing?.description || ''),
      contractFileUrl: String(existing?.contractFileUrl || '')
    });
    setEmployeeUploadFile(null);
    setEmployeeUploadDrawerOpen(true);
  };

  const openLaborContractCreateDrawer = () => {
    if (!employeeDrawerEditMode) return;
    const contractId = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setEmployeeUploadTarget({ type: 'LABOR_CONTRACT', contractId });
    setEmployeeUploadLaborDraft({
      contractId,
      signedDate: '',
      startDate: '',
      endDate: '',
      expirationReminderDays: '',
      description: '',
      contractFileUrl: ''
    });
    setEmployeeUploadFile(null);
    setEmployeeUploadDrawerOpen(true);
  };

  const closeEmployeeUploadDrawer = () => {
    setEmployeeUploadDrawerOpen(false);
    setEmployeeUploadTarget(null);
    setEmployeeUploadFile(null);
    setEmployeeUploadLaborDraft({
      contractId: '',
      signedDate: '',
      startDate: '',
      endDate: '',
      expirationReminderDays: '',
      description: '',
      contractFileUrl: ''
    });
  };

  const requestDeleteLaborContract = () => {
    if (!user?.email) {
      showNotification(tt('common.userEmailNotFound', 'User email not found'), 'error');
      return;
    }
    const contractId = String(employeeUploadTarget?.contractId || employeeUploadLaborDraft.contractId || '').trim();
    if (!contractId) {
      showNotification(tt('hr.message.invalidLaborContract', 'Invalid labor contract'), 'error');
      return;
    }
    setPendingDeleteLaborContractId(contractId);
    setEmployeeContractDeleteVerifyOpen(true);
  };

  const handleSendLaborContractDeleteCode = async () => {
    if (!user?.email || !pendingDeleteLaborContractId) {
      throw new Error(tt('hr.message.invalidLaborContract', 'Invalid labor contract'));
    }
    await api.sendActionCode(user.email, `员工劳动合同删除 / Employee Labor Contract Deletion: ${pendingDeleteLaborContractId}`);
    showNotification(tt('common.verification.codeSentToEmail', 'Verification code sent to your email'), 'success');
  };

  const handleVerifyAndDeleteLaborContract = async (code: string) => {
    if (!user?.email || !pendingDeleteLaborContractId) {
      throw new Error(tt('hr.message.invalidLaborContract', 'Invalid labor contract'));
    }
    await api.verifyActionCode(user.email, code.trim());
    removeLaborContractRow(pendingDeleteLaborContractId);
    showNotification(tt('hr.message.deletedSuccess', 'Deleted successfully'), 'success');
    setEmployeeContractDeleteVerifyOpen(false);
    setPendingDeleteLaborContractId(null);
    closeEmployeeUploadDrawer();
  };

  const submitEmployeeUpload = async () => {
    if (!employeeUploadTarget) return;
    const file = employeeUploadFile;
    try {
      if (employeeUploadTarget.type === 'RESUME') {
        if (!file) return;
        setEmployeeResumeUploading(true);
        const uploadResponse = await api.uploadFile(file, 'employee-resumes');
        const url = String(uploadResponse?.filePath || uploadResponse?.ossUrl || uploadResponse?.url || '').trim();
        if (!url) throw new Error(tt('hr.message.resumeUploadReturnedEmptyUrl', 'Resume upload returned empty URL'));
        const resumeFileValue = JSON.stringify({
          filePath: url,
          originalFileName: file.name,
          encrypted: false
        });
        setEmployeeForm((prev) => ({ ...prev, resumeFileUrl: resumeFileValue }));
        showNotification(tt('hr.message.resumeUploaded', 'Resume uploaded successfully'), 'success');
      } else {
        const contractId = String(employeeUploadTarget.contractId || '').trim();
        if (!contractId) throw new Error(tt('hr.message.laborContractTargetRequired', 'Labor contract target is required'));
        let nextContractFileUrl = String(employeeUploadLaborDraft.contractFileUrl || '');
        setEmployeeLaborContractUploadingId(contractId);
        if (file) {
          const uploadResult = await uploadEncryptedFile(file, 'employees/contracts');
          const contractFileValue = JSON.stringify({
            filePath: String(uploadResult?.filePath || uploadResult?.ossUrl || uploadResult?.url || '').trim(),
            originalFileName: uploadResult?.originalFileName || file.name,
            encrypted: true
          });
          const parsed = JSON.parse(contractFileValue);
          if (!parsed?.filePath) throw new Error(tt('hr.message.laborContractUploadReturnedEmptyUrl', 'Labor contract upload returned empty URL'));
          nextContractFileUrl = contractFileValue;
        }
        updateLaborContractRow(contractId, {
          signedDate: employeeUploadLaborDraft.signedDate,
          startDate: employeeUploadLaborDraft.startDate,
          endDate: employeeUploadLaborDraft.endDate,
          expirationReminderDays: employeeUploadLaborDraft.expirationReminderDays,
          description: employeeUploadLaborDraft.description,
          contractFileUrl: nextContractFileUrl
        });
        if (!employeeForm.laborContracts.some((item) => item.id === contractId)) {
          setEmployeeForm((prev) => ({
            ...prev,
            laborContracts: [
              ...prev.laborContracts,
              {
                id: contractId,
                signedDate: employeeUploadLaborDraft.signedDate,
                startDate: employeeUploadLaborDraft.startDate,
                endDate: employeeUploadLaborDraft.endDate,
                expirationReminderDays: employeeUploadLaborDraft.expirationReminderDays,
                description: employeeUploadLaborDraft.description,
                contractFileUrl: nextContractFileUrl
              }
            ]
          }));
        }
        showNotification(tt('hr.message.savedSuccess', 'Saved successfully'), 'success');
      }
      closeEmployeeUploadDrawer();
    } catch (error: any) {
      if (employeeUploadTarget.type === 'RESUME') {
        showNotification(error?.message || tt('hr.message.resumeUploadFailed', 'Failed to upload resume'), 'error');
      } else {
        showNotification(error?.message || tt('hr.message.laborContractUploadFailed', 'Failed to upload labor contract'), 'error');
      }
    } finally {
      setEmployeeResumeUploading(false);
      setEmployeeLaborContractUploadingId(null);
    }
  };

  const handlePreviewEmployeeFile = async (fileData: any, title: string) => {
    if (!fileData) return;
    if (previewUrlState && previewUrlState.startsWith('blob:')) {
      revokeObjectURL(previewUrlState);
    }

    if (isEncryptedFile(fileData)) {
      showNotification(tt('customer.contract.decryptingDownload', 'Decrypting file for download...'), 'info');
      try {
        const blobUrl = await fetchAndDecryptFile(fileData, 'application/pdf');
        setPreviewUrlState(blobUrl);
        setPreviewTitleState(title);
        setShowPdfPreviewState(true);
      } catch (error) {
        console.error('Failed to decrypt employee file for preview', error);
        showNotification(tt('customer.contract.decryptDownloadFailed', 'Failed to decrypt and download file'), 'error');
      }
      return;
    }

    const filePath = getFilePath(fileData);
    const proxyUrl = getOssProxyUrl(filePath);
    if (isPdfFile(fileData)) {
      setPreviewUrlState(proxyUrl);
      setPreviewTitleState(title);
      setShowPdfPreviewState(true);
    } else {
      window.open(proxyUrl, '_blank');
    }
  };

  const filteredSalaryData = useMemo(() => {
    const q = salarySearch.trim().toLowerCase();
    if (!q) return salaryData;
    return salaryData.filter((item) => [
      item.employeeName,
      item.employeeId,
      item.effectiveDate,
      item.currency,
      item.baseSalary,
      item.bonus,
      item.totalComp
    ].some((value) => String(value || '').toLowerCase().includes(q)));
  }, [salaryData, salarySearch]);

  const maskedSalaryData = useMemo(() => {
    return filteredSalaryData.map((item) => {
      const employeeId = Number(item.employeeId || 0);
      const isSelf = employeeId > 0 && employeeId === userId;
      if (isHrRole || isSelf) return item;
      return {
        ...item,
        baseSalary: '***',
        bonus: '***',
        allowance: '***',
        totalComp: '***'
      };
    });
  }, [filteredSalaryData, isHrRole, userId]);

  const salaryTableRows = useMemo(() => buildSalaryTableRows(maskedSalaryData, members), [maskedSalaryData, members]);
  const salaryBaseRows = useMemo(() => {
    const byEmployee = new Map<string, any>();
    (Array.isArray(salaryBaseData) ? salaryBaseData : []).forEach((row: any) => {
      const normalized = {
        ...row,
        basicSalary: row?.baseSalary ?? row?.basicSalary ?? 0,
        performanceSalary: row?.bonus ?? row?.performanceSalary ?? 0,
        allowance: row?.allowance ?? 0,
        houseFundingBase: row?.houseFundingBase ?? row?.house_funding_base ?? 0,
        pension: row?.pension ?? 0,
        medical: row?.medical ?? 0,
        unemployment: row?.unemployment ?? 0,
        allowanceDescription: row?.allowanceDescription ?? row?.allowance_description ?? ''
      };
      const key = String(row.employeeId || row.employeeName || row.id || '');
      if (!key) return;
      const existing = byEmployee.get(key);
      if (!existing) {
        byEmployee.set(key, normalized);
        return;
      }
      const currentDate = String(normalized.effectiveDate || '');
      const existingDate = String(existing.effectiveDate || '');
      if (currentDate > existingDate) {
        byEmployee.set(key, normalized);
      }
    });
    return Array.from(byEmployee.values()).sort((a, b) => (
      String(a.employeeName || '').localeCompare(String(b.employeeName || ''))
    ));
  }, [salaryBaseData]);
  const assuranceRows = useMemo(() => {
    const list = Array.isArray(employeeAssuranceData) ? employeeAssuranceData : [];
    if (list.length === 0) return [];
    const latest = [...list].sort((a: any, b: any) => (
      String(b?.effectiveDate || b?.createdAt || '').localeCompare(String(a?.effectiveDate || a?.createdAt || ''))
    ))[0];
    return [{
      ...latest,
      employeeName: tt('hr.assurance.appliesAllEmployees', 'All Employees'),
      pension: latest?.pension ?? 0,
      medical: latest?.medical ?? 0,
      unemployment: latest?.unemployment ?? 0
    }];
  }, [employeeAssuranceData, t]);
  const globalAssurance = useMemo(() => {
    const list = Array.isArray(employeeAssuranceData) ? employeeAssuranceData : [];
    if (list.length === 0) return null;
    return [...list].sort((a: any, b: any) => (
      String(b?.createdAt || b?.updatedAt || '').localeCompare(String(a?.createdAt || a?.updatedAt || ''))
    ))[0];
  }, [employeeAssuranceData]);
  const salaryBaseByEmployeeId = useMemo(() => {
    const map = new Map<string, any>();
    salaryBaseRows.forEach((row) => {
      const key = String(row?.employeeId || '').trim();
      if (key) map.set(key, row);
    });
    return map;
  }, [salaryBaseRows]);
  const salaryRecordAutofillEmployeeRef = useRef<string>('');

  const handleSaveSalaryBase = async () => {
    try {
      setSaving(true);
      const assurancePension = Number(globalAssurance?.pension ?? salaryForm.pension ?? 0);
      const assuranceMedical = Number(globalAssurance?.medical ?? salaryForm.medical ?? 0);
      const assuranceUnemployment = Number(globalAssurance?.unemployment ?? salaryForm.unemployment ?? 0);
      const payload = {
        id: salaryForm.id,
        employeeId: Number(salaryForm.employeeId),
        effectiveDate: salaryForm.effectiveDate,
        baseSalary: Number(salaryForm.baseSalary || 0),
        bonus: Number(salaryForm.bonus || 0),
        allowance: Number(salaryForm.allowance || 0),
        allowanceDescription: String(salaryForm.allowanceDescription || ''),
        houseFundingBase: Number(salaryForm.houseFundingBase || 0),
        pension: assurancePension,
        medical: assuranceMedical,
        unemployment: assuranceUnemployment
      };
      if (!payload.employeeId) throw new Error(tt('hr.validation.employeeRequired', 'Employee is required'));
      if (!payload.effectiveDate) throw new Error(tt('hr.validation.effectiveDateRequired', 'Effective date is required'));

      if (salaryEditingId) {
        await (api as any).updateHRSalaryBase(salaryEditingId, payload);
        reportUsage('HR', 'edit');
      } else {
        await (api as any).createHRSalaryBase(payload);
        reportUsage('HR', 'create');
      }

      showNotification(tt('hr.message.savedSuccess', 'Saved successfully'), 'success');
      closeDrawers();
      await loadData({ force: true, module: 'SALARY', salaryTab: 'SALARY_BASE', includeCore: false });
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.saveFailed', 'Save failed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEmployeeAssurance = async () => {
    try {
      setSaving(true);
      const payload = {
        id: salaryForm.id,
        pension: Number(salaryForm.pension || 0),
        medical: Number(salaryForm.medical || 0),
        unemployment: Number(salaryForm.unemployment || 0)
      };

      if (employeeAssuranceEditingId) {
        await (api as any).updateHREmployeeAssurance(employeeAssuranceEditingId, payload);
        reportUsage('HR', 'edit');
      } else {
        await (api as any).createHREmployeeAssurance(payload);
        reportUsage('HR', 'create');
      }

      showNotification(tt('hr.message.savedSuccess', 'Saved successfully'), 'success');
      closeDrawers();
      await loadData({ force: true, module: 'SALARY', salaryTab: 'ASSURANCE', includeCore: false });
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.saveFailed', 'Save failed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!salaryBaseDrawerOpen) return;
    if (!globalAssurance) return;
    setSalaryForm((prev) => ({
      ...prev,
      pension: String(globalAssurance.pension ?? prev.pension ?? ''),
      medical: String(globalAssurance.medical ?? prev.medical ?? ''),
      unemployment: String(globalAssurance.unemployment ?? prev.unemployment ?? '')
    }));
  }, [salaryBaseDrawerOpen, globalAssurance]);

  useEffect(() => {
    if (!salaryDrawerOpen) {
      salaryRecordAutofillEmployeeRef.current = '';
      return;
    }
    const employeeId = String(salaryForm.employeeId || '').trim();
    if (!employeeId) return;
    if (salaryRecordAutofillEmployeeRef.current === employeeId) return;
    salaryRecordAutofillEmployeeRef.current = employeeId;

    const base = salaryBaseByEmployeeId.get(employeeId);
    if (!base) return;

    const asText = (value: any, fallback = '') => {
      if (value === undefined || value === null || value === '') return fallback;
      return String(value);
    };

    setSalaryForm((prev) => ({
      ...prev,
      baseSalary: asText(base.baseSalary, prev.baseSalary),
      bonus: asText(base.bonus, prev.bonus),
      allowance: asText(base.allowance, prev.allowance),
      pension: asText(base.pension, prev.pension),
      medical: asText(base.medical, prev.medical),
      unemployment: asText(base.unemployment, prev.unemployment),
      houseFundingBase: asText(base.houseFundingBase, prev.houseFundingBase),
      housingFund: String((Number(base.houseFundingBase || 0) * 0.12 * 2).toFixed(2))
    }));
  }, [salaryDrawerOpen, salaryEditingId, salaryForm.employeeId, salaryBaseByEmployeeId]);

  const renderEmployeeCell = (item: any) => {
    const employeeId = String(item?.employeeId || '').trim();
    const member = members.find((m) => String(m.id) === employeeId);
    const displayName = item?.employeeName || member?.name || item?.employeeId || '-';
    const empUrl = getPrivateAvatarProxyUrl(member?.avatarUrl);
    const empInitials = String(displayName).slice(0, 2).toUpperCase();
    return (
      <div className="flex items-center gap-2">
        {empUrl && empUrl.length > 10 ? (
          <img src={empUrl} alt={String(displayName)} className="w-6 h-6 rounded-full object-cover border border-gray-100 shrink-0" />
        ) : (
          <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0">
            {empInitials}
          </div>
        )}
        <span>{displayName}</span>
      </div>
    );
  };

  const filteredSickLeaveRecords = useMemo(() => {
    const rawKeyword = leaveSection === 'sick' ? leavePolicySearch : sickLeaveSearch;
    const kw = rawKeyword.trim().toLowerCase();
    if (!kw) return sickLeaveRecords;
    return sickLeaveRecords.filter((r) => {
      const name = String(r?.employeeName || '').toLowerCase();
      const type = String(r?.leaveType || '').toLowerCase();
      const status = String(r?.status || '').toLowerCase();
      const id = String(r?.id || '').toLowerCase();
      return name.includes(kw) || type.includes(kw) || status.includes(kw) || id.includes(kw);
    });
  }, [leavePolicySearch, leaveSection, sickLeaveRecords, sickLeaveSearch]);

  const filteredLeaveRequestHistoryRows = useMemo(() => {
    const kw = leavePolicySearch.trim().toLowerCase();
    if (!kw) return leaveRequestHistoryRows;
    return leaveRequestHistoryRows.filter((row) => {
      const employee = String(row?.user?.name || row?.user?.email || row?.user_id || '').toLowerCase();
      const leaveType = String(row?.leave_type?.name || row?.leave_type_id || '').toLowerCase();
      const status = String(row?.status || '').toLowerCase();
      const reason = String(row?.reason || '').toLowerCase();
      const period = `${String(row?.start_time || '').slice(0, 10)} ${String(row?.end_time || '').slice(0, 10)}`.toLowerCase();
      const createdAt = String(row?.created_at || '').toLowerCase();
      const id = String(row?.id || '').toLowerCase();
      return (
        employee.includes(kw)
        || leaveType.includes(kw)
        || status.includes(kw)
        || reason.includes(kw)
        || period.includes(kw)
        || createdAt.includes(kw)
        || id.includes(kw)
      );
    });
  }, [leaveRequestHistoryRows, leavePolicySearch]);

  const searchedTeamBalanceMatrixRows = useMemo(() => {
    const kw = leavePolicySearch.trim().toLowerCase();
    if (!kw) return filteredTeamBalanceMatrixRows;
    return filteredTeamBalanceMatrixRows.filter((row) => {
      const employee = String(row.employeeDisplayName || '').toLowerCase();
      const userIdText = String(row.userId || '').toLowerCase();
      const leaveTypesText = Object.keys(row.byLeaveType || {}).join(' ').toLowerCase();
      return employee.includes(kw) || userIdText.includes(kw) || leaveTypesText.includes(kw);
    });
  }, [filteredTeamBalanceMatrixRows, leavePolicySearch]);

  const openSickLeaveDrawer = () => {
    setSickLeaveForm({
      employeeId: isHrRole ? '' : userId,
      leaveType: 'Sick Leave',
      startDate: '',
      endDate: '',
      reason: ''
    });
    setSickLeaveDrawerOpen(true);
  };

  const closeSickLeaveDrawer = () => setSickLeaveDrawerOpen(false);

  const handleSaveSickLeave = async () => {
    const startDate = sickLeaveForm.startDate.trim();
    const endDate = sickLeaveForm.endDate.trim();
    if (!startDate || !endDate) {
      showNotification(tt('hr.sickLeave.validation.dates', 'Start and end dates are required.'), 'error');
      return;
    }
    const employeeId = Number(isHrRole ? sickLeaveForm.employeeId : userId);
    if (!employeeId) {
      showNotification(tt('hr.sickLeave.validation.employee', 'Select an employee.'), 'error');
      return;
    }
    setSickLeaveSaving(true);
    try {
      await api.createHRSickLeave({
        employeeId,
        leaveType: sickLeaveForm.leaveType.trim() || 'Sick Leave',
        startDate,
        endDate,
        reason: sickLeaveForm.reason.trim()
      });
      showNotification(tt('hr.sickLeave.createSuccess', 'Sick leave request submitted.'), 'success');
      setSickLeaveDrawerOpen(false);
      dataLoadedRef.current.sickLeave = false;
      await fetchSickLeaveRecords(true);
    } catch (e: any) {
      showNotification(e?.message || tt('hr.message.saveFailed', 'Save failed'), 'error');
    } finally {
      setSickLeaveSaving(false);
    }
  };

  const handleDownloadSalaryPdf = async (event: React.MouseEvent, row: any) => {
    event.stopPropagation();
    const salaryId = String(row?.id || '');
    if (!salaryId) {
      showNotification(tt('hr.salary.pdf.invalidRecord', 'Invalid salary record.'), 'warning');
      return;
    }
    try {
      setSalaryPdfDownloadingId(salaryId);
      const blob = await (api as any).downloadHRSalaryPdf(salaryId);
      const downloadUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const payPeriod = formatYearMonthCell(row?.effectiveDate);
      anchor.href = downloadUrl;
      anchor.download = `Salary-Slip-${row?.employeeName || row?.employeeId || salaryId}-${payPeriod}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(downloadUrl);
      showNotification(tt('hr.salary.pdf.downloaded', 'Salary PDF downloaded successfully.'), 'success');
    } catch (error: any) {
      showNotification(error?.message || tt('hr.salary.pdf.downloadFailed', 'Failed to download salary PDF.'), 'error');
    } finally {
      setSalaryPdfDownloadingId(null);
    }
  };

  const handleOpenBatchSalaryModal = async () => {
    await loadData({ module: 'SALARY', salaryTab: 'SALARY_BASE', includeCore: false });
    await loadData({ module: 'SALARY', salaryTab: 'ASSURANCE', includeCore: false });
    openBatchSalaryModal();
  };

  const handleBootstrapLeaveTypes = useCallback(async () => {
    try {
      await api.leave.bootstrapDefaultLeaveTypes();
      setLeaveTypeReloadKey((k) => k + 1);
      showNotification(tt('hr.leave.types.bootstrap.success', 'Default leave types have been initialized.'), 'success');
    } catch (error: any) {
      showNotification(error?.message || tt('hr.leave.types.error.bootstrapFailed', 'Failed to initialize default leave types.'), 'error');
    }
  }, [showNotification, tt]);

  const leaveHeaderActions = useMemo(() => {
    const searchBox = (
      <div className="flex-1 md:w-72 w-full">
        <ComboBox
          value={leavePolicySearch}
          onChange={setLeavePolicySearch}
          options={[]}
          allowCustom
          placeholder={tt('hr.leave.toolbar.searchPlaceholder', 'Search leave records')}
        />
      </div>
    );

    if (leaveSection === 'types') {
      return (
        <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">
          {searchBox}
          <CardListActionButton
            onClick={() => void handleBootstrapLeaveTypes()}
            icon={<Plus size={18} />}
            label={tt('hr.leave.types.bootstrap.idle', 'Initialize default leave types')}
            variant="primary"
            className="bg-indigo-600 hover:bg-indigo-700"
          />
        </div>
      );
    }
    if (leaveSection === 'sick') {
      return (
        <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">
          {searchBox}
          <CardListActionButton
            onClick={openSickLeaveDrawer}
            icon={<Plus size={18} />}
            label={tt('hr.sickLeave.newRequest', 'New Leave Request')}
            variant="primary"
            className="bg-indigo-600 hover:bg-indigo-700"
          />
        </div>
      );
    }
    if (leaveSection === 'flow') {
      return (
        <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">
          {searchBox}
          <CardListActionButton
            variant="primary"
            label={tt('hr.leave.flow.openApprovalCenter', 'Open Approval Center')}
            icon={<ExternalLink size={18} />}
            onClick={() => {
              window.location.assign('/approval-center?tab=definitions');
            }}
          />
        </div>
      );
    }
    if (leaveSection === 'balances' || leaveSection === 'overview') {
      return <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">{searchBox}</div>;
    }
    return <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">{searchBox}</div>;
  }, [handleBootstrapLeaveTypes, leaveSection, leavePolicySearch, tt]);

  return (
    <div className="space-y-6 animate-fade-in">
      <HRTopBar
        tt={tt}
        activeTab={mainTabKey}
        onTabChange={setHrMainTab}
        allowedHrTabs={allowedHrTabs}
      />

      <div>
        <div>
          {loading ? (
            <div className="p-10 text-center text-gray-500">{tt('hr.loading.data', 'Loading HR data...')}</div>
          ) : (
            <>
              {activeModule === 'PEOPLE' && (
                <PeopleDirectoryTable
                  tt={tt}
                  peopleDirectoryRows={filteredPeopleDirectoryRows}
                  memberStorageStats={memberStorageStats}
                  memberStorageLoading={memberStorageLoading}
                  members={members}
                  teams={teams}
                  selectedTeamId={selectedPeopleTeamId}
                  onSelectTeam={setSelectedPeopleTeamId}
                  isHrmAdmin={isHrmAdmin}
                  canImportEmployees={canImportEmployees}
                  canExportEmployees={canExportEmployees}
                  peopleSearchTerm={peopleSearchTerm}
                  onPeopleSearchChange={setPeopleSearchTerm}
                  onOpenEmployeeCreate={openEmployeeDrawerForCreate}
                  formatDateCell={formatDateCell}
                  openEmployeeDrawerForEdit={openEmployeeDrawerForEdit}
                  onExportEmployees={handleExportEmployeeDirectory}
                  onImportEmployeesSuccess={() => loadData({ force: true, module: 'PEOPLE', includeCore: true })}
                />
              )}

              {activeModule === 'SICK_LEAVE' && (
                <StandardCardList
                  title={tt('hr.tab.leavesPolicy', 'Leave Management')}
                  subtitle={tt('hr.page.subtitle', 'Backend ACL enforced with encrypted sensitive salary data.')}
                  headerActions={leaveHeaderActions}
                >
                  <LeaveSectionTabs
                    tt={tt}
                    active={leaveSection}
                    onChange={setLeaveSection}
                  />
                  {leaveAutoSeedFailedYear != null ? (
                    <div className="mx-5 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      {tt(
                        'hr.leave.balances.autoseed.failedHint',
                        'Leave balances auto-generation failed for {year}. Please run yearly generation manually from Leave Balances.'
                      ).replace('{year}', String(leaveAutoSeedFailedYear))}
                    </div>
                  ) : null}
                  {leaveSection === 'types' && editLeaveTypeId ? (
                    <div className="p-0">
                      <LeaveTypeEdit
                        embedded
                        leaveTypeId={editLeaveTypeId}
                        onBack={closeLeaveTypeEdit}
                      />
                    </div>
                  ) : null}
                  {leaveSection === 'types' && !editLeaveTypeId ? (
                    <div className="p-0">
                      <LeaveTypeList
                        key={`leave-type-list-${leaveTypeReloadKey}`}
                        embedded
                        onEditLeaveType={openLeaveTypeEdit}
                        showBootstrapInline={false}
                        searchTerm={leavePolicySearch}
                      />
                    </div>
                  ) : null}
                  {leaveSection === 'sick' ? (
                    <div className="p-0">
                      <SickLeaveList
                        title={tt('hr.sickLeave.title', 'Sick Leave Management')}
                        searchPlaceholder={tt('hr.sickLeave.searchPlaceholder', 'Search sick leave records')}
                        newRequestLabel={tt('hr.sickLeave.newRequest', 'New Leave Request')}
                        emptyLabel={tt('hr.sickLeave.empty', 'No sick leave records.')}
                        recordsLabel={tt('hr.sickLeave.records', 'sick leave record(s)')}
                        showingLabel={tt('hr.sickLeave.showingLabel', 'Showing')}
                        employeeLabel={tt('table.employee', 'Employee')}
                        typeLabel={tt('hr.sickLeave.column.type', 'Type')}
                        periodLabel={tt('hr.sickLeave.column.period', 'Period')}
                        daysLabel={tt('hr.sickLeave.column.days', 'Days')}
                        statusLabel={tt('hr.sickLeave.column.status', 'Status')}
                        actionsLabel={tt('hr.sickLeave.column.actions', 'Actions')}
                        approveLabel={tt('hr.sickLeave.action.approve', 'Approve')}
                        rejectLabel={tt('hr.sickLeave.action.reject', 'Reject')}
                        showApprovalActions={false}
                        records={filteredSickLeaveRecords}
                        search={sickLeaveSearch}
                        onSearchChange={setSickLeaveSearch}
                        onCreate={openSickLeaveDrawer}
                        renderEmployeeCell={renderEmployeeCell}
                        hideToolbar
                      />
                    </div>
                  ) : null}
                  {leaveSection === 'balances' ? (
                    <div className="p-0">
                      <LeaveBalanceList embedded searchTerm={leavePolicySearch} />
                    </div>
                  ) : null}
                  {leaveSection === 'flow' ? (
                    <div className="p-0">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse table-fixed">
                            <thead>
                              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                <th className="px-6 py-4">{tt('table.employee', 'Employee')}</th>
                                <th className="px-6 py-4">{tt('hr.leave.balances.col.leaveType', 'Leave Type')}</th>
                                <th className="px-6 py-4">{tt('hr.sickLeave.column.period', 'Period')}</th>
                                <th className="px-6 py-4">{tt('hr.sickLeave.column.days', 'Days')}</th>
                                <th className="px-6 py-4">{tt('hr.sickLeave.column.status', 'Status')}</th>
                                <th className="px-6 py-4">{tt('table.description', 'Description')}</th>
                                <th className="px-6 py-4">{tt('table.createdAt', 'Created At')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {filteredLeaveRequestHistoryRows.map((row, index) => {
                                const status = String(row?.status || '').toUpperCase();
                                const employeeName = String(row?.user?.name || row?.user?.email || row?.user_id || '-');
                                const days = Number(row?.duration_hours || 0) / 8;
                                return (
                                  <tr key={String(row?.id || `req-${index}`)} className="h-[76px] hover:bg-indigo-50/30 transition-colors">
                                    <td className="px-6 py-4 text-gray-700 leading-snug">
                                      <UserNameAvatar
                                        name={employeeName}
                                        avatarUrl={row?.user?.avatar_url || row?.user?.avatarUrl}
                                        avatarSize={20}
                                        textClassName="text-sm text-gray-700"
                                      />
                                    </td>
                                    <td className="px-6 py-4 text-gray-700 leading-snug">{row?.leave_type?.name || row?.leave_type_id || '-'}</td>
                                    <td className="px-6 py-4 text-gray-700 leading-snug whitespace-nowrap">
                                      {String(row?.start_time || '').slice(0, 10)} {'~'} {String(row?.end_time || '').slice(0, 10)}
                                    </td>
                                    <td className="px-6 py-4 text-gray-700 tabular-nums whitespace-nowrap">{days.toFixed(2)}</td>
                                    <td className="px-6 py-4 text-gray-700 leading-snug whitespace-nowrap">
                                      {status || '-'}
                                    </td>
                                    <td className="px-6 py-4 text-gray-700 leading-snug max-w-[280px] truncate" title={String(row?.reason || '')}>
                                      {row?.reason || '-'}
                                    </td>
                                    <td className="px-6 py-4 text-gray-700 leading-snug whitespace-nowrap">
                                      {row?.created_at ? String(row.created_at).slice(0, 19).replace('T', ' ') : '-'}
                                    </td>
                                  </tr>
                                );
                              })}
                              {filteredLeaveRequestHistoryRows.length === 0 ? (
                                <tr>
                                  <td colSpan={7} className="px-6 py-10 text-center text-gray-400">
                                    {tt('hr.leave.requestHistory.empty', 'No leave request history records found.')}
                                  </td>
                                </tr>
                              ) : null}
                            </tbody>
                          </table>
                      </div>
                    </div>
                  ) : null}
                  {leaveSection === 'overview' ? (
                    <SickLeaveSection
                      tt={tt}
                      teamBalancePivotYear={teamBalancePivotYear}
                      teamBalanceLeaveTypeColumns={teamBalanceLeaveTypeColumns}
                      filteredTeamBalanceMatrixRows={searchedTeamBalanceMatrixRows}
                      showLeaveBalanceEmployeeFilter={showLeaveBalanceEmployeeFilter}
                      setShowLeaveBalanceEmployeeFilter={setShowLeaveBalanceEmployeeFilter}
                      leaveBalanceEmployeeFilter={leaveBalanceEmployeeFilter}
                      setLeaveBalanceEmployeeFilter={setLeaveBalanceEmployeeFilter}
                      leaveBalanceEmployeeOptions={leaveBalanceEmployeeOptions}
                    />
                  ) : null}
                </StandardCardList>
              )}

              {activeModule === 'SALARY' && (
                <StandardCardList
                  title={tt('hr.tab.salary', 'Salary')}
                  subtitle={tt('hr.page.subtitle', 'Backend ACL enforced with encrypted sensitive salary data.')}
                  headerActions={
                    isHrRole ? (
                      <div className="flex items-center gap-2">
                        {salaryAdminTab === 'RECORDS' && (
                          <CardListActionButton
                            onClick={handleOpenBatchSalaryModal}
                            icon={<Plus size={18} />}
                            label={tt('hr.action.batchCreateSalaryRecords', 'Batch Create')}
                            variant="primary"
                            className="bg-emerald-600 hover:bg-emerald-700"
                          />
                        )}
                        <CardListActionButton
                          onClick={() => {
                            if (salaryAdminTab === 'SALARY_BASE') return openSalaryBaseDrawer();
                            if (salaryAdminTab === 'ASSURANCE') return openAssuranceDrawer();
                            return openSalaryDrawer();
                          }}
                          icon={<Plus size={18} />}
                          label={salaryAdminTab === 'SALARY_BASE'
                            ? tt('hr.action.newSalaryBase', 'New Salary Base')
                            : salaryAdminTab === 'ASSURANCE'
                              ? tt('hr.action.newEmployeeAssurance', 'New Assurance Record')
                              : tt('hr.action.newSalaryRecord', 'New Salary Record')}
                          variant="primary"
                          className="bg-indigo-600 hover:bg-indigo-700"
                        />
                      </div>
                    ) : null
                  }
                >
                  <div className="space-y-0">
                    <SalarySectionTabs
                      tt={tt}
                      salaryAdminTab={salaryAdminTab}
                      setSalaryAdminTab={setSalaryTabFromUrl}
                    />
                    {salaryAdminTab === 'RECORDS' && (
                      <SalaryRecordsTable
                        tt={tt}
                        salaryTableRows={salaryTableRows}
                        salaryPdfDownloadingId={salaryPdfDownloadingId}
                        formatYearMonthCell={formatYearMonthCell}
                        formatMoneyCell={formatMoneyCell}
                        openSalaryDrawer={openSalaryDrawer}
                        handleDownloadSalaryPdf={handleDownloadSalaryPdf}
                      />
                    )}
                    {salaryAdminTab === 'SALARY_BASE' && (
                      <SalaryBaseTable
                        tt={tt}
                        salaryBaseRows={salaryBaseRows}
                        formatDateCell={formatDateCell}
                        formatMoneyCell={formatMoneyCell}
                        openSalaryBaseDrawer={openSalaryBaseDrawer}
                      />
                    )}
                    {salaryAdminTab === 'ASSURANCE' && (
                      <AssuranceCards
                        tt={tt}
                        assuranceRows={assuranceRows}
                        isHrRole={isHrRole}
                        formatMoneyCell={formatMoneyCell}
                        openAssuranceDrawer={openAssuranceDrawer}
                      />
                    )}
                  </div>
                </StandardCardList>
              )}

              {activeModule === 'ASSET_INVENTORY' && (
                <AssetInventorySection tt={tt} showNotification={showNotification} />
              )}

            </>
          )}
        </div>
      </div>

      <SalaryRecordDrawerContainer
        tt={tt}
        isOpen={salaryDrawerOpen}
        isSaving={saving}
        members={members}
        formData={salaryForm}
        salaryEditingId={salaryEditingId}
        onClose={closeDrawers}
        onSave={handleSaveSalary}
        onDelete={handleDeleteSalary}
        onChange={(patch) => setSalaryForm((prev) => ({ ...prev, ...patch }))}
      />
      <SalaryBaseDrawer
        isOpen={salaryBaseDrawerOpen}
        isSaving={saving}
        members={employeeMembers}
        formData={salaryForm}
        title={tt('hr.salary.base.drawer.title', 'Salary Base Package')}
        subtitle={tt('hr.salary.base.drawer.subtitle', 'Configure employee base salary package')}
        employeeLabel={tt('table.employee', 'Employee')}
        effectiveDateLabel={tt('hr.field.effectiveDate', 'Effective Date')}
        baseSalaryLabel={tt('hr.field.baseSalary', 'Base Salary')}
        bonusLabel={tt('hr.field.bonus', 'Bonus')}
        allowanceLabel={tt('hr.field.allowance', 'Allowance')}
        allowanceDescriptionLabel={tt('hr.field.allowanceDescription', 'Allowance Description')}
        houseFundingBaseLabel={tt('hr.field.houseFundingBase', 'House Funding Base')}
        allowanceSectionTitle={tt('hr.section.allowance', 'Allowance')}
        assuranceFundingSectionTitle={tt('hr.section.assuranceFunding', 'Assurance & Funding')}
        pensionLabel={tt('hr.field.pension', 'Pension')}
        medicalLabel={tt('hr.field.medical', 'Medical')}
        unemploymentLabel={tt('hr.field.unemployment', 'Unemployment')}
        cancelLabel={tt('common.cancel', 'Cancel')}
        saveLabel={tt('common.save', 'Save')}
        savingLabel={tt('common.saving', 'Saving...')}
        onClose={closeDrawers}
        onSave={handleSaveSalaryBase}
        onChange={(patch) => setSalaryForm((prev) => ({ ...prev, ...patch }))}
      />
      <EmployeeAssuranceDrawer
        isOpen={assuranceDrawerOpen}
        isSaving={saving}
        formData={salaryForm}
        title={employeeAssuranceEditingId ? tt('hr.action.editEmployeeAssurance', 'Edit Assurance Record') : tt('hr.action.newEmployeeAssurance', 'New Assurance Record')}
        subtitle={tt('hr.salary.tab.assurance', 'Assurance')}
        assuranceSectionTitle={tt('hr.section.assurance', 'Assurance')}
        pensionLabel={tt('hr.field.pension', 'Pension')}
        medicalLabel={tt('hr.field.medical', 'Medical')}
        unemploymentLabel={tt('hr.field.unemployment', 'Unemployment')}
        cancelLabel={tt('common.cancel', 'Cancel')}
        saveLabel={tt('common.save', 'Save')}
        savingLabel={tt('common.saving', 'Saving...')}
        onClose={closeDrawers}
        onSave={handleSaveEmployeeAssurance}
        onChange={(patch) => setSalaryForm((prev) => ({ ...prev, ...patch }))}
      />
      <BatchSalaryModal
        tt={tt}
        isOpen={batchSalaryModalOpen}
        currentYear={currentYear}
        batchSalaryMonth={batchSalaryMonth}
        batchMonthOptions={batchMonthOptions}
        batchSalaryPreviewRows={batchSalaryPreviewRows}
        batchSalarySaving={batchSalarySaving}
        formatYearMonthCell={formatYearMonthCell}
        formatMoneyCell={formatMoneyCell}
        onMonthChange={setBatchSalaryMonth}
        onClose={() => setBatchSalaryModalOpen(false)}
        onConfirm={handleBatchCreateSalary}
      />
      <EmployeeProfileDrawer
        tt={tt}
        isOpen={employeeDrawerOpen}
        employeeEditingId={employeeEditingId}
        employeeDrawerEditMode={employeeDrawerEditMode}
        employeeDrawerTab={employeeDrawerTab}
        employeeForm={employeeForm}
        members={members}
        teams={teams}
        roles={roles}
        employeeSaving={employeeSaving}
        employeeResumeUploading={employeeResumeUploading}
        onClose={() => {
          setEmployeeDrawerOpen(false);
          setEmployeeEditingId(null);
          setEmployeeDrawerEditMode(false);
          setEmployeeDrawerTab('PROFILE');
          resetEmployeeForm();
        }}
        onSetEditMode={setEmployeeDrawerEditMode}
        onSetTab={setEmployeeDrawerTab}
        onSubmit={submitEmployeeProfile}
        setEmployeeForm={setEmployeeForm}
        onOpenResumeUploadDrawer={openResumeUploadDrawer}
        onPreviewEmployeeFile={handlePreviewEmployeeFile}
        onOpenLaborContractCreateDrawer={openLaborContractCreateDrawer}
        onOpenLaborContractDrawer={openLaborContractDrawer}
      />
      <EmployeeUploadDrawer
        tt={tt}
        isOpen={employeeUploadDrawerOpen}
        employeeUploadTarget={employeeUploadTarget}
        employeeUploadFile={employeeUploadFile}
        employeeResumeUploading={employeeResumeUploading}
        employeeLaborContractUploadingId={employeeLaborContractUploadingId}
        employeeUploadLaborDraft={employeeUploadLaborDraft}
        employeeFormResumeFileUrl={employeeForm.resumeFileUrl}
        onClose={closeEmployeeUploadDrawer}
        onSubmit={submitEmployeeUpload}
        onRequestDeleteLaborContract={requestDeleteLaborContract}
        onSetEmployeeUploadFile={setEmployeeUploadFile}
        onSetEmployeeUploadLaborDraft={setEmployeeUploadLaborDraft}
        onPreviewEmployeeFile={handlePreviewEmployeeFile}
        getFileName={getFileName}
      />
      <SickLeaveDrawer
        isOpen={sickLeaveDrawerOpen}
        isSaving={sickLeaveSaving}
        isHrRole={isHrRole}
        members={members}
        formData={sickLeaveForm}
        title={tt('hr.drawer.createSickLeave', 'Create Sick Leave Request')}
        subtitle={tt('hr.page.subtitle', 'Backend ACL enforced with encrypted sensitive salary data.')}
        employeeIdLabel={tt('table.employee', 'Employee')}
        leaveTypeLabel={tt('hr.sickLeave.column.type', 'Type')}
        startDateLabel={tt('hr.field.startDate', 'Start Date')}
        endDateLabel={tt('hr.field.endDate', 'End Date')}
        descriptionLabel={tt('hr.field.reason', 'Reason')}
        cancelLabel={tt('common.cancel', 'Cancel')}
        saveLabel={tt('common.save', 'Save')}
        savingLabel={tt('common.saving', 'Saving...')}
        onClose={closeSickLeaveDrawer}
        onSave={handleSaveSickLeave}
        onChange={(patch) => setSickLeaveForm((prev) => ({ ...prev, ...patch }))}
      />
      <MemberSeatLimitDialog
        isOpen={memberSeatLimitDialog != null}
        onClose={() => setMemberSeatLimitDialog(null)}
        current={memberSeatLimitDialog?.current ?? 0}
        max={memberSeatLimitDialog?.max ?? 0}
      />

      <HRDialogs
        tt={tt}
        leavePolicyDeleteConfirmOpen={false}
        salaryDeleteConfirmOpen={salaryDeleteConfirmOpen}
        showPdfPreviewState={showPdfPreviewState}
        previewUrlState={previewUrlState}
        previewTitleState={previewTitleState}
        employeeContractDeleteVerifyOpen={employeeContractDeleteVerifyOpen}
        userEmail={user?.email || ''}
        onRemoveLeavePolicy={async () => {}}
        onCloseLeavePolicyDelete={() => {}}
        onConfirmDeleteSalary={confirmDeleteSalary}
        onCloseSalaryDelete={() => setSalaryDeleteConfirmOpen(false)}
        onClosePdfPreview={() => setShowPdfPreviewState(false)}
        onSendLaborContractDeleteCode={handleSendLaborContractDeleteCode}
        onVerifyAndDeleteLaborContract={handleVerifyAndDeleteLaborContract}
        onCloseLaborContractDeleteVerify={() => {
          setEmployeeContractDeleteVerifyOpen(false);
          setPendingDeleteLaborContractId(null);
        }}
      />

    </div>
  );
};

export default HRManagement;
