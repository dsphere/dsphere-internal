import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Mail, X } from 'lucide-react';
import { platformAdminService } from '../services/platformAdminService';
import UiButton from '../../components/uicontrols/UiButton';
import PlainTextInput from '../../components/uicontrols/PlainTextInput';
import { useLanguage } from '../i18n/useLanguage';

type OtpRequest =
  | { action: 'delete'; targetType: 'tenant' | 'op_user'; targetId: string; title: string }
  | { action: 'plan_write'; planId: number; title: string };

interface ActionOtpModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (code: string) => void;
  request: OtpRequest | null;
  /** @default false */
  isSubmitting?: boolean;
  className?: string;
}

/**
 * Request email OTP, then let the user enter the 6-digit code to confirm a sensitive action.
 */
export default function ActionOtpModal({ open, onClose, onConfirm, request, isSubmitting = false, className }: ActionOtpModalProps) {
  const [code, setCode] = useState('');
  const [sendState, setSendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [sendError, setSendError] = useState<string | null>(null);
  const { t } = useLanguage();

  if (!open || !request) return null;
  if (typeof document === 'undefined') return null;

  async function handleSend() {
    const r = request;
    if (!r) return;
    setSendState('sending');
    setSendError(null);
    try {
      if (r.action === 'delete') {
        await platformAdminService.sendActionConfirmation({
          action: 'delete',
          targetType: r.targetType,
          targetId: r.targetId
        });
      } else if (r.action === 'plan_write') {
        await platformAdminService.sendActionConfirmation({
          action: 'plan_write',
          planId: r.planId
        });
      }
      setSendState('sent');
    } catch (e: unknown) {
      setSendState('error');
      setSendError(e instanceof Error ? e.message : 'Failed to send code');
    }
  }

  function handleSubmit() {
    const c = String(code || '').trim();
    if (!/^\d{6}$/.test(c)) {
      return;
    }
    onConfirm(c);
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-bold text-gray-900">{request.title}</h3>
          <UiButton
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-gray-500 hover:bg-gray-100"
            aria-label="Close"
          >
            <X size={20} />
          </UiButton>
        </div>
        <p className="text-sm text-gray-600">
          {t('otp.description')}
        </p>
        {sendState === 'error' && sendError && (
          <p className="text-sm text-red-600 border border-red-200 bg-red-50 rounded-lg px-3 py-2">{sendError}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <UiButton
            type="button"
            onClick={handleSend}
            disabled={sendState === 'sending' || isSubmitting}
            className="inline-flex items-center gap-2 bg-blue-600 text-white rounded-lg px-3 py-2 text-sm"
          >
            <Mail size={16} />
            {sendState === 'sending' ? t('otp.sending') : sendState === 'sent' ? t('otp.resendCode') : t('otp.sendCode')}
          </UiButton>
          {sendState === 'sent' && <span className="text-sm text-green-600 self-center">{t('otp.codeSent')}</span>}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('otp.codeLabel')}</label>
          <PlainTextInput
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            className="w-full max-w-xs border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            maxLength={6}
            autoComplete="one-time-code"
            inputMode="numeric"
            disabled={isSubmitting}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <UiButton
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
            disabled={isSubmitting}
          >
            {t('common.cancel')}
          </UiButton>
          <UiButton
            type="button"
            onClick={handleSubmit}
            disabled={!/^\d{6}$/.test(code.trim()) || isSubmitting}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            {isSubmitting ? t('otp.confirming') : t('common.confirm')}
          </UiButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
