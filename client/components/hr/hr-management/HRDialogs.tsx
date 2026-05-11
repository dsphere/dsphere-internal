import React from 'react';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import EmailVerificationDialog from '../../uicontrols/EmailVerificationDialog';
import PDFPreviewModal from '../../uicontrols/PDFPreviewModal';

interface HRDialogsProps {
  tt: (key: string, fallback: string) => string;
  leavePolicyDeleteConfirmOpen: boolean;
  salaryDeleteConfirmOpen: boolean;
  showPdfPreviewState: boolean;
  previewUrlState: string;
  previewTitleState: string;
  employeeContractDeleteVerifyOpen: boolean;
  userEmail: string;
  onRemoveLeavePolicy: () => void;
  onCloseLeavePolicyDelete: () => void;
  onConfirmDeleteSalary: () => void;
  onCloseSalaryDelete: () => void;
  onClosePdfPreview: () => void;
  onSendLaborContractDeleteCode: () => Promise<void> | void;
  onVerifyAndDeleteLaborContract: (code: string) => Promise<void> | void;
  onCloseLaborContractDeleteVerify: () => void;
}

const HRDialogs: React.FC<HRDialogsProps> = ({
  tt,
  leavePolicyDeleteConfirmOpen,
  salaryDeleteConfirmOpen,
  showPdfPreviewState,
  previewUrlState,
  previewTitleState,
  employeeContractDeleteVerifyOpen,
  userEmail,
  onRemoveLeavePolicy,
  onCloseLeavePolicyDelete,
  onConfirmDeleteSalary,
  onCloseSalaryDelete,
  onClosePdfPreview,
  onSendLaborContractDeleteCode,
  onVerifyAndDeleteLaborContract,
  onCloseLaborContractDeleteVerify
}) => {
  return (
    <div className="hr-dialogs">
      <ConfirmDialog
        isOpen={leavePolicyDeleteConfirmOpen}
        title={tt('dialog.confirmDelete.title', 'Confirm Deletion')}
        message={tt('hr.prompt.deleteLeavePolicyConfirm', 'Are you sure you want to delete this leave policy?')}
        onConfirm={onRemoveLeavePolicy}
        onCancel={onCloseLeavePolicyDelete}
        variant="danger"
      />
      <ConfirmDialog
        isOpen={salaryDeleteConfirmOpen}
        title={tt('dialog.confirmDelete.title', 'Confirm Deletion')}
        message={tt('hr.prompt.deleteSalaryRecordConfirm', 'Are you sure you want to delete this salary record?')}
        onConfirm={onConfirmDeleteSalary}
        onCancel={onCloseSalaryDelete}
        variant="danger"
      />
      <PDFPreviewModal
        isOpen={showPdfPreviewState}
        url={previewUrlState}
        onClose={onClosePdfPreview}
        title={previewTitleState}
      />
      <EmailVerificationDialog
        isOpen={employeeContractDeleteVerifyOpen}
        title={tt('dialog.confirmDelete.title', 'Confirm Deletion')}
        message={tt('hr.prompt.deleteLaborContractConfirm', 'A verification code will be sent to your email. Enter it to hard delete this labor contract.')}
        userEmail={userEmail}
        onSendCode={onSendLaborContractDeleteCode}
        onConfirm={onVerifyAndDeleteLaborContract}
        onCancel={onCloseLaborContractDeleteVerify}
      />
    </div>
  );
};

export default HRDialogs;
