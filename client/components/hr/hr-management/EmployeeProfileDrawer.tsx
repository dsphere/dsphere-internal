import React from 'react';
import { Briefcase, Edit, FileText, GraduationCap, HeartHandshake, Save, ScrollText, User, Users, WalletCards } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import EmployeeResumeTab from '../employee-drawer/EmployeeResumeTab';
import EmployeeLaborContractTab from '../employee-drawer/EmployeeLaborContractTab';
import EmployeeProfileTab from '../employee-drawer/EmployeeProfileTab';
import EmployeeOrganizationRoleTab from '../employee-drawer/EmployeeOrganizationRoleTab';
import EmployeeBankAccountTab from '../employee-drawer/EmployeeBankAccountTab';
import EmployeeEducationTab from '../employee-drawer/EmployeeEducationTab';
import EmployeeEmergencyContactTab from '../employee-drawer/EmployeeEmergencyContactTab';

interface EmployeeProfileDrawerProps {
  tt: (key: string, fallback: string) => string;
  isOpen: boolean;
  employeeEditingId: string | null;
  employeeDrawerEditMode: boolean;
  employeeDrawerTab: string;
  employeeForm: any;
  members: any[];
  teams: any[];
  roles: any[];
  employeeSaving: boolean;
  employeeResumeUploading: boolean;
  onClose: () => void;
  onSetEditMode: (value: boolean) => void;
  onSetTab: (tab: any) => void;
  onSubmit: () => void;
  setEmployeeForm: React.Dispatch<React.SetStateAction<any>>;
  onOpenResumeUploadDrawer: () => void;
  onPreviewEmployeeFile: (fileData: any, title: string) => Promise<void>;
  onOpenLaborContractCreateDrawer: () => void;
  onOpenLaborContractDrawer: (contractId: string) => void;
}

