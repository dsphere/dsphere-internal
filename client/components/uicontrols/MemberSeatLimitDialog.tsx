import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import ConfirmDialog from './ConfirmDialog';

export interface MemberSeatLimitDialogProps {
  isOpen: boolean;
  onClose: () => void;
  current: number;
  max: number;
}

/**
 * Warns when member creation is blocked by subscription seat count; primary action opens Subscription.
 */
const MemberSeatLimitDialog: React.FC<MemberSeatLimitDialogProps> = ({ isOpen, onClose, current, max }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const message = t('member.subscriptionLimit.message')
    .replace('{current}', String(current))
    .replace('{max}', String(max));

  return (
    <div className="member-seat-limit-dialog">
      <ConfirmDialog
        isOpen={isOpen}
        title={t('member.subscriptionLimit.title')}
        message={message}
        variant="warning"
        confirmText={t('member.subscriptionLimit.goToSubscription')}
        cancelText={t('dialog.cancel.btn')}
        onCancel={onClose}
        onConfirm={() => {
          onClose();
          navigate('/settings');
        }}
      />
    </div>
  );
};

export default MemberSeatLimitDialog;
