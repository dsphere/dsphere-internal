import React from 'react';

type StepDrawerFooterProps = {
    editingStepIndex: number | null;
    onDelete: () => void;
    onCancel: () => void;
    onSave: () => void;
    t: (key: string) => string;
};

const StepDrawerFooter: React.FC<StepDrawerFooterProps> = ({
    editingStepIndex,
    onDelete,
    onCancel,
    onSave,
    t
}) => (
    <div className="w-full flex items-center justify-between gap-3">
        <div>
            {editingStepIndex != null && (
                <button
                    type="button"
                    onClick={onDelete}
                    className="px-6 py-2 border border-red-200 text-red-600 bg-red-50 rounded-lg hover:bg-red-100 transition-colors font-medium"
                >
                    {t('common.delete')}
                </button>
            )}
        </div>
        <div className="flex items-center gap-3">
            <button
                type="button"
                onClick={onCancel}
                className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
            >
                {t('common.cancel')}
            </button>
            <button
                type="button"
                onClick={onSave}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
            >
                {t('common.save')}
            </button>
        </div>
    </div>
);

export default StepDrawerFooter;

