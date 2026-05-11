import React from 'react';
import EmailVerificationDialog from '../../uicontrols/EmailVerificationDialog';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';

interface PendingDeleteTarget {
  type: 'OBJECTIVE' | 'KEY_RESULT';
  id: string;
  title: string;
}

/** Matches `useDialog().dialogConfig` shape for `ConfirmDialog` spread. */
interface OkrConfirmDialogConfig {
  isOpen: boolean;
  title: string;
  message: string;
  variant: 'danger' | 'warning' | 'info';
  onConfirm: () => void;
  confirmText?: string;
}

interface OkrManagementDialogsProps {
  tt: (key: string, fallback: string) => string;
  userEmail: string;
  showDeleteVerification: boolean;
  pendingDeleteTarget: PendingDeleteTarget | null;
  onSendDeleteVerificationCode: () => Promise<void>;
  onVerifyAndDelete: (code: string) => Promise<void>;
  onCancelDeleteVerification: () => void;
  dialogConfig: OkrConfirmDialogConfig;
  onCloseDialog: () => void;
}

const OkrManagementDialogs: React.FC<OkrManagementDialogsProps> = ({
  tt,
  userEmail,
  showDeleteVerification,
  pendingDeleteTarget,
  onSendDeleteVerificationCode,
  onVerifyAndDelete,
  onCancelDeleteVerification,
  dialogConfig,
  onCloseDialog
}) => (
  <div className="okr-management-dialogs">
    <EmailVerificationDialog
      isOpen={showDeleteVerification}
      title={tt('verification.confirmDelete', 'Confirm Delete')}
      message={
        pendingDeleteTarget?.type === 'OBJECTIVE'
          ? tt('okr.dialog.archiveObjectiveMessage', 'Archive objective "{title}"?').replace('{title}', pendingDeleteTarget?.title || '')
          : tt('okr.dialog.deleteKrMessage', 'Delete KR "{title}"?').replace('{title}', pendingDeleteTarget?.title || '')
      }
      userEmail={userEmail}
      onSendCode={onSendDeleteVerificationCode}
      onConfirm={onVerifyAndDelete}
      onCancel={onCancelDeleteVerification}
    />

    <ConfirmDialog {...dialogConfig} onCancel={onCloseDialog} />
  </div>
);

export default OkrManagementDialogs;
