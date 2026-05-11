import React, { useState, useEffect } from 'react';
import { Save, Upload, Link as LinkIcon, FileUp } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import type { Contact, SalesMember } from '../../types';
import StandardFileUploadCard from '../uicontrols/StandardFileUploadCard';
import StandardDrawer from '../uicontrols/StandardDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useDialog } from '../../hooks/useDialog';

interface ProjectDocumentDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: any | null;
    onSave: (data: any, file?: File) => Promise<void>;
    contacts?: Contact[];
    members?: SalesMember[];
    labelOverrides?: {
        addTitle?: string;
        editTitle?: string;
        description?: string;
        nameLabel?: string;
        typeLabel?: string;
        saveLabel?: string;
        namePlaceholder?: string;
        commentsPlaceholder?: string;
        uploadMaxSize?: string;
        previewButtonLabel?: string;
        removeButtonLabel?: string;
        emptyStateLabel?: string;
        uploadedFilesLabel?: string;
        dragDropText?: string;
        encryptingUploadingText?: string;
    };
    typeOptions?: { value: string; label: string }[];
}

const DOCUMENT_TYPES = [
    'Product',
    'Technical',
    'Changelog',
    'User_Manual',
    'Software',
    'Other'
];

const ProjectDocumentDrawer: React.FC<ProjectDocumentDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave,
    labelOverrides,
    typeOptions,
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showError, showWarning, closeDialog } = useDialog();
    const [isSaving, setIsSaving] = useState(false);
    const [sourceType, setSourceType] = useState<'Upload' | 'URL'>('Upload');
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [formData, setFormData] = useState({
        name: '',
        type: 'Other',
        url: '',
        comments: ''
    });

    const defaultType = typeOptions?.[0]?.value ?? 'Other';

    useEffect(() => {
        if (!isOpen) {
            setSelectedFile(null);
            return;
        }

        if (initialData) {
            setFormData({
                name: initialData.name || '',
                type: initialData.type || defaultType,
                url: initialData.url || '',
                comments: initialData.comments || ''
            });
            setSourceType(initialData.sourceType || initialData.source_type || 'Upload');
            setSelectedFile(null);
            return;
        }

        setFormData({
            name: '',
            type: defaultType,
            url: '',
            comments: ''
        });
        setSourceType('Upload');
        setSelectedFile(null);
    }, [isOpen, initialData, defaultType]);

    const handleFileChange = (file: File | null) => {
        if (file) {
            setSelectedFile(file);
            // Auto-fill name from filename if empty
            if (!formData.name) {
                setFormData(prev => ({ ...prev, name: file.name }));
            }
            return;
        }
        setSelectedFile(null);
    };

    const handleSubmit = async () => {
        // Validation
        if (!formData.name.trim()) {
            showWarning(t('project.documents.alert.nameRequired'));
            return;
        }

        if (sourceType === 'Upload' && !selectedFile && !initialData) {
            showWarning(t('project.documents.alert.fileRequired'));
            return;
        }

        if (sourceType === 'URL' && !formData.url.trim()) {
            showWarning(t('project.documents.alert.urlRequired'));
            return;
        }


        setIsSaving(true);
        try {
            await onSave({ ...formData, sourceType }, selectedFile || undefined);
            onClose();
        } catch (error) {
            console.error('Failed to save document:', error);
            showError(t('project.documents.alert.saveFailed'));
        } finally {
            setIsSaving(false);
        }
    };

    const drawerTitle = initialData?.id
        ? (labelOverrides?.editTitle || t('project.documents.edit'))
        : (labelOverrides?.addTitle || t('project.documents.add'));

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={drawerTitle}
                subtitle={labelOverrides?.description || t('project.documents.description')}
                headerIcon={<FileUp size={22} />}
                headerGradientClass="bg-gradient-to-r from-teal-600 to-teal-700"
                widthClass="md:w-[640px]"
                footerRightActions={[
                    {
                        label: t('common.cancel'),
                        onClick: onClose,
                        variant: 'secondary',
                        disabled: isSaving,
                    },
                    {
                        label: isSaving ? t('common.saving') : (labelOverrides?.saveLabel || t('project.documents.save')),
                        onClick: handleSubmit,
                        variant: 'primary',
                        disabled: isSaving,
                        icon: <Save size={16} />,
                        className: 'bg-teal-600 hover:bg-teal-700',
                    },
                ]}
            >
                <div className="space-y-6">
                    {!initialData && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('project.documents.form.sourceType')}
                            </label>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setSourceType('Upload')}
                                    className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 transition-all ${sourceType === 'Upload'
                                        ? 'bg-teal-50 border-teal-500 text-teal-700'
                                        : 'bg-white border-gray-200 text-gray-600 hover:border-teal-300'
                                        }`}
                                >
                                    <Upload size={20} />
                                    <span className="font-medium">{t('project.documents.source.upload')}</span>
                                </button>
                                <button
                                    onClick={() => setSourceType('URL')}
                                    className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 transition-all ${sourceType === 'URL'
                                        ? 'bg-teal-50 border-teal-500 text-teal-700'
                                        : 'bg-white border-gray-200 text-gray-600 hover:border-teal-300'
                                        }`}
                                >
                                    <LinkIcon size={20} />
                                    <span className="font-medium">{t('project.documents.source.url')}</span>
                                </button>
                            </div>
                        </div>
                    )}

                    {sourceType === 'Upload' && !initialData && (
                        <StandardFileUploadCard
                            label={t('project.documents.form.file')}
                            required
                            selectedFile={selectedFile}
                            onFileChange={handleFileChange}
                            promptText={t('project.documents.upload.prompt')}
                            helperText={labelOverrides?.uploadMaxSize || t('project.documents.upload.maxSize')}
                            previewButtonLabel={labelOverrides?.previewButtonLabel || t('common.preview')}
                            removeButtonLabel={labelOverrides?.removeButtonLabel || t('common.delete')}
                            emptyStateLabel={labelOverrides?.emptyStateLabel || t('project.documents.empty') || 'No uploaded files yet'}
                            listTitle={labelOverrides?.uploadedFilesLabel || t('project.documents.documents')}
                            dragDropText={labelOverrides?.dragDropText}
                            encryptingUploadingText={labelOverrides?.encryptingUploadingText}
                        />
                    )}

                    {sourceType === 'URL' && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('project.documents.form.url')} <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="url"
                                value={formData.url}
                                onChange={(e) => setFormData(prev => ({ ...prev, url: e.target.value }))}
                                placeholder="https://example.com/document.pdf"
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                            />
                            <p className="mt-1 text-xs text-gray-500">
                                {t('project.documents.url.hint')}
                            </p>
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {labelOverrides?.nameLabel || t('project.documents.form.name')} <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="text"
                            value={formData.name}
                            onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                            placeholder={labelOverrides?.namePlaceholder || t('project.documents.placeholder.name')}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {labelOverrides?.typeLabel || t('project.documents.form.type')} <span className="text-red-500">*</span>
                        </label>
                        <select
                            value={formData.type}
                            onChange={(e) => setFormData(prev => ({ ...prev, type: e.target.value }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                        >
                            {typeOptions
                                ? typeOptions.map(opt => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))
                                : DOCUMENT_TYPES.map(type => (
                                    <option key={type} value={type}>
                                        {t(`project.documents.type.${type}`)}
                                    </option>
                                ))
                            }
                        </select>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.documents.form.comments')}
                        </label>
                        <textarea
                            value={formData.comments}
                            onChange={(e) => setFormData(prev => ({ ...prev, comments: e.target.value }))}
                            placeholder={labelOverrides?.commentsPlaceholder || t('project.documents.placeholder.comments')}
                            rows={4}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent resize-none"
                        />
                    </div>
                </div>
            </StandardDrawer>
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default ProjectDocumentDrawer;
