import React from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

type MailboxActionToastType = 'success' | 'error';

interface MailboxActionToastProps {
  type: MailboxActionToastType;
  message: string;
  onClose: () => void;
}

const MailboxActionToast: React.FC<MailboxActionToastProps> = ({ type, message, onClose }) => {
  const isSuccess = type === 'success';
  return (
    <div
      role={isSuccess ? 'status' : 'alert'}
      aria-live={isSuccess ? 'polite' : 'assertive'}
      className={`fixed bottom-4 right-4 z-[130] max-w-xs rounded-lg border px-3 py-2 shadow-lg backdrop-blur-sm ${
        isSuccess
          ? 'border-green-200 bg-green-50/95 text-green-800'
          : 'border-red-200 bg-red-50/95 text-red-800'
      }`}
    >
      <div className="flex items-start gap-2">
        <div className="mt-0.5 shrink-0">
          {isSuccess ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
        </div>
        <div className="flex-1 text-xs leading-5">{message}</div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded p-0.5 text-current/70 hover:bg-black/5 hover:text-current"
          aria-label="Dismiss action message"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  );
};

export default MailboxActionToast;
