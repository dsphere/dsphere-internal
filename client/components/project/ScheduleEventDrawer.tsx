import React, { useState, useEffect, useRef } from 'react';
import { Save, Calendar, Clock } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import DatePicker from '../uicontrols/DatePicker';
import RichTextEditor from '../uicontrols/RichTextEditor';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface ScheduleEventDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: {
        id?: string;
        title: string;
        start_date: string;
        end_date: string;
        type: string;
        description: string;
    } | null;
    onSave: (data: any) => Promise<void>;
    eventTypes: string[];
    selectedDate?: Date | null;
    readOnly?: boolean;
}

const formatLocalDate = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const ScheduleEventDrawer: React.FC<ScheduleEventDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave,
    eventTypes,
    selectedDate,
    readOnly = false
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [isSaving, setIsSaving] = useState(false);
    const [formData, setFormData] = useState({
        title: '',
        start_date: '',
        end_date: '',
        type: eventTypes[0],
        description: ''
    });

    const lastLoadedIdRef = useRef<string | null>(null);

    useEffect(() => {
        const currentId = initialData?.id || null;

        // Always update if the ID changed or if we're opening for the first time
        if (isOpen && (lastLoadedIdRef.current !== currentId)) {
            lastLoadedIdRef.current = currentId;

            if (initialData) {
                // Edit mode - populate with existing event data
                setFormData({
                    title: initialData.title || '',
                    start_date: initialData.start_date || '',
                    end_date: initialData.end_date || '',
                    type: initialData.type || eventTypes[0],
                    description: initialData.description || ''
                });
            } else {
                // New event mode - reset to defaults
                const defaultDate = selectedDate ? formatLocalDate(selectedDate) : '';
                setFormData({
                    title: '',
                    start_date: defaultDate,
                    end_date: defaultDate,
                    type: eventTypes[0],
                    description: ''
                });
            }
        }

        // Reset ref when drawer closes
        if (!isOpen) {
            lastLoadedIdRef.current = null;
        }
    }, [isOpen, initialData, eventTypes, selectedDate]);

    const handleSubmit = async () => {
        if (readOnly) return;
        if (!formData.title || !formData.start_date) {
            showDialog(
                t('dialog.warning.title'),
                t('project.schedule.alert.required'),
                'warning',
                closeDialog,
                t('dialog.ok.btn')
            );
            return;
        }

        setIsSaving(true);
        try {
            await onSave(formData);
            onClose();
        } catch (error) {
            console.error('Failed to save schedule event:', error);
            showDialog(
                t('common.error'),
                t('project.schedule.alert.saveFailed'),
                'danger',
                closeDialog,
                t('dialog.ok.btn')
            );
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={initialData?.id ? t('project.schedule.edit') : t('project.schedule.new')}
                subtitle={t('project.schedule.description')}
                widthClass="w-full md:w-[600px]"
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel'),
                        onClick: onClose,
                        disabled: isSaving,
                        variant: 'secondary',
                    },
                    ...(!readOnly ? [{
                        id: 'save',
                        label: isSaving ? t('common.saving') : t('common.save'),
                        onClick: handleSubmit,
                        disabled: isSaving || !formData.title || !formData.start_date,
                        icon: <Save size={16} />,
                        variant: 'primary' as const,
                    }] : []),
                ]}
            >
                <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.schedule.form.title')} <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="text"
                            value={formData.title}
                            onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                            placeholder={t('project.schedule.placeholder.title')}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                            disabled={readOnly}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.schedule.form.type')} <span className="text-red-500">*</span>
                        </label>
                        <select
                            value={formData.type}
                            onChange={(e) => setFormData(prev => ({ ...prev, type: e.target.value }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                            disabled={readOnly}
                        >
                            {eventTypes.map(type => (
                                <option key={type} value={type}>{t(`project.schedule.eventType.${type}`) || type}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            <Calendar size={14} className="inline mr-1" />
                            {t('project.schedule.form.startDate')} <span className="text-red-500">*</span>
                        </label>
                        <DatePicker
                            value={formData.start_date}
                            onChange={(date) => {
                                if (readOnly) return;
                                setFormData(prev => ({ ...prev, start_date: date }));
                            }}
                            placeholder={t('project.schedule.placeholder.startDate')}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            <Clock size={14} className="inline mr-1" />
                            {t('project.schedule.form.endDate')}
                        </label>
                        <DatePicker
                            value={formData.end_date}
                            onChange={(date) => {
                                if (readOnly) return;
                                setFormData(prev => ({ ...prev, end_date: date }));
                            }}
                            placeholder={t('project.schedule.placeholder.endDate')}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.schedule.form.description')}
                        </label>
                        <RichTextEditor
                            value={formData.description}
                            onChange={(html) => {
                                if (readOnly) return;
                                setFormData(prev => ({ ...prev, description: html }));
                            }}
                            placeholder={t('project.schedule.placeholder.description')}
                            className="min-h-[200px]"
                        />
                    </div>
                </div>
            </StandardDrawer>

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default ScheduleEventDrawer;
