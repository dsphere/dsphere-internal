import React from 'react';
import { Trash2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { createPortal } from 'react-dom';

interface DeleteConfirmationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title?: string;
    message?: string;
}

const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    title,
    message
}) => {
    const { t } = useLanguage();

    // Use props or fallback to translations
    const displayTitle = title || t('expense.deleteModal.claimTitle');
    const displayMessage = message || t('expense.deleteModal.claimMessage');

    if (!isOpen) return null;
    if (typeof document === 'undefined') return null;

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
                className="absolute inset-0 bg-black/30 backdrop-blur-sm transition-opacity z-[79]"
                onClick={onClose}
            />
            <div className="relative z-[80] bg-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-scale-in">
                <div className="flex flex-col items-center text-center space-y-4">
                    <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center text-red-600">
                        <Trash2 size={24} />
                    </div>

                    <h3 className="text-xl font-bold text-gray-800">{displayTitle}</h3>

                    <p className="text-gray-500">
                        {displayMessage}
                    </p>

                    <div className="flex gap-3 w-full mt-4">
                        <button
                            onClick={onClose}
                            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors font-medium"
                        >
                            {t('expense.common.cancel')}
                        </button>
                        <button
                            onClick={onConfirm}
                            className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium shadow-sm"
                        >
                            {t('expense.common.delete')}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default DeleteConfirmationModal;
