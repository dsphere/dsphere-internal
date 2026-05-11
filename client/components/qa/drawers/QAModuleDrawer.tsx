import React, { useState, useEffect } from 'react';
import { Loader2, Save } from 'lucide-react';
import { QAModule } from '../../../types';
import { api } from '../../../services/api';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface QAModuleDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    mode: 'create' | 'edit';
    module: QAModule | null;
    parentId: string | null;
    productLineId: string;
    t: (key: string) => string;
    onSaved: () => void;
}

const QAModuleDrawer: React.FC<QAModuleDrawerProps> = ({
    isOpen,
    onClose,
    mode,
    module,
    parentId,
    productLineId,
    t,
    onSaved,
}) => {
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (isOpen) {
            if (mode === 'edit' && module) {
                setName(module.name || '');
                setDescription(module.description || '');
            } else {
                setName('');
                setDescription('');
            }
        }
    }, [isOpen, mode, module]);

    const handleSave = async () => {
        const trimmedName = name.trim();
        if (!trimmedName) return;
        try {
            setSaving(true);
            if (mode === 'edit' && module) {
                await api.updateQAModule(module.id, {
                    name: trimmedName,
                    description: description.trim() || undefined,
                });
            } else {
                const plId = productLineId || module?.productLineId || '';
                if (!plId) return;
                await api.createQAModule({
                    productLineId: plId,
                    parentId: parentId || null,
                    name: trimmedName,
                    description: description.trim() || undefined,
                });
            }
            onSaved();
        } catch (err) {
            console.error('Failed to save QA module:', err);
        } finally {
            setSaving(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={mode === 'edit' ? t('qa.modules.drawer.editTitle') : t('qa.modules.drawer.createTitle')}
            widthClass="SmallDrawerWidth"
            footer={(
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-6 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                    >
                        {t('qa.modules.drawer.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || !name.trim()}
                        className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium flex items-center gap-2 disabled:opacity-50"
                    >
                        {saving ? (
                            <>
                                <Loader2 className="animate-spin" size={18} />
                                {t('qa.modules.drawer.save')}
                            </>
                        ) : (
                            <>
                                <Save size={18} />
                                {t('qa.modules.drawer.save')}
                            </>
                        )}
                    </button>
                </>
            )}
        >
            <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                            {t('qa.modules.drawer.name')} <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder={t('qa.modules.drawer.name')}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            autoFocus
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                            {t('qa.modules.drawer.description')}
                        </label>
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder={t('qa.modules.drawer.description')}
                            rows={4}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                        />
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default QAModuleDrawer;
