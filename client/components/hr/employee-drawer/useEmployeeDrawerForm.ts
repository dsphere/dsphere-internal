import { useCallback, useState } from 'react';
import { LOGGED_IN_USER_ROLE_NAME } from '../../../constants/permissions';
import { EmployeeFormState, EmployeeLaborContractRow } from './types';

const createEmptyLaborContract = (): EmployeeLaborContractRow => ({
  id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  signedDate: '',
  startDate: '',
  endDate: '',
  expirationReminderDays: '',
  description: '',
  contractFileUrl: ''
});

export const createDefaultEmployeeForm = (): EmployeeFormState => ({
  fullName: '',
  email: '',
  personalEmail: '',
  role: LOGGED_IN_USER_ROLE_NAME,
  roles: [LOGGED_IN_USER_ROLE_NAME],
  employmentType: 'Full Time',
  managerId: '',
  teamId: '',
  employeeNo: '',
  employmentStatus: 'ACTIVE',
  workLocation: '',
  resumeFileUrl: '',
  laborContract: '',
  laborContracts: [],
  phone: '',
  chineseIdNumber: '',
  homeAddress: '',
  registeredResidenceCity: '',
  registeredResidenceFullAddress: '',
  nation: '',
  chineseNationality: '',
  politicsStatus: '',
  bankCardNumber: '',
  bankName: '',
  socialSecurityPaymentLocation: '',
  socialSecurityContributionBase: '',
  universityName: '',
  major: '',
  educationLevel: '',
  enrollmentDate: '',
  graduationDate: '',
  isFullTime: '',
  campusPositionsHonors: '',
  emergencyContactName: '',
  emergencyContactRelationship: '',
  emergencyContactPhone: '',
  emergencyContactAddress: '',
  birthDate: '',
  joinDate: '',
  probationEndDate: '',
  firstWorkingDate: '',
  lastWorkingDay: '',
  gender: '',
  oneChild: false
});

export const toLaborContractRows = (value: any): EmployeeLaborContractRow[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => ({
    id: String(item?.id || `existing-${index}`),
    signedDate: String(item?.signedDate || item?.signed_date || ''),
    startDate: String(item?.startDate || item?.start_date || ''),
    endDate: String(item?.endDate || item?.end_date || ''),
    expirationReminderDays: String(item?.expirationReminderDays || item?.expiration_reminder_days || ''),
    description: String(item?.description || ''),
    contractFileUrl: String(item?.contractFileUrl || item?.contract_file_url || '')
  }));
};

const useEmployeeDrawerForm = () => {
  const [employeeForm, setEmployeeForm] = useState<EmployeeFormState>(createDefaultEmployeeForm());

  const resetEmployeeForm = useCallback(() => {
    setEmployeeForm(createDefaultEmployeeForm());
  }, []);

  const addLaborContractRow = useCallback(() => {
    setEmployeeForm((prev) => ({ ...prev, laborContracts: [...prev.laborContracts, createEmptyLaborContract()] }));
  }, []);

  const removeLaborContractRow = useCallback((id: string) => {
    setEmployeeForm((prev) => ({
      ...prev,
      laborContracts: prev.laborContracts.filter((item) => item.id !== id)
    }));
  }, []);

  const updateLaborContractRow = useCallback((id: string, patch: Partial<EmployeeLaborContractRow>) => {
    setEmployeeForm((prev) => ({
      ...prev,
      laborContracts: prev.laborContracts.map((item) => (item.id === id ? { ...item, ...patch } : item))
    }));
  }, []);

  return {
    employeeForm,
    setEmployeeForm,
    resetEmployeeForm,
    addLaborContractRow,
    removeLaborContractRow,
    updateLaborContractRow
  };
};

export default useEmployeeDrawerForm;
