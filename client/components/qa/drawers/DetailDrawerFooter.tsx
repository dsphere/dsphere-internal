import React from 'react';
import { Save, Trash2 } from 'lucide-react';

type DetailDrawerFooterProps = {
    isNew: boolean;
    deleting: boolean;
    saving: boolean;
    onDelete: () => void;
    onSave: () => void;
    t: (key: string) => string;
};

const DetailDrawerFooter: React.FC<DetailDrawerFooterProps> = ({
    isNew,
    deleting,
    saving,
    onDelete,
    onSave,
    t
}) => (
    <div className="p-6 border-t border-gray-100 bg-gray-50 shrink-0 flex items-center justify-between gap-3">
        <div>
            {!isNew ? (
                <button
                    type="button"
                    onClick={onDelete}
                    disabled={deleting}
                    className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors text-sm font-medium disabled:opacity-60"
                >
                    <Trash2 size={16} />
                    {t('common.delete')}
                </button>
            ) : null}
        </div>
        <div className="flex items-center gap-3">
            <button
                type="button"
                onClick={onSave}
                disabled={saving}
                className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-60"
            >
                <Save size={16} />
                {saving ? `${t('common.saving') || 'Saving...'}` : t('common.save')}
            </button>
        </div>
    </div>
);

export default DetailDrawerFooter;

