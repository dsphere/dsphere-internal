import React, { useState, useEffect } from 'react';
import { Save, Calendar } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import DatePicker from '../uicontrols/DatePicker';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface POCTrialDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: {
        id?: string;
        stage: string;
        date: string;
        members: number[];
        comments: string;
    } | null;
    onSave: (data: any) => Promise<void>;
    members: any[];
    stages: string[];
}

const POCTrialDrawer: React.FC<POCTrialDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave,
    members,
    stages
}) => {
    const { t } = useLanguage();
    const [isSaving, setIsSaving] = useState(false);
    const [formData, setFormData] = useState({
        stage: stages[0],
        date: '',
        members: [] as number[],
        comments: ''
    });

    useEffect(() => {
        if (isOpen && initialData) {
            setFormData({
                stage: initialData.stage || stages[0],
                date: initialData.date || '',
                members: initialData.members || [],
                comments: initialData.comments || ''
            });
        } else if (isOpen && !initialData) {
            // Reset for new record
            setFormData({
                stage: stages[0],
                date: '',
                members: [],
                comments: ''
            });
        }
    }, [isOpen, initialData, stages]);

    const handleSubmit = async () => {
        setIsSaving(true);
        try {
            await onSave(formData);
            onClose();
        } catch (error) {
            console.error('Failed to save POC trial:', error);
        } finally {
            setIsSaving(false);
        }
    };

    const title = initialData?.id ? t('project.poc.edit') : t('project.poc.new');

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            subtitle={t('project.poc.description')}
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('common.cancel'),
                    onClick: onClose,
                    variant: 'secondary',
                    disabled: isSaving
                },
                {
                    id: 'save',
                    label: isSaving ? t('common.saving') : t('common.save'),
                    onClick: handleSubmit,
                    variant: 'primary',
                    disabled: isSaving || !formData.stage,
                    icon: <Save size={16} />
                }
            ]}
        >
            <div className="space-y-6">
                {/* Stage */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('project.poc.form.stage')} <span className="text-red-500">*</span>
                    </label>
                    <select
                        value={formData.stage}
                        onChange={(e) => setFormData(prev => ({ ...prev, stage: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    >
                        {stages.map(stage => (
                            <option key={stage} value={stage}>{t(`project.poc.stage.${stage}`) || stage}</option>
                        ))}
                    </select>
                </div>

                {/* Date */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        <Calendar size={14} className="inline mr-1" />
                        {t('project.poc.form.date')}
                    </label>
                    <DatePicker
                        value={formData.date}
                        onChange={(date) => setFormData(prev => ({ ...prev, date }))}
                        placeholder={t('project.poc.placeholder.date')}
                    />
                </div>

                {/* Members */}
                <MemberMultiSelect
                    members={members}
                    selectedIds={formData.members}
                    onChange={(ids) => setFormData(prev => ({ ...prev, members: ids as number[] }))}
                    label={t('project.poc.form.members')}
                    placeholder={t('project.poc.placeholder.members')}
                />

                {/* Comments */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('project.poc.form.comments')}
                    </label>
                    <RichTextEditor
                        value={formData.comments}
                        onChange={(html) => setFormData(prev => ({ ...prev, comments: html }))}
                        placeholder={t('project.poc.placeholder.comments')}
                        className="min-h-[200px]"
                    />
                </div>
            </div>
        </StandardDrawer>
    );
};

export default POCTrialDrawer;
