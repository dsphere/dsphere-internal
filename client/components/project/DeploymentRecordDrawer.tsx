import React, { useState, useEffect, useRef } from 'react';
import { Save, Calendar } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import DatePicker from '../uicontrols/DatePicker';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface DeploymentRecordDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: {
        id?: string;
        environment: string;
        date: string;
        members: number[];
        comments: string;
    } | null;
    onSave: (data: any) => Promise<void>;
    members: any[];
    environments: string[];
}

// Display name mapping
const ENVIRONMENT_DISPLAY_NAMES: Record<string, string> = {
    'Customized_IDC': 'Customized IDC',
    'Aliyun': 'Aliyun',
    'AWS': 'AWS',
    'Tencent_Cloud': 'Tencent Cloud',
    'Baidu_Cloud': 'Baidu Cloud'
};

const DeploymentRecordDrawer: React.FC<DeploymentRecordDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave,
    members,
    environments
}) => {
    const { t } = useLanguage();
    const lastSyncedRecordIdRef = useRef<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [formData, setFormData] = useState({
        environment: environments[0],
        date: '',
        members: [] as number[],
        comments: ''
    });

    useEffect(() => {
        if (!isOpen) {
            lastSyncedRecordIdRef.current = null;
            return;
        }
        const incomingId = initialData?.id ?? null;
        if (lastSyncedRecordIdRef.current === incomingId) return;

        if (initialData) {
            setFormData({
                environment: initialData.environment || environments[0],
                date: initialData.date || '',
                members: initialData.members || [],
                comments: initialData.comments || ''
            });
            lastSyncedRecordIdRef.current = initialData.id ?? null;
        } else {
            setFormData({
                environment: environments[0],
                date: '',
                members: [],
                comments: ''
            });
            lastSyncedRecordIdRef.current = null;
        }
    }, [isOpen, initialData, environments]);

    const handleSubmit = async () => {
        setIsSaving(true);
        try {
            await onSave(formData);
            onClose();
        } catch (error) {
            console.error('Failed to save deployment record:', error);
        } finally {
            setIsSaving(false);
        }
    };

    const title = initialData?.id ? t('project.deployment.edit') : t('project.deployment.new');

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            subtitle={t('project.deployment.description')}
            headerGradientClass="bg-gradient-to-r from-green-600 to-green-700"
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
                    disabled: isSaving || !formData.environment,
                    icon: <Save size={16} />,
                    className: '!bg-green-600 hover:!bg-green-700 !shadow-none'
                }
            ]}
        >
            <div className="space-y-6">
                {/* Environment */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('project.deployment.form.environment')} <span className="text-red-500">*</span>
                    </label>
                    <select
                        value={formData.environment}
                        onChange={(e) => setFormData(prev => ({ ...prev, environment: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                    >
                        {environments.map(env => (
                            <option key={env} value={env}>{t(`project.deployment.env.${env}`) || ENVIRONMENT_DISPLAY_NAMES[env] || env}</option>
                        ))}
                    </select>
                </div>

                {/* Date */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        <Calendar size={14} className="inline mr-1" />
                        {t('project.deployment.form.date')}
                    </label>
                    <DatePicker
                        value={formData.date}
                        onChange={(date) => setFormData(prev => ({ ...prev, date }))}
                        placeholder={t('project.deployment.placeholder.date')}
                    />
                </div>

                {/* Members */}
                <MemberMultiSelect
                    members={members}
                    selectedIds={formData.members}
                    onChange={(ids) => setFormData(prev => ({ ...prev, members: ids as number[] }))}
                    label={t('project.deployment.form.members')}
                    placeholder={t('project.deployment.placeholder.members')}
                />

                {/* Comments */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('project.deployment.form.comments')}
                    </label>
                    <RichTextEditor
                        value={formData.comments}
                        onChange={(html) => setFormData(prev => ({ ...prev, comments: html }))}
                        placeholder={t('project.deployment.placeholder.comments')}
                        className="min-h-[200px]"
                    />
                </div>
            </div>
        </StandardDrawer>
    );
};

export default DeploymentRecordDrawer;
