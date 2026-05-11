import { useState, useCallback } from 'react';
import { resolveLoadFailureMessage } from '../utils/apiErrorLocale';

interface DialogConfig {
    isOpen: boolean;
    title: string;
    message: string;
    variant: 'danger' | 'warning' | 'info';
    onConfirm: () => void;
    confirmText?: string;
}

/**
 * Custom hook to replace browser alert() with styled ConfirmDialog
 * Usage:
 * const { dialogConfig, showError, showWarning, showInfo, closeDialog } = useDialog();
 * 
 * Then in JSX:
 * <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
 */
export const useDialog = () => {
    const [dialogConfig, setDialogConfig] = useState<DialogConfig>({
        isOpen: false,
        title: '',
        message: '',
        variant: 'info',
        onConfirm: () => { },
        confirmText: 'OK'
    });

    const closeDialog = useCallback(() => {
        setDialogConfig(prev => ({ ...prev, isOpen: false }));
    }, []);

    const showDialog = useCallback((
        title: string,
        message: string,
        variant: 'danger' | 'warning' | 'info' = 'info',
        onConfirm?: () => void,
        confirmText: string = 'OK'
    ) => {
        setDialogConfig({
            isOpen: true,
            title,
            message,
            variant,
            confirmText,
            onConfirm: onConfirm || closeDialog
        });
    }, [closeDialog]);

    const showError = useCallback((message: string, title: string = 'Error') => {
        showDialog(title, message, 'danger');
    }, [showDialog]);

    const showWarning = useCallback((message: string, title: string = 'Warning') => {
        showDialog(title, message, 'warning');
    }, [showDialog]);

    const showInfo = useCallback((message: string, title: string = 'Information') => {
        showDialog(title, message, 'info');
    }, [showDialog]);

    const showSuccess = useCallback((message: string, title: string = 'Success') => {
        showDialog(title, message, 'info');
    }, [showDialog]);

    /** Modal error: 403 / permission → unified 权限不足; otherwise API message or fallback. */
    const showApiError = useCallback((error: unknown, fallbackMessage: string, title: string = 'Error') => {
        showError(resolveLoadFailureMessage(error, fallbackMessage), title);
    }, [showError]);

    return {
        dialogConfig,
        showDialog,
        showError,
        showApiError,
        showWarning,
        showInfo,
        showSuccess,
        closeDialog
    };
};
