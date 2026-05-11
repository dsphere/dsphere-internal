
import React from 'react';
import { AlertTriangle, Info, Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../contexts/useLanguage';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel?: () => void;
  variant?: 'danger' | 'warning' | 'info';
  confirmText?: string;
  cancelText?: string;
  children?: React.ReactNode;
  /** Full className for the fixed overlay (e.g. higher z-index above drawers at z-80). */
  overlayClassName?: string;
  isLoading?: boolean;
}

export const CONFIRM_DIALOG_OVERLAY_CLASSNAME =
  'fixed inset-0 z-[10000] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-fade-in';

const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  variant = 'danger',
  confirmText,
  cancelText,
  children,
  overlayClassName,
  isLoading = false
}) => {
  const { t } = useLanguage();

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const getStyles = () => {
    switch (variant) {
      case 'warning':
        return {
          iconBg: 'bg-orange-100',
          iconColor: 'text-orange-600',
          confirmBtn: 'bg-blue-600 hover:bg-blue-700',
          icon: <AlertTriangle size={24} />
        };
      case 'info':
        return {
          iconBg: 'bg-blue-100',
          iconColor: 'text-blue-600',
          confirmBtn: 'bg-blue-600 hover:bg-blue-700',
          icon: <Info size={24} />
        };
      case 'danger':
      default:
        return {
          iconBg: 'bg-red-100',
          iconColor: 'text-red-600',
          confirmBtn: 'bg-red-600 hover:bg-red-700',
          icon: <AlertTriangle size={24} />
        };
    }
  };

  const styles = getStyles();

  return createPortal(
    <div className={overlayClassName ?? CONFIRM_DIALOG_OVERLAY_CLASSNAME}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all scale-100">
        <div className={`flex items-center gap-3 ${styles.iconColor} mb-4`}>
          <div className={`p-2 ${styles.iconBg} rounded-full`}>
            {styles.icon}
          </div>
          <h3 className="text-xl font-bold">{title}</h3>
        </div>
        <p className="text-gray-600 mb-6 whitespace-pre-wrap break-words [overflow-wrap:anywhere] max-h-[50vh] overflow-y-auto pr-1">
          {message}
        </p>
        {children ? <div className="mb-6">{children}</div> : null}
        <div className="flex justify-end gap-3">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={isLoading}
              className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {cancelText || t('dialog.cancel.btn')}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`px-4 py-2 text-white rounded-lg font-medium transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 ${styles.confirmBtn}`}
          >
            {isLoading ? <Loader2 size={16} className="animate-spin" /> : null}
            {confirmText || (variant === 'warning' ? t('dialog.ok.btn') : t('dialog.confirm.btn'))}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmDialog;