const EmployeeProfileDrawer: React.FC<EmployeeProfileDrawerProps> = ({
  tt,
  isOpen,
  employeeEditingId,
  employeeDrawerEditMode,
  employeeDrawerTab,
  employeeForm,
  members,
  teams,
  roles,
  employeeSaving,
  employeeResumeUploading,
  onClose,
  onSetEditMode,
  onSetTab,
  onSubmit,
  setEmployeeForm,
  onOpenResumeUploadDrawer,
  onPreviewEmployeeFile,
  onOpenLaborContractCreateDrawer,
  onOpenLaborContractDrawer
}) => {
  const readOnly = !!employeeEditingId && !employeeDrawerEditMode;
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={employeeEditingId ? tt('hr.drawer.editEmployee', 'Edit Employee') : tt('hr.drawer.createEmployee', 'Add Employee')}
      subtitle={tt('hr.people.employeeDirectory', 'Employee Directory')}
      widthClass="ExtraWideDrawerWidth"
      headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Users size={22} className="text-white" /></div>}
      headerTabItems={[
        { id: 'profile', label: tt('hr.tab.profile', 'Profile'), icon: <User size={16} />, isActive: employeeDrawerTab === 'PROFILE', onClick: () => onSetTab('PROFILE') },
        { id: 'organization-role', label: tt('hr.tab.organizationRole', 'Organization & Role'), icon: <Briefcase size={16} />, isActive: employeeDrawerTab === 'ORGANIZATION_ROLE', onClick: () => onSetTab('ORGANIZATION_ROLE') },
        { id: 'bank-account', label: tt('hr.tab.bankAccount', 'Bank Account'), icon: <WalletCards size={16} />, isActive: employeeDrawerTab === 'BANK_ACCOUNT', onClick: () => onSetTab('BANK_ACCOUNT') },
        { id: 'education', label: tt('hr.tab.education', 'Education'), icon: <GraduationCap size={16} />, isActive: employeeDrawerTab === 'EDUCATION', onClick: () => onSetTab('EDUCATION') },
        { id: 'emergency-contact', label: tt('hr.tab.emergencyContact', 'Emergency Contact'), icon: <HeartHandshake size={16} />, isActive: employeeDrawerTab === 'EMERGENCY_CONTACT', onClick: () => onSetTab('EMERGENCY_CONTACT') },
        { id: 'resume', label: tt('hr.field.resume', 'Resume'), icon: <FileText size={16} />, isActive: employeeDrawerTab === 'RESUME', onClick: () => onSetTab('RESUME') },
        {
          id: 'labor-contract',
          label: tt('hr.field.laborContract', 'Labor Contract'),
          icon: <ScrollText size={16} />,
          badge: employeeForm.laborContracts.length > 0 ? employeeForm.laborContracts.length : undefined,
          isActive: employeeDrawerTab === 'LABOR_CONTRACT',
          onClick: () => onSetTab('LABOR_CONTRACT')
        }
      ]}
      footerRightActions={[
        {
          id: 'employee-close-cancel',
          label: employeeDrawerEditMode ? tt('common.cancel', 'Cancel') : tt('common.close', 'Close'),
          onClick: onClose,
          variant: 'secondary'
        },
        employeeEditingId && !employeeDrawerEditMode ? {
          id: 'employee-edit',
          label: tt('common.edit', 'Edit'),
          icon: <Edit size={18} />,
          onClick: () => onSetEditMode(true),
          variant: 'primary'
        } : {
          id: 'employee-save',
          label: employeeSaving ? tt('common.saving', 'Saving...') : tt('common.save', 'Save'),
          icon: employeeSaving ? undefined : <Save size={18} />,
          onClick: onSubmit,
          disabled: employeeSaving,
          variant: 'primary'
        }
      ]}
    >
      <div className="flex-1 overflow-y-auto bg-gray-50/50 p-5 space-y-4">
        {employeeDrawerTab === 'PROFILE' && (
          <EmployeeProfileTab tt={tt} employeeForm={employeeForm} setEmployeeForm={setEmployeeForm} readOnly={readOnly} />
        )}
        {employeeDrawerTab === 'ORGANIZATION_ROLE' && (
          <EmployeeOrganizationRoleTab tt={tt} employeeForm={employeeForm} setEmployeeForm={setEmployeeForm} members={members} teams={teams} roles={roles} readOnly={readOnly} />
        )}
        {employeeDrawerTab === 'RESUME' && (
          <EmployeeResumeTab
            tt={tt}
            resumeFileUrl={employeeForm.resumeFileUrl}
            isUploading={employeeDrawerEditMode ? employeeResumeUploading : false}
            readOnly={readOnly}
            onOpenUploadDrawer={onOpenResumeUploadDrawer}
            onPreview={() => onPreviewEmployeeFile(employeeForm.resumeFileUrl, tt('hr.field.resume', 'Resume'))}
          />
        )}
        {employeeDrawerTab === 'BANK_ACCOUNT' && (
          <EmployeeBankAccountTab tt={tt} employeeForm={employeeForm} setEmployeeForm={setEmployeeForm} readOnly={readOnly} />
        )}
        {employeeDrawerTab === 'EDUCATION' && (
          <EmployeeEducationTab tt={tt} employeeForm={employeeForm} setEmployeeForm={setEmployeeForm} readOnly={readOnly} />
        )}
        {employeeDrawerTab === 'EMERGENCY_CONTACT' && (
          <EmployeeEmergencyContactTab tt={tt} employeeForm={employeeForm} setEmployeeForm={setEmployeeForm} readOnly={readOnly} />
        )}
        {employeeDrawerTab === 'LABOR_CONTRACT' && (
          <EmployeeLaborContractTab
            tt={tt}
            contracts={employeeForm.laborContracts}
            readOnly={readOnly}
            onOpenCreateDrawer={onOpenLaborContractCreateDrawer}
            onRowClick={onOpenLaborContractDrawer}
          />
        )}
      </div>
    </StandardDrawer>
  );
};

export default EmployeeProfileDrawer;
