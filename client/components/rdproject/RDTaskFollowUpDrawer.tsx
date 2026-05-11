import React, { useState, useEffect } from 'react';
import { RDTask, RDTaskFollowUp } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { Save, MessageSquare } from 'lucide-react';
import RichTextEditor from '../uicontrols/RichTextEditor';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface RDTaskFollowUpDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    task?: RDTask | null;
    followUp?: RDTaskFollowUp | null; // If provided, editing. Else creating.
    onSave: (content: string, followUpId?: string) => Promise<void>;
}

const RDTaskFollowUpDrawer: React.FC<RDTaskFollowUpDrawerProps> = ({
    isOpen,
    onClose,
    task,
    followUp,
    onSave
}) => {
    const { t } = useLanguage();
    const [content, setContent] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setContent(followUp?.content || '');
        } else {
            setContent('');
        }
    }, [isOpen, followUp]);

    const handleSave = async () => {
        if (!content || content === '<p><br></p>') return;

        setIsSaving(true);
        try {
            await onSave(content, followUp?.id);
            onClose();
        } catch (error) {
            console.error('Failed to save follow-up:', error);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={followUp ? (t('rdtask.followup.edit') || 'Edit Follow-up') : (t('rdtask.followup.add') || 'Add Follow-up')}
            subtitle={task?.title || ''}
            headerIcon={<MessageSquare size={24} />}
            widthClass="MiddleDrawerWidth"
            zIndexClass="z-[90]"
            backdropZIndexClass="z-[80]"
            footerRightActions={[
                { id: 'cancel', label: t('common.cancel') || 'Cancel', onClick: onClose, variant: 'secondary' },
                {
                    id: 'save',
                    label: isSaving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
                    onClick: handleSave,
                    variant: 'primary',
                    disabled: isSaving || !content || content === '<p><br></p>',
                    icon: <Save size={18} />,
                },
            ]}
        >
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex flex-col" style={{ minHeight: '300px' }}>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('rdtask.followup.content') || 'Content'}
                </label>
                <div className="flex-1 border rounded-lg overflow-hidden flex flex-col">
                    <RichTextEditor
                        value={content}
                        onChange={setContent}
                        placeholder={t('rdtask.drawer.followup.placeholder') || 'Enter follow-up details...'}
                        className="h-full flex-1"
                    />
                </div>
            </div>
        </StandardDrawer>
    );
};

export default RDTaskFollowUpDrawer;
