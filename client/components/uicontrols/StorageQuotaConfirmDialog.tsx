import React from 'react';
import { useNavigate } from 'react-router-dom';
import ConfirmDialog from './ConfirmDialog';
import { useLanguage } from '../../contexts/useLanguage';

interface StorageQuotaConfirmDialogProps {
    isOpen: boolean;
    onClose: () => void;
}

/**
 * Shown when an upload fails with STORAGE_QUOTA_EXCEEDED or preflight detects no headroom.
 * Primary action opens Subscription settings.
 */
const StorageQuotaConfirmDialog: React.FC<StorageQuotaConfirmDialogProps> = ({ isOpen, onClose }) => {
    const { t } = useLanguage();
    const navigate = useNavigate();

    return (
        <div className="storage-quota-confirm-dialog">
        <ConfirmDialog
            isOpen={isOpen}
            variant="warning"
            title={t('common.storageQuota.title')}
            message={t('common.storageQuota.message')}
            confirmText={t('common.storageQuota.viewSubscription')}
            cancelText={t('common.cancel')}
            onConfirm={() => {
                onClose();
                navigate('/settings');
            }}
            onCancel={onClose}
        />
        </div>
    );
};

export default StorageQuotaConfirmDialog;
