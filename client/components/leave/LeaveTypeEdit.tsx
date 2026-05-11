import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Trash2, Settings, Gift, ClipboardCheck, Save, Users, Clock3, CalendarClock, ShieldCheck } from 'lucide-react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from '../uicontrols/StandardDrawer';
import ComboBox from '../uicontrols/ComboBox';
import SearchableComboBox, { ComboBoxOption } from '../uicontrols/SearchableComboBox';
import CardListActionButton from '../uicontrols/CardListActionButton';
import MemberMultiSelect, { Member } from '../uicontrols/MemberMultiSelect';

type LeaveTypePaid = 'FULL' | 'UNPAID' | 'PROPORTIONAL';
type LeaveTypeUnit = 'DAY' | 'HALF_DAY' | 'HOUR';
type IssueCycle = 'MANUAL' | 'YEARLY' | 'MONTHLY' | 'COMPENSATORY';
type IssueAmountType = 'FIXED' | 'TIERED';

type ValidityType = 'CYCLE_END' | 'FIXED_PERIOD' | 'ANNUAL_DATE' | 'PERMANENT';
type ValidityExtendType = 'NONE' | 'EXTEND_MONTHS';

type DurationLimitType = 'NONE' | 'FIXED';
type CumulativeLimitPeriod = 'NONE' | 'YEARLY' | 'MONTHLY';
type SubmissionTimeLimitType = 'NONE' | 'BEFORE_START' | 'AFTER_END';
type EligibilityLimitType = 'NONE' | 'DAYS_AFTER_JOIN' | 'MONTHS_AFTER_JOIN';

interface LeaveTypeFormState {
  name: string;
  paid_type: LeaveTypePaid;
  paid_ratio: number | null;
  min_unit: LeaveTypeUnit;
  issue_cycle: IssueCycle;
  issue_amount_type: IssueAmountType;
  fixed_amount: number | null;
  work_seniority_rules: Array<{
    min_years: number | null;
    max_years: number | null;
    days: number | null;
  }>;
  company_seniority_rules: Array<{
    min_years: number | null;
    max_years: number | null;
    days: number | null;
  }>;
  cap_days: number | null;
  rounding_unit: number | null;
  validity_type: ValidityType;
  validity_years: number | null;
  validity_months: number | null;
  validity_month: number | null;
  validity_day: number | null;
  validity_extend_type: ValidityExtendType;
  validity_extend_months: number | null;
  applicable_scope: 'ALL' | 'PARTIAL';
  applicable_target_type: 'EMPLOYEE' | 'DEPARTMENT';
  applicable_user_ids: number[];
  applicable_team_ids: number[];
  allowed_date_types: Array<'WORKDAY' | 'WEEKEND' | 'HOLIDAY'>;
  require_proof: boolean;
  proof_threshold: number | null;
  proof_hint: string;
  single_min_duration: number | null;
  single_max_duration: number | null;
  cumulative_limit_period: CumulativeLimitPeriod;
  cumulative_limit_days: number | null;
  submission_time_limit_type: SubmissionTimeLimitType;
  submission_time_limit_days: number | null;
  eligibility_limit_type: EligibilityLimitType;
  eligibility_limit_value: number | null;
}

const defaultWorkSeniorityRules = [
  { min_years: 0, max_years: 1, days: 0 },
  { min_years: 1, max_years: 10, days: 0 },
  { min_years: 10, max_years: 20, days: 10 },
  { min_years: 20, max_years: null, days: 14 }
];

const defaultCompanySeniorityRules = [
  { min_years: 0, max_years: 1, days: 0 },
  { min_years: 1, max_years: 2, days: 5.5 },
  { min_years: 2, max_years: 3, days: 6 },
  { min_years: 3, max_years: 4, days: 6.5 },
  { min_years: 4, max_years: 5, days: 7 },
  { min_years: 5, max_years: 6, days: 7.5 },
  { min_years: 6, max_years: null, days: 8 }
];

const parseRuleObject = (value: unknown): Record<string, any> => {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof value === 'object') {
    return value as Record<string, any>;
  }
  return {};
};

export interface LeaveTypeEditProps {
  /** When set (e.g. from HR URL `?edit=`), overrides route param `id`. */
  leaveTypeId?: string;
  /** Render without full-page chrome; use with HR module. */
  embedded?: boolean;
  /** Called after save/cancel when embedded. */
  onBack?: () => void;
}

