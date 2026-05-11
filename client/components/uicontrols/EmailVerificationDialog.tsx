import React, { useState, useEffect } from 'react';
import { X, Mail, Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../contexts/useLanguage';

interface EmailVerificationDialogProps {
    isOpen: boolean;
    title: string;
    message: string;
    userEmail: string;
    confirmText?: string;
    onConfirm: (code: string) => Promise<void>;
    onCancel: () => void;
    onSendCode: () => Promise<void>;
}

const EmailVerificationDialog: React.FC<EmailVerificationDialogProps> = ({
    isOpen,
    title,
    message,
    userEmail,
    confirmText,
    onConfirm,
    onCancel,
    onSendCode
}) => {
    const { t } = useLanguage();
    const [code, setCode] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [isVerifying, setIsVerifying] = useState(false);
    const [codeSent, setCodeSent] = useState(false);
    const [countdown, setCountdown] = useState(0);

    useEffect(() => {
        if (!isOpen) {
            setCode('');
            setCodeSent(false);
            setCountdown(0);
        }
    }, [isOpen]);

    useEffect(() => {
        if (countdown > 0) {
            const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
            return () => clearTimeout(timer);
        }
    }, [countdown]);

    const handleSendCode = async () => {
        setIsSending(true);
        try {
            await onSendCode();
            setCodeSent(true);
            setCountdown(60);
        } catch (error) {
            console.error('Failed to send verification code', error);
        } finally {
            setIsSending(false);
        }
    };

    const handleVerify = async () => {
        if (!code.trim()) return;

        setIsVerifying(true);
        try {
            await onConfirm(code);
        } catch (error) {
            console.error('Verification failed', error);
        } finally {
            setIsVerifying(false);
        }
    };

    if (!isOpen) return null;
    if (typeof document === 'undefined') return null;

    return createPortal(
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[200] p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-md w-full animate-fade-in">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-gray-200">
                    <h3 className="text-xl font-bold text-gray-900">{title}</h3>
                    <button
                        onClick={onCancel}
                        className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
                    >
                        <X size={20} className="text-gray-500" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6 space-y-4">
                    <p className="text-gray-700">{message}</p>

                    {/* Email Display */}
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center gap-2">
                        <Mail size={18} className="text-blue-600" />
                        <span className="text-sm text-blue-900 font-medium">{userEmail}</span>
                    </div>

                    {/* Send Code Button */}
                    {!codeSent ? (
                        <button
                            onClick={handleSendCode}
                            disabled={isSending}
                            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isSending ? (
                                <>
                                    <Loader2 size={18} className="animate-spin" />
                                    {t('verification.sending')}
                                </>
                            ) : (
                                <>
                                    <Mail size={18} />
                                    {t('verification.sendCode')}
                                </>
                            )}
                        </button>
                    ) : (
                        <div className="space-y-3">
                            <p className="text-sm text-green-600 font-medium">
                                {t('verification.codeSent')}
                            </p>

                            {/* Code Input */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('verification.enterCode')}
                                </label>
                                <input
                                    type="text"
                                    value={code}
                                    onChange={(e) => setCode(e.target.value)}
                                    placeholder={t('verification.codePlaceholder')}
                                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-center text-lg tracking-widest font-mono"
                                    maxLength={6}
                                    autoFocus
                                />
                            </div>

                            {/* Resend Code */}
                            <div className="text-center">
                                {countdown > 0 ? (
                                    <p className="text-sm text-gray-500">
                                        {t('verification.resendIn')} {countdown}s
                                    </p>
                                ) : (
                                    <button
                                        onClick={handleSendCode}
                                        disabled={isSending}
                                        className="text-sm text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50"
                                    >
                                        {t('verification.resendCode')}
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                {codeSent && (
                    <div className="flex gap-3 p-6 border-t border-gray-200 bg-gray-50">
                        <button
                            onClick={onCancel}
                            className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 font-medium transition-colors"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            onClick={handleVerify}
                            disabled={!code.trim() || isVerifying}
                            className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            {isVerifying ? (
                                <>
                                    <Loader2 size={18} className="animate-spin" />
                                    {t('verification.verifying')}
                                </>
                            ) : (
                                confirmText || t('verification.confirmDelete')
                            )}
                        </button>
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
};

export default EmailVerificationDialog;
