import React, { useState, useEffect } from 'react';
import { Save, Calendar } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import DatePicker from '../uicontrols/DatePicker';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface BusinessPlanDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: {
        id?: string;
        stage: string;
        date: string;
        member: string;
        comments: string;
    } | null;
    onSave: (data: any) => Promise<void>;
    members: any[];
    stages: string[];
}

const BusinessPlanDrawer: React.FC<BusinessPlanDrawerProps> = ({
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
        member: '',
        comments: ''
    });

    useEffect(() => {
        if (isOpen && initialData) {
            setFormData({
                stage: initialData.stage || stages[0],
                date: initialData.date || '',
                member: initialData.member || '',
                comments: initialData.comments || ''
            });
        } else if (isOpen && !initialData) {
            // Reset for new record
            setFormData({
                stage: stages[0],
                date: '',
                member: '',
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
            console.error('Failed to save business plan record:', error);
        } finally {
            setIsSaving(false);
        }
    };

    const title = initialData?.id ? t('project.businessPlan.edit') : t('project.businessPlan.new');

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            subtitle={t('project.businessPlan.description')}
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
                        {t('project.businessPlan.form.stage')} <span className="text-red-500">*</span>
                    </label>
                    <select
                        value={formData.stage}
                        onChange={(e) => setFormData(prev => ({ ...prev, stage: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    >
                        {stages.map(stage => (
                            <option key={stage} value={stage}>{t(`project.businessPlan.stage.${stage}`) || stage}</option>
                        ))}
                    </select>
                </div>

                {/* Date */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        <Calendar size={14} className="inline mr-1" />
                        {t('project.businessPlan.form.date')}
                    </label>
                    <DatePicker
                        value={formData.date}
                        onChange={(date) => setFormData(prev => ({ ...prev, date }))}
                        placeholder={t('project.businessPlan.placeholder.date')}
                    />
                </div>

                {/* Member */}
                <MemberSingleSelect
                    members={members}
                    selectedId={formData.member}
                    onChange={(id) => setFormData(prev => ({ ...prev, member: id as string }))}
                    label={t('project.businessPlan.form.member')}
                    placeholder={t('project.businessPlan.placeholder.member')}
                />

                {/* Comments */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('project.businessPlan.form.comments')}
                    </label>
                    <RichTextEditor
                        value={formData.comments}
                        onChange={(html) => setFormData(prev => ({ ...prev, comments: html }))}
                        placeholder={t('project.businessPlan.placeholder.comments')}
                        className="min-h-[200px]"
                    />
                </div>
            </div>
        </StandardDrawer>
    );
};

export default BusinessPlanDrawer;