const LeaveTypeEdit: React.FC<LeaveTypeEditProps> = ({ leaveTypeId: leaveTypeIdProp, onBack }) => {
  const { t } = useLanguage();
  const { id: idFromRoute } = useParams<{ id: string }>();
  const id = leaveTypeIdProp ?? idFromRoute;
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('basic');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [employeeOptions, setEmployeeOptions] = useState<Member[]>([]);
  const [departmentOptions, setDepartmentOptions] = useState<Member[]>([]);
  const [form, setForm] = useState<LeaveTypeFormState>({
    name: '',
    paid_type: 'FULL',
    paid_ratio: null,
    min_unit: 'HALF_DAY',
    issue_cycle: 'MANUAL',
    issue_amount_type: 'FIXED',
    fixed_amount: null,
    work_seniority_rules: defaultWorkSeniorityRules,
    company_seniority_rules: defaultCompanySeniorityRules,
    cap_days: 15,
    rounding_unit: 0.5,
    validity_type: 'CYCLE_END',
    validity_years: null,
    validity_months: null,
    validity_month: null,
    validity_day: null,
    validity_extend_type: 'NONE',
    validity_extend_months: null,
    applicable_scope: 'ALL',
    applicable_target_type: 'EMPLOYEE',
    applicable_user_ids: [],
    applicable_team_ids: [],
    allowed_date_types: ['WORKDAY'],
    require_proof: false,
    proof_threshold: null,
    proof_hint: '',
    single_min_duration: null,
    single_max_duration: null,
    cumulative_limit_period: 'NONE',
    cumulative_limit_days: null,
    submission_time_limit_type: 'NONE',
    submission_time_limit_days: null,
    eligibility_limit_type: 'NONE',
    eligibility_limit_value: null
  });

  const paidTypeOptions = useMemo<ComboBoxOption[]>(
    () => [
      { value: 'FULL', label: t('hr.leave.types.paid.full') },
      { value: 'UNPAID', label: t('hr.leave.types.paid.unpaid') },
      { value: 'PROPORTIONAL', label: t('hr.leave.edit.paidType.proportionalLabel') }
    ],
    [t]
  );

  const minUnitTabs = useMemo<ComboBoxOption[]>(
    () => [
      { value: 'DAY', label: t('hr.leave.edit.minUnit.dayTab') },
      { value: 'HALF_DAY', label: t('hr.leave.edit.minUnit.halfDayTab') },
      { value: 'HOUR', label: t('hr.leave.edit.minUnit.hourTab') }
    ],
    [t]
  );

  const issueCycleOptions = useMemo<ComboBoxOption[]>(
    () => [
      { value: 'MANUAL', label: t('hr.leave.types.issuance.manual') },
      { value: 'YEARLY', label: t('hr.leave.edit.issueCycle.yearly') },
      { value: 'MONTHLY', label: t('hr.leave.edit.issueCycle.monthly') },
      { value: 'COMPENSATORY', label: t('hr.leave.types.issuance.compensatory') }
    ],
    [t]
  );

  const issueAmountTypeOptions = useMemo<ComboBoxOption[]>(
    () => [
      { value: 'FIXED', label: t('hr.leave.edit.issueAmount.fixed') },
      { value: 'TIERED', label: t('hr.leave.edit.issueAmount.tiered') }
    ],
    [t]
  );

  const monthOptions = useMemo<ComboBoxOption[]>(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        value: String(i + 1),
        label: t(`hr.leave.edit.month.${i + 1}`)
      })),
    [t]
  );

  const validityTypeOptions = useMemo<ComboBoxOption[]>(
    () => [
      { value: 'CYCLE_END', label: t('hr.leave.edit.validity.cycleEnd') },
      { value: 'FIXED_PERIOD', label: t('hr.leave.edit.validity.fixedPeriod') },
      { value: 'ANNUAL_DATE', label: t('hr.leave.edit.validity.annualDate') },
      { value: 'PERMANENT', label: t('hr.leave.edit.validity.permanent') }
    ],
    [t]
  );

  const tabs = useMemo(
    () => [
      { id: 'basic', label: t('hr.leave.edit.tab.basic'), icon: <Settings size={16} /> },
      { id: 'issuance', label: t('hr.leave.edit.tab.issuance'), icon: <Gift size={16} /> },
      { id: 'usage', label: t('hr.leave.edit.tab.usage'), icon: <ClipboardCheck size={16} /> }
    ],
    [t]
  );

  const issuanceRulePreview = useMemo(() => {
    if (form.issue_cycle === 'YEARLY' && form.issue_amount_type === 'FIXED') {
      return t('hr.leave.types.issuance.yearlyFixed').replace('{days}', String(form.fixed_amount ?? 0));
    }
    if (form.issue_cycle === 'YEARLY' && form.issue_amount_type === 'TIERED') {
      return t('hr.leave.edit.preview.tiered')
        .replace('{workTiers}', String(form.work_seniority_rules.length))
        .replace('{companyTiers}', String(form.company_seniority_rules.length))
        .replace('{cap}', String(form.cap_days ?? 15))
        .replace('{round}', String(form.rounding_unit ?? 0.5));
    }
    if (form.issue_cycle === 'MONTHLY') {
      return t('hr.leave.types.issuance.monthly');
    }
    if (form.issue_cycle === 'COMPENSATORY') {
      return t('hr.leave.types.issuance.compensatory');
    }
    if (form.issue_cycle === 'MANUAL') {
      return t('hr.leave.types.issuance.manual');
    }
    return '-';
  }, [form, t]);

  const setField = <K extends keyof LeaveTypeFormState>(field: K, value: LeaveTypeFormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  useEffect(() => {
    if (id) {
      void fetchLeaveType();
    }
    void loadScopeOptions();
  }, [id]);

  const loadScopeOptions = async () => {
    const mapMembersToOptions = (memberRows: any[]): Member[] =>
      memberRows
        .map((item: any) => {
          const rawId = item?.id ?? item?.userId;
          const id = Number(rawId);
          return {
            id,
            name: String(
              item?.name ||
                item?.userName ||
                item?.fullName ||
                item?.email ||
                item?.userEmail ||
                t('hr.leave.edit.fallback.employee').replace('{id}', String(rawId ?? '-'))
            ),
            email: String(item?.email || item?.userEmail || ''),
            department: String(item?.orgName || item?.department || ''),
            teamName: String(item?.teamName || '')
          };
        })
        .filter((item: Member) => Number(item.id) > 0);

    const mapTeamsToOptions = (teamRows: any[]): Member[] =>
      teamRows
        .map((item: any) => {
          const id = Number(item?.id ?? 0);
          return {
            id,
            name: String(
              item?.name || item?.teamName || t('hr.leave.edit.fallback.department').replace('{id}', String(item?.id ?? '-'))
            ),
            department: String(item?.name || item?.teamName || '')
          };
        })
        .filter((item: Member) => Number(item.id) > 0);

    const membersFromDirectory = await Promise.resolve()
      .then(() => api.getMembers())
      .then((rows) => (Array.isArray(rows) ? mapMembersToOptions(rows) : []))
      .catch(() => [] as Member[]);

    const membersFromHrm = await Promise.resolve()
      .then(() => api.getHRMEmployees({ employmentStatus: 'ACTIVE', page: 1, limit: 500 }))
      .then((res) => {
        const rows = Array.isArray(res?.data) ? res.data : [];
        return mapMembersToOptions(
          rows.map((item: any) => ({
            id: item?.userId ?? item?.id,
            name: item?.userName ?? item?.name,
            email: item?.userEmail ?? item?.email,
            orgName: item?.orgName,
            department: item?.department,
            teamName: item?.teamName
          }))
        );
      })
      .catch(() => [] as Member[]);

    const employees =
      membersFromDirectory.length > 0
        ? membersFromDirectory.sort((a, b) => String(a.name).localeCompare(String(b.name)))
        : membersFromHrm.sort((a, b) => String(a.name).localeCompare(String(b.name)));

    const departments = await Promise.resolve()
      .then(() => api.getTeams())
      .then((rows) => (Array.isArray(rows) ? mapTeamsToOptions(rows) : []))
      .catch(() => [] as Member[]);

    setEmployeeOptions(employees);
    setDepartmentOptions(departments);
  };

  const fetchLeaveType = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await api.leave.getLeaveTypeById(String(id));
      const typeData = data.data;
      const issuanceRules = parseRuleObject(typeData?.issuance_rules);
      const usageRules = parseRuleObject(typeData?.usage_rules);
      setForm((prev) => ({
        ...prev,
        name: typeData?.name || '',
        paid_type: typeData?.paid_type || 'FULL',
        paid_ratio: typeData?.paid_ratio ?? null,
        min_unit: typeData?.min_unit || 'HALF_DAY',
        issue_cycle: issuanceRules?.issue_cycle || 'MANUAL',
        issue_amount_type: issuanceRules?.issue_amount_type || 'FIXED',
        fixed_amount: issuanceRules?.fixed_amount ?? null,
        work_seniority_rules: Array.isArray(issuanceRules?.work_seniority_rules)
          ? issuanceRules.work_seniority_rules.map((rule: any) => ({
              min_years: rule?.min_years == null ? null : Number(rule.min_years),
              max_years: rule?.max_years == null ? null : Number(rule.max_years),
              days: rule?.days == null ? null : Number(rule.days)
            }))
          : defaultWorkSeniorityRules,
        company_seniority_rules: Array.isArray(issuanceRules?.company_seniority_rules)
          ? issuanceRules.company_seniority_rules.map((rule: any) => ({
              min_years: rule?.min_years == null ? null : Number(rule.min_years),
              max_years: rule?.max_years == null ? null : Number(rule.max_years),
              days: rule?.days == null ? null : Number(rule.days)
            }))
          : defaultCompanySeniorityRules,
        cap_days: issuanceRules?.cap_days == null ? 15 : Number(issuanceRules.cap_days),
        rounding_unit: issuanceRules?.rounding_unit == null ? 0.5 : Number(issuanceRules.rounding_unit),
        validity_type: issuanceRules?.validity_type || 'CYCLE_END',
        validity_years: issuanceRules?.validity_years ?? null,
        validity_months: issuanceRules?.validity_months ?? null,
        validity_month: issuanceRules?.validity_month ?? null,
        validity_day: issuanceRules?.validity_day ?? null,
        validity_extend_type: issuanceRules?.validity_extend_type || 'NONE',
        validity_extend_months: issuanceRules?.validity_extend_months ?? null,
        applicable_scope: usageRules?.applicable_scope === 'PARTIAL' ? 'PARTIAL' : 'ALL',
        applicable_target_type: usageRules?.applicable_target_type === 'DEPARTMENT' ? 'DEPARTMENT' : 'EMPLOYEE',
        applicable_user_ids: Array.isArray(usageRules?.applicable_user_ids)
          ? usageRules.applicable_user_ids.map((item: any) => Number(item)).filter((item: number) => !Number.isNaN(item))
          : [],
        applicable_team_ids: Array.isArray(usageRules?.applicable_team_ids)
          ? usageRules.applicable_team_ids.map((item: any) => Number(item)).filter((item: number) => !Number.isNaN(item))
          : [],
        allowed_date_types: usageRules?.allowed_date_types || ['WORKDAY'],
        require_proof: Boolean(usageRules?.require_proof),
        proof_threshold: usageRules?.proof_threshold ?? null,
        proof_hint: usageRules?.proof_hint || '',
        single_min_duration: usageRules?.single_min_duration ?? null,
        single_max_duration: usageRules?.single_max_duration ?? null,
        cumulative_limit_period: usageRules?.cumulative_limit_period || 'NONE',
        cumulative_limit_days: usageRules?.cumulative_limit_days ?? null,
        submission_time_limit_type: usageRules?.submission_time_limit_type || 'NONE',
        submission_time_limit_days: usageRules?.submission_time_limit_days ?? null,
        eligibility_limit_type: usageRules?.eligibility_limit_type || 'NONE',
        eligibility_limit_value: usageRules?.eligibility_limit_value ?? null
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.edit.error.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const onSave = async () => {
    const payload = {
      name: form.name,
      paid_type: form.paid_type,
      paid_ratio: form.paid_type === 'PROPORTIONAL' ? form.paid_ratio : null,
      min_unit: form.min_unit,
      issuance_rules: {
        issue_cycle: form.issue_cycle,
        issue_amount_type: form.issue_amount_type,
        fixed_amount: form.issue_amount_type === 'FIXED' ? form.fixed_amount : null,
        work_seniority_rules: form.issue_amount_type === 'TIERED'
          ? form.work_seniority_rules
              .filter((rule) => rule.days != null)
              .map((rule) => ({
                min_years: rule.min_years == null ? 0 : rule.min_years,
                max_years: rule.max_years == null ? null : rule.max_years,
                days: rule.days
              }))
          : [],
        company_seniority_rules: form.issue_amount_type === 'TIERED'
          ? form.company_seniority_rules
              .filter((rule) => rule.days != null)
              .map((rule) => ({
                min_years: rule.min_years == null ? 0 : rule.min_years,
                max_years: rule.max_years == null ? null : rule.max_years,
                days: rule.days
              }))
          : [],
        cap_days: form.issue_amount_type === 'TIERED' ? (form.cap_days ?? 15) : null,
        rounding_unit: form.issue_amount_type === 'TIERED' ? (form.rounding_unit ?? 0.5) : null,
        validity_type: form.validity_type,
        validity_years: form.validity_type === 'FIXED_PERIOD' ? form.validity_years : null,
        validity_months: form.validity_type === 'FIXED_PERIOD' ? form.validity_months : null,
        validity_month: form.validity_type === 'ANNUAL_DATE' ? form.validity_month : null,
        validity_day: form.validity_type === 'ANNUAL_DATE' ? form.validity_day : null,
        validity_extend_type: form.validity_extend_type,
        validity_extend_months: form.validity_extend_type === 'EXTEND_MONTHS' ? form.validity_extend_months : null
      },
      usage_rules: {
        applicable_scope: form.applicable_scope,
        applicable_target_type: form.applicable_target_type,
        applicable_user_ids: form.applicable_scope === 'PARTIAL' && form.applicable_target_type === 'EMPLOYEE' ? form.applicable_user_ids : [],
        applicable_team_ids: form.applicable_scope === 'PARTIAL' && form.applicable_target_type === 'DEPARTMENT' ? form.applicable_team_ids : [],
        allowed_date_types: form.allowed_date_types,
        require_proof: form.require_proof,
        proof_threshold: form.proof_threshold,
        proof_hint: form.proof_hint,
        single_min_duration: form.single_min_duration,
        single_max_duration: form.single_max_duration,
        cumulative_limit_period: form.cumulative_limit_period,
        cumulative_limit_days: form.cumulative_limit_period !== 'NONE' ? form.cumulative_limit_days : null,
        submission_time_limit_type: form.submission_time_limit_type,
        submission_time_limit_days: form.submission_time_limit_type !== 'NONE' ? form.submission_time_limit_days : null,
        eligibility_limit_type: form.eligibility_limit_type,
        eligibility_limit_value: form.eligibility_limit_type !== 'NONE' ? form.eligibility_limit_value : null
      }
    };

    try {
      setSaving(true);
      setError('');
      await api.leave.updateLeaveType(String(id), payload);
      if (onBack) onBack();
      else navigate('/admin/leave/types');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.edit.error.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (onBack) onBack();
    else navigate('/admin/leave/types');
  };
  const renderCardTitle = (icon: React.ReactNode, label: string) => (
    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
      <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
        {icon}
      </span>
      <span>{label}</span>
    </h3>
  );

  const renderBasicTab = () => (
    <div className="space-y-4">
      {/* Basic Info Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<Settings size={14} />, t('hr.leave.edit.card.basicInfo'))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.field.name')}</label>
            <ComboBox
              className="mt-1"
              value={form.name}
              onChange={(value) => setField('name', value)}
              options={[]}
              placeholder={t('hr.leave.edit.field.namePlaceholder')}
              allowCustom
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.field.paidRule')}</label>
            <SearchableComboBox
              className="mt-1"
              options={paidTypeOptions}
              value={form.paid_type}
              onValueChange={(value) => setField('paid_type', value as LeaveTypePaid)}
              placeholder={t('hr.leave.edit.field.paidRulePlaceholder')}
            />
          </div>
          {form.paid_type === 'PROPORTIONAL' ? (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.field.paidRatio')}</label>
              <ComboBox
                className="mt-1"
                value={form.paid_ratio == null ? '' : String(form.paid_ratio)}
                onChange={(value) => {
                  const parsed = Number(value);
                  if (Number.isNaN(parsed)) {
                    setField('paid_ratio', null);
                    return;
                  }
                  setField('paid_ratio', Math.max(0, Math.min(100, parsed)));
                }}
                options={[]}
                allowCustom
                placeholder={t('hr.leave.edit.field.paidRatioPlaceholder')}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Configuration Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<Settings size={14} />, t('hr.leave.edit.card.configuration'))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.field.minUnit')}</label>
            <SearchableComboBox
              className="mt-1"
              options={minUnitTabs}
              value={form.min_unit}
              onValueChange={(value) => setField('min_unit', value as LeaveTypeUnit)}
              placeholder={t('hr.leave.edit.field.minUnitPlaceholder')}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.field.scope')}</label>
            <SearchableComboBox
              className="mt-1"
              options={[
                { value: 'ALL', label: t('hr.leave.edit.scope.all') },
                { value: 'PARTIAL', label: t('hr.leave.edit.scope.partial') }
              ]}
              value={form.applicable_scope}
              onValueChange={(value) => setField('applicable_scope', value as 'ALL' | 'PARTIAL')}
              placeholder={t('hr.leave.edit.scope.placeholder')}
            />
          </div>
        </div>
      </div>

      {/* Scope & Target Card */}
      {form.applicable_scope === 'PARTIAL' ? (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          {renderCardTitle(<Users size={14} />, t('hr.leave.edit.card.scopeTarget'))}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.field.targetType')}</label>
              <SearchableComboBox
                options={[
                  { value: 'EMPLOYEE', label: t('hr.leave.edit.target.employee') },
                  { value: 'DEPARTMENT', label: t('hr.leave.edit.target.department') }
                ]}
                value={form.applicable_target_type}
                onValueChange={(value) => setField('applicable_target_type', value as 'EMPLOYEE' | 'DEPARTMENT')}
                placeholder={t('hr.leave.edit.target.placeholder')}
              />
            </div>
            {form.applicable_target_type === 'EMPLOYEE' ? (
              <MemberMultiSelect
                members={employeeOptions}
                selectedIds={form.applicable_user_ids}
                onChange={(selectedIds) => setField('applicable_user_ids', selectedIds.map((item) => Number(item)).filter((item) => !Number.isNaN(item)))}
                placeholder={t('hr.leave.edit.memberSearchPlaceholder')}
                label={t('hr.leave.edit.memberLabel')}
              />
            ) : (
              <MemberMultiSelect
                members={departmentOptions}
                selectedIds={form.applicable_team_ids}
                onChange={(selectedIds) => setField('applicable_team_ids', selectedIds.map((item) => Number(item)).filter((item) => !Number.isNaN(item)))}
                placeholder={t('hr.leave.edit.deptSearchPlaceholder')}
                label={t('hr.leave.edit.deptLabel')}
              />
            )}
          </div>
        </div>
      ) : null}

      {/* Duration Limits Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<Clock3 size={14} />, t('hr.leave.edit.durationLimit'))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.singleMin')}</label>
            <ComboBox
              className="mt-1"
              value={form.single_min_duration == null ? '' : String(form.single_min_duration)}
              onChange={(value) => {
                const parsed = Number(value);
                setField('single_min_duration', Number.isNaN(parsed) ? null : parsed);
              }}
              options={[]}
              allowCustom
              placeholder={t('hr.leave.edit.placeholder.unlimited')}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.singleMax')}</label>
            <ComboBox
              className="mt-1"
              value={form.single_max_duration == null ? '' : String(form.single_max_duration)}
              onChange={(value) => {
                const parsed = Number(value);
                setField('single_max_duration', Number.isNaN(parsed) ? null : parsed);
              }}
              options={[]}
              allowCustom
              placeholder={t('hr.leave.edit.placeholder.unlimited')}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.cumulativeLabel')}</label>
            <SearchableComboBox
              className="mt-1"
              options={[
                { value: 'NONE', label: t('hr.leave.edit.cumulative.tab.none') },
                { value: 'YEARLY', label: t('hr.leave.edit.cumulative.tab.yearly') },
                { value: 'MONTHLY', label: t('hr.leave.edit.cumulative.tab.monthly') }
              ]}
              value={form.cumulative_limit_period}
              onValueChange={(value) => setField('cumulative_limit_period', value as CumulativeLimitPeriod)}
              placeholder={t('hr.leave.edit.cumulative.placeholder')}
            />
          </div>
          {form.cumulative_limit_period !== 'NONE' ? (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.cumulative.leMaxDays')}</label>
              <ComboBox
                className="mt-1"
                value={form.cumulative_limit_days == null ? '' : String(form.cumulative_limit_days)}
                onChange={(value) => {
                  const parsed = Number(value);
                  setField('cumulative_limit_days', Number.isNaN(parsed) ? null : parsed);
                }}
                options={[]}
                allowCustom
                placeholder={t('hr.leave.edit.cumulative.placeholderExample')}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  const renderIssuanceTab = () => (
    <div className="space-y-4">
      {/* Issue Cycle Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<Gift size={14} />, t('hr.leave.edit.card.issueCycle'))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.issueCycleField')}</label>
            <SearchableComboBox
              className="mt-1"
              options={issueCycleOptions}
              value={form.issue_cycle}
              onValueChange={(value) => setField('issue_cycle', value as IssueCycle)}
              placeholder={t('hr.leave.edit.issueCyclePlaceholder')}
            />
          </div>
          {form.issue_cycle === 'YEARLY' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.issueAmountField')}</label>
                <SearchableComboBox
                  className="mt-1"
                  options={issueAmountTypeOptions}
                  value={form.issue_amount_type}
                  onValueChange={(value) => setField('issue_amount_type', value as IssueAmountType)}
                  placeholder={t('hr.leave.edit.issueAmountPlaceholder')}
                />
              </div>
              {form.issue_amount_type === 'FIXED' ? (
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.fixedDays')}</label>
                  <ComboBox
                    className="mt-1"
                    value={form.fixed_amount == null ? '' : String(form.fixed_amount)}
                    onChange={(value) => {
                      const parsed = Number(value);
                      if (Number.isNaN(parsed)) {
                        setField('fixed_amount', null);
                        return;
                      }
                      setField('fixed_amount', parsed);
                    }}
                    options={[]}
                    allowCustom
                    placeholder={t('hr.leave.edit.placeholder.fixedDays')}
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {/* Tiered Settings Card */}
      {form.issue_cycle === 'YEARLY' && form.issue_amount_type === 'TIERED' ? (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          {renderCardTitle(<Gift size={14} />, t('hr.leave.edit.card.tieredSettings'))}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.capDays')}</label>
              <ComboBox
                className="mt-1"
                value={form.cap_days == null ? '' : String(form.cap_days)}
                onChange={(value) => {
                  const parsed = Number(value);
                  setField('cap_days', Number.isNaN(parsed) ? null : parsed);
                }}
                options={[]}
                allowCustom
                placeholder={t('hr.leave.edit.placeholder.capDays')}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.roundingUnit')}</label>
              <ComboBox
                className="mt-1"
                value={form.rounding_unit == null ? '' : String(form.rounding_unit)}
                onChange={(value) => {
                  const parsed = Number(value);
                  setField('rounding_unit', Number.isNaN(parsed) ? null : parsed);
                }}
                options={[]}
                allowCustom
                placeholder={t('hr.leave.edit.placeholder.rounding')}
              />
            </div>
          </div>

          {/* Work Seniority Rules */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-gray-700">{t('hr.leave.edit.workSeniorityTitle')}</div>
              <CardListActionButton
                icon={<Plus size={14} />}
                label={t('hr.leave.edit.addWorkTier')}
                variant="secondary"
                className="!text-xs"
                onClick={() =>
                  setField('work_seniority_rules', [
                    ...form.work_seniority_rules,
                    { min_years: 0, max_years: null, days: null }
                  ])
                }
              />
            </div>
            <div className="space-y-2">
              {form.work_seniority_rules.map((rule, index) => (
                <div key={`work-rule-${index}`} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
                  <div>
                    <label className="block text-xs font-medium text-gray-500">{t('hr.leave.edit.minSeniorityInclusive')}</label>
                    <ComboBox
                      className="mt-1"
                      value={rule.min_years == null ? '' : String(rule.min_years)}
                      onChange={(value) => {
                        const parsed = Number(value);
                        setField(
                          'work_seniority_rules',
                          form.work_seniority_rules.map((item, idx) =>
                            idx === index ? { ...item, min_years: Number.isNaN(parsed) ? null : parsed } : item
                          )
                        );
                      }}
                      options={[]}
                      allowCustom
                      placeholder={t('hr.leave.edit.placeholder.yearsMin')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500">{t('hr.leave.edit.maxSeniorityExclusive')}</label>
                    <ComboBox
                      className="mt-1"
                      value={rule.max_years == null ? '' : String(rule.max_years)}
                      onChange={(value) => {
                        const parsed = Number(value);
                        setField(
                          'work_seniority_rules',
                          form.work_seniority_rules.map((item, idx) =>
                            idx === index ? { ...item, max_years: Number.isNaN(parsed) ? null : parsed } : item
                          )
                        );
                      }}
                      options={[]}
                      allowCustom
                      placeholder={t('hr.leave.edit.placeholder.yearsMax')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500">{t('hr.leave.edit.daysGranted')}</label>
                    <ComboBox
                      className="mt-1"
                      value={rule.days == null ? '' : String(rule.days)}
                      onChange={(value) => {
                        const parsed = Number(value);
                        setField(
                          'work_seniority_rules',
                          form.work_seniority_rules.map((item, idx) =>
                            idx === index ? { ...item, days: Number.isNaN(parsed) ? null : parsed } : item
                          )
                        );
                      }}
                      options={[]}
                      allowCustom
                      placeholder={t('hr.leave.edit.placeholder.daysGrant')}
                    />
                  </div>
                  <CardListActionButton
                    icon={<Trash2 size={14} />}
                    label={t('hr.leave.edit.action.delete')}
                    variant="secondary"
                    className="!text-xs"
                    onClick={() =>
                      setField('work_seniority_rules', form.work_seniority_rules.filter((_, idx) => idx !== index))
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Company Seniority Rules */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-gray-700">{t('hr.leave.edit.companySeniorityTitle')}</div>
              <CardListActionButton
                icon={<Plus size={14} />}
                label={t('hr.leave.edit.addCompanyTier')}
                variant="secondary"
                className="!text-xs"
                onClick={() =>
                  setField('company_seniority_rules', [
                    ...form.company_seniority_rules,
                    { min_years: 0, max_years: null, days: null }
                  ])
                }
              />
            </div>
            <div className="space-y-2">
              {form.company_seniority_rules.map((rule, index) => (
                <div key={`company-rule-${index}`} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
                  <div>
                    <label className="block text-xs font-medium text-gray-500">{t('hr.leave.edit.minSeniorityInclusive')}</label>
                    <ComboBox
                      className="mt-1"
                      value={rule.min_years == null ? '' : String(rule.min_years)}
                      onChange={(value) => {
                        const parsed = Number(value);
                        setField(
                          'company_seniority_rules',
                          form.company_seniority_rules.map((item, idx) =>
                            idx === index ? { ...item, min_years: Number.isNaN(parsed) ? null : parsed } : item
                          )
                        );
                      }}
                      options={[]}
                      allowCustom
                      placeholder={t('hr.leave.edit.placeholder.companyMin')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500">{t('hr.leave.edit.maxSeniorityExclusive')}</label>
                    <ComboBox
                      className="mt-1"
                      value={rule.max_years == null ? '' : String(rule.max_years)}
                      onChange={(value) => {
                        const parsed = Number(value);
                        setField(
                          'company_seniority_rules',
                          form.company_seniority_rules.map((item, idx) =>
                            idx === index ? { ...item, max_years: Number.isNaN(parsed) ? null : parsed } : item
                          )
                        );
                      }}
                      options={[]}
                      allowCustom
                      placeholder={t('hr.leave.edit.placeholder.companyMax')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500">{t('hr.leave.edit.daysGranted')}</label>
                    <ComboBox
                      className="mt-1"
                      value={rule.days == null ? '' : String(rule.days)}
                      onChange={(value) => {
                        const parsed = Number(value);
                        setField(
                          'company_seniority_rules',
                          form.company_seniority_rules.map((item, idx) =>
                            idx === index ? { ...item, days: Number.isNaN(parsed) ? null : parsed } : item
                          )
                        );
                      }}
                      options={[]}
                      allowCustom
                      placeholder={t('hr.leave.edit.placeholder.companyDays')}
                    />
                  </div>
                  <CardListActionButton
                    icon={<Trash2 size={14} />}
                    label={t('hr.leave.edit.action.delete')}
                    variant="secondary"
                    className="!text-xs"
                    onClick={() =>
                      setField('company_seniority_rules', form.company_seniority_rules.filter((_, idx) => idx !== index))
                    }
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 text-xs text-gray-500">{t('hr.leave.edit.tierFormulaHint')}</div>
        </div>
      ) : null}

      {/* Validity Settings Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<CalendarClock size={14} />, t('hr.leave.edit.validitySection'))}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.validityTypeLabel')}</label>
            <SearchableComboBox
              options={validityTypeOptions}
              value={form.validity_type}
              onValueChange={(value) => setField('validity_type', value as ValidityType)}
              placeholder={t('hr.leave.edit.validityTypePlaceholder')}
            />
          </div>

          {form.validity_type === 'FIXED_PERIOD' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.label.year')}</label>
                <ComboBox
                  className="mt-1"
                  value={form.validity_years == null ? '' : String(form.validity_years)}
                  onChange={(value) => {
                    const parsed = Number(value);
                    setField('validity_years', Number.isNaN(parsed) ? null : parsed);
                  }}
                  options={[]}
                  allowCustom
                  placeholder={t('hr.leave.edit.placeholder.validityYear')}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.label.month')}</label>
                <ComboBox
                  className="mt-1"
                  value={form.validity_months == null ? '' : String(form.validity_months)}
                  onChange={(value) => {
                    const parsed = Number(value);
                    setField('validity_months', Number.isNaN(parsed) ? null : parsed);
                  }}
                  options={[]}
                  allowCustom
                  placeholder={t('hr.leave.edit.placeholder.validityMonthZero')}
                />
              </div>
            </div>
          ) : null}

          {form.validity_type === 'ANNUAL_DATE' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.label.monthOfYear')}</label>
                <ComboBox
                  className="mt-1"
                  value={form.validity_month == null ? '' : String(form.validity_month)}
                  onChange={(value) => {
                    const parsed = Number(value);
                    setField('validity_month', Number.isNaN(parsed) ? null : parsed);
                  }}
                  options={monthOptions}
                  allowCustom
                  placeholder={t('hr.leave.edit.monthPlaceholder')}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.label.dayOfMonth')}</label>
                <ComboBox
                  className="mt-1"
                  value={form.validity_day == null ? '' : String(form.validity_day)}
                  onChange={(value) => {
                    const parsed = Number(value);
                    setField('validity_day', Number.isNaN(parsed) ? null : parsed);
                  }}
                  options={[]}
                  allowCustom
                  placeholder={t('hr.leave.edit.placeholder.dayOfMonth')}
                />
              </div>
            </div>
          ) : null}

          {form.validity_type !== 'PERMANENT' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.afterExpiry')}</label>
                <SearchableComboBox
                  className="mt-1"
                  options={[
                    { value: 'NONE', label: t('hr.leave.edit.afterExpiry.none') },
                    { value: 'EXTEND_MONTHS', label: t('hr.leave.edit.afterExpiry.extend') }
                  ]}
                  value={form.validity_extend_type}
                  onValueChange={(value) => setField('validity_extend_type', value as ValidityExtendType)}
                  placeholder={t('hr.leave.edit.afterExpiry.placeholder')}
                />
              </div>
              {form.validity_extend_type === 'EXTEND_MONTHS' ? (
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.extendMonths')}</label>
                  <ComboBox
                    className="mt-1"
                    value={form.validity_extend_months == null ? '' : String(form.validity_extend_months)}
                    onChange={(value) => {
                      const parsed = Number(value);
                      setField('validity_extend_months', Number.isNaN(parsed) ? null : parsed);
                    }}
                    options={[]}
                    allowCustom
                    placeholder={t('hr.leave.edit.placeholder.extendMonths')}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  const renderUsageTab = () => (
    <div className="space-y-4">
      {/* Date Types Allowed Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<ClipboardCheck size={14} />, t('hr.leave.edit.card.dateTypes'))}
        <div className="flex flex-wrap gap-2">
          {(['WORKDAY', 'WEEKEND', 'HOLIDAY'] as const).map((value) => {
            const selected = form.allowed_date_types.includes(value);
            const dateLabel =
              value === 'WORKDAY'
                ? t('hr.leave.edit.dateType.workday')
                : value === 'WEEKEND'
                  ? t('hr.leave.edit.dateType.weekend')
                  : t('hr.leave.edit.dateType.holiday');
            return (
              <CardListActionButton
                key={value}
                variant={selected ? 'primary' : 'secondary'}
                className="!text-xs !py-1.5 !px-3"
                onClick={() => {
                  if (selected) {
                    setField(
                      'allowed_date_types',
                      form.allowed_date_types.filter((item) => item !== value)
                    );
                    return;
                  }
                  setField('allowed_date_types', Array.from(new Set([...form.allowed_date_types, value])));
                }}
                label={dateLabel}
              />
            );
          })}
        </div>
      </div>

      {/* Submission Time Limit Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<Clock3 size={14} />, t('hr.leave.edit.card.submissionTime'))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.submissionTime.title')}</label>
            <SearchableComboBox
              options={[
                { value: 'NONE', label: t('hr.leave.edit.submissionTime.none') },
                { value: 'BEFORE_START', label: t('hr.leave.edit.submissionTime.beforeStart') },
                { value: 'AFTER_END', label: t('hr.leave.edit.submissionTime.afterEnd') }
              ]}
              value={form.submission_time_limit_type}
              onValueChange={(value) => setField('submission_time_limit_type', value as SubmissionTimeLimitType)}
              placeholder={t('hr.leave.edit.submissionTime.placeholder')}
            />
          </div>
          {form.submission_time_limit_type !== 'NONE' ? (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.label.days')}</label>
              <ComboBox
                className="mt-1"
                value={form.submission_time_limit_days == null ? '' : String(form.submission_time_limit_days)}
                onChange={(value) => {
                  const parsed = Number(value);
                  setField('submission_time_limit_days', Number.isNaN(parsed) ? null : parsed);
                }}
                options={[]}
                allowCustom
                placeholder={t('hr.leave.edit.placeholder.submissionDays')}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Eligibility Limit Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<Users size={14} />, t('hr.leave.edit.card.eligibility'))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.eligibility.title')}</label>
            <SearchableComboBox
              options={[
                { value: 'NONE', label: t('hr.leave.edit.eligibility.none') },
                { value: 'DAYS_AFTER_JOIN', label: t('hr.leave.edit.eligibility.daysAfterJoin') },
                { value: 'MONTHS_AFTER_JOIN', label: t('hr.leave.edit.eligibility.monthsAfterJoin') }
              ]}
              value={form.eligibility_limit_type}
              onValueChange={(value) => setField('eligibility_limit_type', value as EligibilityLimitType)}
              placeholder={t('hr.leave.edit.eligibility.placeholder')}
            />
          </div>
          {form.eligibility_limit_type !== 'NONE' ? (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase mb-1">
                {form.eligibility_limit_type === 'DAYS_AFTER_JOIN'
                  ? t('hr.leave.edit.label.dayCount')
                  : t('hr.leave.edit.label.monthCount')}
              </label>
              <ComboBox
                className="mt-1"
                value={form.eligibility_limit_value == null ? '' : String(form.eligibility_limit_value)}
                onChange={(value) => {
                  const parsed = Number(value);
                  setField('eligibility_limit_value', Number.isNaN(parsed) ? null : parsed);
                }}
                options={[]}
                allowCustom
                placeholder={
                  form.eligibility_limit_type === 'DAYS_AFTER_JOIN'
                    ? t('hr.leave.edit.placeholder.days90')
                    : t('hr.leave.edit.placeholder.months3')
                }
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Proof Requirements Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {renderCardTitle(<ShieldCheck size={14} />, t('hr.leave.edit.proof.title'))}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.proof.title')}</label>
            <SearchableComboBox
              options={[
                { value: 'NO_PROOF', label: t('hr.leave.edit.proof.none') },
                { value: 'REQUIRE_PROOF', label: t('hr.leave.edit.proof.required') }
              ]}
              value={form.require_proof ? 'REQUIRE_PROOF' : 'NO_PROOF'}
              onValueChange={(value) => setField('require_proof', value === 'REQUIRE_PROOF')}
              placeholder={t('hr.leave.edit.proof.placeholder')}
            />
          </div>
          {form.require_proof ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.proof.whenDaysExceed')}</label>
                <ComboBox
                  className="mt-1"
                  value={form.proof_threshold == null ? '' : String(form.proof_threshold)}
                  onChange={(value) => {
                    const parsed = Number(value);
                    if (Number.isNaN(parsed)) {
                      setField('proof_threshold', null);
                      return;
                    }
                    setField('proof_threshold', parsed);
                  }}
                  options={[]}
                  allowCustom
                  placeholder={t('hr.leave.edit.placeholder.proofThreshold')}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('hr.leave.edit.proof.hintLabel')}</label>
                <ComboBox
                  className="mt-1"
                  value={form.proof_hint}
                  onChange={(value) => setField('proof_hint', value)}
                  options={[]}
                  allowCustom
                  placeholder={t('hr.leave.edit.placeholder.proofHint')}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  const formBody = (
    <>
      {error ? (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
        </div>
      ) : null}
      <div className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2">
        <div className="text-[11px] uppercase tracking-wide text-indigo-600 mb-0.5">{t('hr.leave.edit.preview.title')}</div>
        <div className="text-sm font-medium text-indigo-900 leading-snug">{issuanceRulePreview}</div>
      </div>
      {activeTab === 'basic' ? renderBasicTab() : null}
      {activeTab === 'issuance' ? renderIssuanceTab() : null}
      {activeTab === 'usage' ? renderUsageTab() : null}
    </>
  );

  return (
    <StandardDrawer
      isOpen
      onClose={handleClose}
      title={t('hr.leave.edit.title')}
      subtitle={t('hr.leave.edit.subtitle')}
      widthClass="MiddleDrawerWidth"
      zIndexClass="z-[70]"
      headerTabItems={tabs.map((tab) => ({
        id: tab.id,
        label: tab.label,
        icon: tab.icon,
        isActive: activeTab === tab.id,
        onClick: () => setActiveTab(tab.id)
      }))}
      footerRightActions={[
        {
          id: 'cancel',
          label: t('hr.leave.edit.cancel'),
          onClick: handleClose,
          variant: 'secondary',
          disabled: saving
        },
        {
          id: 'save',
          label: saving ? t('hr.leave.edit.saving') : t('hr.leave.edit.save'),
          onClick: () => void onSave(),
          variant: 'primary',
          disabled: saving,
          icon: saving ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" /> : <Save size={18} />
        }
      ]}
    >
      {loading ? (
        <div className="flex items-center justify-center py-10 text-gray-500 text-sm">
          <Loader2 className="animate-spin mr-2" size={18} />
          {t('hr.leave.edit.loading')}
        </div>
      ) : (
        <div className="space-y-4">
          {formBody}
        </div>
      )}
    </StandardDrawer>
  );
};

export default LeaveTypeEdit;
