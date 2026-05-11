import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { FileText, Download, Search, File, Image, FileSpreadsheet, FilePlus, ExternalLink, Loader2, Link as LinkIcon, Eye, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import ProjectDocumentDrawer from './ProjectDocumentDrawer';
import PDFPreviewModal from '../uicontrols/PDFPreviewModal';
import ImagePreviewOverlay from '../uicontrols/ImagePreviewOverlay';
import OfficeFilePreviewModal from '../uicontrols/OfficeFilePreviewModal';
import TextFilePreviewModal from '../uicontrols/TextFilePreviewModal';
import { Contact, SalesMember, CustomerDirectoryMember } from '../../types';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';

interface ProjectDrawerDocumentsProps {
    projectId: string;
}

const DOCUMENT_TYPES = [
    'Product',
    'Technical',
    'Changelog',
    'User_Manual',
    'Other'
];

const mapDirectoryMembersToSalesMembers = (members: CustomerDirectoryMember[]): SalesMember[] =>
    members.map((member) => ({
        id: String(member.id),
        name: member.name || '-',
        email: '',
        role: LOGGED_IN_USER_ROLE_NAME,
        roles: [LOGGED_IN_USER_ROLE_NAME],
        activeClients: 0,
        totalRevenue: 0,
        avatarUrl: member.avatarUrl || undefined,
        roleTitle: member.title || undefined,
        teamName: member.teamName || undefined
    }));

const ProjectDrawerDocuments: React.FC<ProjectDrawerDocumentsProps> = ({ projectId }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [searchParams, setSearchParams] = useSearchParams();
    const [documents, setDocuments] = useState<any[]>([]);
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [filterType, setFilterType] = useState<string>('all');
    const [documentToDelete, setDocumentToDelete] = useState<any>(null);
    const [deleting, setDeleting] = useState(false);

    const [pdfOpen, setPdfOpen] = useState(false);
    const [pdfUrl, setPdfUrl] = useState('');
    const [pdfTitle, setPdfTitle] = useState('');
    const [imgOpen, setImgOpen] = useState(false);
    const [imgUrl, setImgUrl] = useState('');
    const [imgAlt, setImgAlt] = useState('');
    const [officeOpen, setOfficeOpen] = useState(false);
    const [officeUrl, setOfficeUrl] = useState('');
    const [officeFileName, setOfficeFileName] = useState('');
    const [textOpen, setTextOpen] = useState(false);
    const [textUrl, setTextUrl] = useState('');
    const [textTitle, setTextTitle] = useState('');

    // URL State
    const documentId = searchParams.get('documentId');
    const isDrawerOpen = documentId !== null;

    const editingDocument = useMemo(() => 
        documentId && documentId !== 'new' 
            ? documents.find(d => d.id === documentId) || null 
            : null
    , [documents, documentId]);

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) {
                    next.delete(key);
                } else {
                    next.set(key, value);
                }
            });
            return next;
        }, { replace: true });
    };

    useEffect(() => {
        loadDocuments();
    }, [projectId]);

    const loadDocuments = async () => {
        try {
            setLoading(true);
            const [data, projectData, memberData] = await Promise.all([
                api.getProjectDocuments(projectId),
                api.getProjects(),
                api.getCustomerDirectoryMembers()
            ]);
            setDocuments(data || []);
            setMembers(mapDirectoryMembersToSalesMembers(memberData || []));

            const currentProject = (projectData || []).find((project) => project.id === projectId);
            if (currentProject?.customerId) {
                const customer = await api.getCustomerById(currentProject.customerId, { view: 'sales_project_detail' });
                setContacts(customer?.contacts || []);
            } else {
                setContacts([]);
            }
        } catch (error) {
            console.error('Failed to load documents:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (formData: any, file?: File) => {
        if (editingDocument?.id) {
            // Update existing
            const updated = await api.updateDocument(editingDocument.id, formData);
            setDocuments(prev => prev.map(d => d.id === editingDocument.id ? updated : d));
        } else {
            // Create new
            if (file) {
                // Upload file
                const created = await api.uploadDocument(projectId, file, formData);
                setDocuments(prev => [created, ...prev]);
            } else {
                // Add URL
                const created = await api.createUrlDocument(projectId, formData);
                setDocuments(prev => [created, ...prev]);
            }
        }
        updateParams({ documentId: null });
    };

    const handleDownload = (doc: any) => {
        if (doc.sourceType === 'URL') {
            window.open(doc.url, '_blank');
        } else if (doc.filePath) {
            window.open(buildInlineOssPreviewUrl(doc.filePath, doc.name), '_blank');
        }
    };

    const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'];
    const OFFICE_EXT = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
    const TEXT_EXT = ['txt', 'log', 'md', 'csv', 'json', 'xml', 'yml', 'yaml', 'ini', 'cfg', 'conf', 'sh', 'bat', 'env', 'html', 'htm', 'css', 'js', 'ts', 'sql'];

    const getExtFromName = (name: string): string => {
        const parts = name.split('.');
        return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
    };

    const handlePreview = useCallback((doc: any) => {
        if (!doc.filePath && doc.sourceType !== 'URL') return;

        const path = doc.sourceType === 'URL' ? doc.url : doc.filePath;
        if (!path) return;
        const inlineUrl = doc.sourceType === 'URL' ? path : buildInlineOssPreviewUrl(path, doc.name);
        const ext = getExtFromName(doc.name || '');

        if (ext === 'pdf' || doc.fileType === 'pdf') {
            setPdfUrl(inlineUrl);
            setPdfTitle(doc.name);
            setPdfOpen(true);
            return;
        }
        if (IMAGE_EXT.includes(ext) || doc.fileType === 'img') {
            setImgUrl(inlineUrl);
            setImgAlt(doc.name);
            setImgOpen(true);
            return;
        }
        if (OFFICE_EXT.includes(ext) || ['doc', 'xls', 'ppt'].includes(doc.fileType || '')) {
            setOfficeUrl(inlineUrl);
            setOfficeFileName(doc.name);
            setOfficeOpen(true);
            return;
        }
        if (TEXT_EXT.includes(ext)) {
            setTextUrl(inlineUrl);
            setTextTitle(doc.name);
            setTextOpen(true);
            return;
        }
        window.open(inlineUrl, '_blank', 'noopener,noreferrer');
    }, []);

    const handleDeleteClick = (doc: any) => {
        setDocumentToDelete(doc);
    };

    const handleDeleteConfirm = async () => {
        if (!documentToDelete?.id) return;
        setDeleting(true);
        try {
            await api.deleteDocument(documentToDelete.id);
            setDocumentToDelete(null);
            await loadDocuments();
            showNotification(t('project.documents.success.deleted') || 'Document deleted successfully', 'success');
        } catch (err: any) {
            const msg = err?.data?.error ?? err?.message ?? (t('project.documents.error.deleteFailed') || 'Failed to delete document');
            showNotification(msg, 'error');
        } finally {
            setDeleting(false);
        }
    };

    const getFileIcon = (fileType: string | null, sourceType: string) => {
        if (sourceType === 'URL') {
            return <LinkIcon size={20} className="text-blue-500" />;
        }

        switch (fileType) {
            case 'pdf': return <FileText size={20} className="text-red-500" />;
            case 'doc': return <FileText size={20} className="text-blue-500" />;
            case 'xls': return <FileSpreadsheet size={20} className="text-green-500" />;
            case 'img': return <Image size={20} className="text-purple-500" />;
            default: return <File size={20} className="text-gray-500" />;
        }
    };

    const getTypeBadge = (type: string) => {
        const colors: Record<string, string> = {
            'Contract': 'bg-red-100 text-red-700 border-red-200',
            'Proposal': 'bg-blue-100 text-blue-700 border-blue-200',
            'Technical': 'bg-purple-100 text-purple-700 border-purple-200',
            'Report': 'bg-green-100 text-green-700 border-green-200',
            'Product': 'bg-orange-100 text-orange-700 border-orange-200',
            'Changelog': 'bg-yellow-100 text-yellow-700 border-yellow-200',
            'User_Manual': 'bg-indigo-100 text-indigo-700 border-indigo-200',
            'Software': 'bg-cyan-100 text-cyan-700 border-cyan-200',
            'Customer_Confirmed': 'bg-emerald-100 text-emerald-700 border-emerald-200',
            'Other': 'bg-gray-100 text-gray-700 border-gray-200',
        };
        return colors[type] || colors['Other'];
    };

    const contactNameMap = useMemo(() => new Map(contacts.map((contact) => [contact.id, contact.name])), [contacts]);
    const memberNameMap = useMemo(() => new Map(members.map((member) => [String(member.id), member.name])), [members]);
    const getCreatorDisplayName = (uploadedBy: unknown) => {
        const raw = String(uploadedBy || '').trim();
        if (!raw) return t('project.documents.unknownUploader');
        const byId = memberNameMap.get(raw);
        if (byId) return byId;
        const byName = members.find((member) => String(member.name || '').trim().toLowerCase() === raw.toLowerCase());
        if (byName?.name) return byName.name;
        return raw;
    };

    const formatFileSize = (bytes: string | null) => {
        if (!bytes) return 'N/A';
        const size = parseInt(bytes);
        if (size < 1024) return size + ' B';
        if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
        return (size / (1024 * 1024)).toFixed(1) + ' MB';
    };

    const filteredDocuments = documents.filter(doc => {
        const matchesSearch = doc.name.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesFilter = filterType === 'all' || doc.type === filterType;
        return matchesSearch && matchesFilter;
    });

    return (
        <>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden h-full flex flex-col">
                {/* Toolbar */}
                <div className="p-4 border-b border-gray-200 space-y-3">
                    <div className="flex gap-3">
                        {/* Search */}
                        <div className="flex-1 relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                placeholder={t('project.documents.search')}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                            />
                        </div>

                        {/* Filter */}
                        <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1 border border-gray-200 overflow-x-auto">
                            <button
                                onClick={() => setFilterType('all')}
                                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${filterType === 'all'
                                    ? 'bg-white text-teal-600 shadow-sm'
                                    : 'text-gray-600 hover:text-gray-900'
                                    }`}
                            >
                                {t('project.documents.filter.all')}
                            </button>
                            {DOCUMENT_TYPES.map(type => (
                                <button
                                    key={type}
                                    onClick={() => setFilterType(type)}
                                    className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${filterType === type
                                        ? 'bg-white text-teal-600 shadow-sm'
                                        : 'text-gray-600 hover:text-gray-900'
                                        }`}
                                >
                                    {t(`project.documents.type.${type}`)}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Document List */}
                <div className="flex-1 overflow-y-auto p-4">
                    {loading ? (
                        <div className="flex justify-center py-16">
                            <Loader2 className="animate-spin text-gray-400" size={32} />
                        </div>
                    ) : filteredDocuments.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                            <FilePlus size={48} className="mb-3 opacity-50" />
                            <p className="text-sm">
                                {documents.length === 0 ? t('project.documents.empty') : t('project.documents.noMatch')}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {filteredDocuments.map(doc => (
                                <div
                                    key={doc.id}
                                    className="group flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md hover:border-teal-200 transition-all"
                                >
                                    {/* Icon */}
                                    <div className="flex-shrink-0">
                                        {getFileIcon(doc.fileType, doc.sourceType)}
                                    </div>

                                    {/* Info */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <h4 className="font-medium text-gray-900 truncate">{doc.name}</h4>
                                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${getTypeBadge(doc.type)}`}>
                                                {t(`project.documents.type.${doc.type}`) || doc.type.replace('_', ' ')}
                                            </span>
                                            {doc.sourceType === 'URL' && (
                                                <span className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-blue-50 text-blue-700 border-blue-200">
                                                    {t('project.documents.urlBadge')}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3 text-xs text-gray-500">
                                            {doc.sourceType === 'Upload' && <span>{formatFileSize(doc.fileSize)}</span>}
                                            {doc.sourceType === 'Upload' && <span>•</span>}
                                            <span>{t('project.documents.addedBy')} {getCreatorDisplayName(
                                                doc.uploadedBy ?? doc.createdByName ?? doc.createdBy ?? doc.uploader
                                            )}</span>
                                            <span>•</span>
                                            <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                                        </div>
                                        {doc.comments && (
                                            <p className="text-xs text-gray-600 mt-1 line-clamp-1">{doc.comments}</p>
                                        )}
                                        {doc.type === 'Customer_Confirmed' && (
                                            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 mt-1">
                                                <span>
                                                    {t('project.documents.form.confirmedContacts') || 'Confirmed Customer Contacts'}:
                                                    {' '}
                                                    {(doc.confirmedContactIds || [])
                                                        .map((id: string) => contactNameMap.get(id) || id)
                                                        .join(', ') || '-'}
                                                </span>
                                                <span>•</span>
                                                <span>
                                                    {t('project.documents.form.confirmedMembers') || 'Confirmed Members'}:
                                                    {' '}
                                                    {(doc.confirmedMemberIds || [])
                                                        .map((id: string | number) => memberNameMap.get(String(id)) || String(id))
                                                        .join(', ') || '-'}
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={() => handlePreview(doc)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors"
                                            title={t('common.preview') || 'Preview'}
                                        >
                                            <Eye size={12} />
                                            {t('common.preview') || 'Preview'}
                                        </button>
                                        <button
                                            onClick={() => handleDownload(doc)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-600 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 transition-colors"
                                            title={doc.sourceType === 'URL' ? (t('project.documents.openUrl') || 'Open URL') : (t('common.download') || 'Download')}
                                        >
                                            {doc.sourceType === 'URL' ? <ExternalLink size={12} /> : <Download size={12} />}
                                            {doc.sourceType === 'URL' ? (t('project.documents.openUrl') || 'Open URL') : (t('common.download') || 'Download')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteClick(doc)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors"
                                            title={t('project.documents.delete') || 'Delete'}
                                        >
                                            <Trash2 size={12} />
                                            {t('project.documents.delete') || 'Delete'}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-3 bg-gray-50 border-t border-gray-200 text-xs text-center text-gray-500">
                    {filteredDocuments.length} {(filteredDocuments.length !== 1 ? (t('project.documents.documents') || 'documents') : (t('project.documents.document') || 'document'))}
                    {filteredDocuments.length > 0 && filteredDocuments.some(d => d.sourceType === 'Upload') && (
                        <span> • {t('project.documents.totalSize') || 'Total size'}: {(
                            filteredDocuments
                                .filter(d => d.sourceType === 'Upload')
                                .reduce((acc, doc) => acc + (parseInt(doc.fileSize || '0')), 0) / (1024 * 1024)
                        ).toFixed(1)} MB</span>
                    )}
                </div>
            </div>

            {/* Document Drawer */}
            <ProjectDocumentDrawer
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ documentId: null })}
                initialData={editingDocument}
                onSave={handleSave}
                contacts={contacts}
                members={members}
            />

            {/* Preview modals — same controls used by invoice / contract / file previews */}
            <PDFPreviewModal isOpen={pdfOpen} url={pdfUrl} onClose={() => { setPdfOpen(false); setPdfUrl(''); }} title={pdfTitle} />
            <ImagePreviewOverlay isOpen={imgOpen} imageUrl={imgUrl} imageAlt={imgAlt} onClose={() => { setImgOpen(false); setImgUrl(''); }} />
            <OfficeFilePreviewModal isOpen={officeOpen} url={officeUrl} fileName={officeFileName} onClose={() => { setOfficeOpen(false); setOfficeUrl(''); }} title={officeFileName} />
            <TextFilePreviewModal isOpen={textOpen} url={textUrl} onClose={() => { setTextOpen(false); setTextUrl(''); }} title={textTitle} />

            {/* Delete confirmation modal */}
            {documentToDelete && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => !deleting && setDocumentToDelete(null)}>
                    <div className="bg-white rounded-xl shadow-xl border border-gray-200 w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('project.documents.deleteConfirmTitle') || 'Delete file'}</h3>
                        <p className="text-sm text-gray-600 mb-4">
                            {(t('project.documents.deleteConfirm') || 'Are you sure you want to delete the file "{name}"? This action cannot be undone.').replace('{name}', documentToDelete.name || '')}
                        </p>
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => !deleting && setDocumentToDelete(null)}
                                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                            >
                                {t('common.cancel') || 'Cancel'}
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteConfirm}
                                disabled={deleting}
                                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
                            >
                                {deleting ? <Loader2 size={16} className="animate-spin" /> : null}
                                {t('common.confirm') || 'Confirm'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

ProjectDrawerDocuments.displayName = 'ProjectDrawerDocuments';

export default ProjectDrawerDocuments;
