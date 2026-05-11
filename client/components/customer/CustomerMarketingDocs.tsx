import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import {
  FileText, Download, Search, File, Image, FileSpreadsheet,
  FilePlus, ExternalLink, Loader2, Link as LinkIcon, Eye,
  Trash2, Plus, Presentation as PresentationIcon, Video
} from 'lucide-react';
import { api } from '../../services/api';
import { CustomerMarketingDoc, CustomerDirectoryMember } from '../../types';
import ProjectDocumentDrawer from '../project/ProjectDocumentDrawer';
import PDFPreviewModal from '../uicontrols/PDFPreviewModal';
import ImagePreviewOverlay from '../uicontrols/ImagePreviewOverlay';
import OfficeFilePreviewModal from '../uicontrols/OfficeFilePreviewModal';
import TextFilePreviewModal from '../uicontrols/TextFilePreviewModal';
import { hasApiPermission, canDeleteMarketingDoc } from '../../utils/accessControl';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';

const MARKETING_DOC_TYPES = [
  'Brochure',
  'Datasheet',
  'Whitepaper',
  'CaseStudy',
  'Presentation',
  'Video',
  'Other',
] as const;

const MARKETING_DOC_TYPE_OPTIONS = MARKETING_DOC_TYPES.map((t) => ({ value: t, label: t }));

interface CustomerMarketingDocsProps {
  onDocCountChange?: (count: number) => void;
}

const CustomerMarketingDocs: React.FC<CustomerMarketingDocsProps> = ({ onDocCountChange }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const { user } = useAuth();
  const [documents, setDocuments] = useState<CustomerMarketingDoc[]>([]);
  const [members, setMembers] = useState<CustomerDirectoryMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [documentToDelete, setDocumentToDelete] = useState<CustomerMarketingDoc | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingDocument, setEditingDocument] = useState<CustomerMarketingDoc | null>(null);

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

  const canEdit = hasApiPermission(user, 'CUSTOMERS', 'EDIT');
  const canDelete = canDeleteMarketingDoc(user);

  useEffect(() => {
    loadDocuments();
  }, []);

  const loadDocuments = async () => {
    try {
      setLoading(true);
      const [docs, memberData] = await Promise.all([
        api.getCustomerMarketingDocs(),
        api.getCustomerDirectoryMembers(),
      ]);
      setDocuments(docs || []);
      setMembers(memberData || []);
      onDocCountChange?.(docs?.length ?? 0);
    } catch (error) {
      console.error('Failed to load marketing documents:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (formData: any, file?: File) => {
    if (editingDocument?.id) {
      const updated = await api.updateCustomerMarketingDoc(editingDocument.id, formData);
      setDocuments((prev) => prev.map((d) => (d.id === editingDocument.id ? updated : d)));
    } else if (file) {
      const created = await api.uploadCustomerMarketingDoc(file, formData);
      setDocuments((prev) => [created, ...prev]);
    } else {
      const created = await api.createCustomerMarketingDocUrl(formData);
      setDocuments((prev) => [created, ...prev]);
    }
    setIsDrawerOpen(false);
    setEditingDocument(null);
    onDocCountChange?.(documents.length + (editingDocument ? 0 : 1));
  };

  const handleDownload = (doc: CustomerMarketingDoc) => {
    if (doc.sourceType === 'URL') {
      window.open(doc.url!, '_blank');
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

  const handlePreview = useCallback((doc: CustomerMarketingDoc) => {
    if (!doc.filePath && doc.sourceType !== 'URL') return;

    const path = doc.sourceType === 'URL' ? doc.url! : doc.filePath!;
    const inlineUrl = doc.sourceType === 'URL' ? path : buildInlineOssPreviewUrl(path, doc.name);
    const ext = getExtFromName(doc.name);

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

  const handleDeleteConfirm = async () => {
    if (!documentToDelete?.id) return;
    setDeleting(true);
    try {
      await api.deleteCustomerMarketingDoc(documentToDelete.id);
      setDocuments((prev) => prev.filter((d) => d.id !== documentToDelete.id));
      setDocumentToDelete(null);
      showNotification(t('customer.marketingDocs.success.deleted'), 'success');
    } catch (err: any) {
      const msg = err?.data?.error ?? err?.message ?? t('customer.marketingDocs.error.deleteFailed');
      showNotification(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const memberNameMap = useMemo(() => new Map(members.map((m) => [String(m.id), m.name])), [members]);

  const getCreatorDisplayName = (uploadedBy: unknown) => {
    const raw = String(uploadedBy || '').trim();
    if (!raw) return 'Unknown';
    const byId = memberNameMap.get(raw);
    if (byId) return byId;
    const byName = members.find((m) => String(m.name || '').trim().toLowerCase() === raw.toLowerCase());
    if (byName?.name) return byName.name;
    return raw;
  };

  const getFileIcon = (fileType: string | null, sourceType: string) => {
    if (sourceType === 'URL') return <LinkIcon size={20} className="text-blue-500" />;
    switch (fileType) {
      case 'pdf': return <FileText size={20} className="text-red-500" />;
      case 'doc': return <FileText size={20} className="text-blue-500" />;
      case 'xls': return <FileSpreadsheet size={20} className="text-green-500" />;
      case 'img': return <Image size={20} className="text-purple-500" />;
      case 'ppt': return <PresentationIcon size={20} className="text-orange-500" />;
      case 'video': return <Video size={20} className="text-pink-500" />;
      default: return <File size={20} className="text-gray-500" />;
    }
  };

  const getTypeBadge = (type: string) => {
    const colors: Record<string, string> = {
      Brochure: 'bg-blue-100 text-blue-700 border-blue-200',
      Datasheet: 'bg-green-100 text-green-700 border-green-200',
      Whitepaper: 'bg-purple-100 text-purple-700 border-purple-200',
      CaseStudy: 'bg-orange-100 text-orange-700 border-orange-200',
      Presentation: 'bg-amber-100 text-amber-700 border-amber-200',
      Video: 'bg-pink-100 text-pink-700 border-pink-200',
      Other: 'bg-gray-100 text-gray-700 border-gray-200',
    };
    return colors[type] || colors.Other;
  };

  const formatFileSize = (bytes: string | null) => {
    if (!bytes) return 'N/A';
    const size = parseInt(bytes);
    if (size < 1024) return size + ' B';
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
    return (size / (1024 * 1024)).toFixed(1) + ' MB';
  };

  const filteredDocuments = documents.filter((doc) => {
    const matchesSearch = doc.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter = filterType === 'all' || doc.type === filterType;
    return matchesSearch && matchesFilter;
  });

  return (
    <>
      <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col">
        {/* Toolbar */}
        <div className="p-4 border-b border-gray-200 space-y-3">
          <div className="flex gap-3 items-center">
            <div className="flex-1 relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder={t('customer.marketingDocs.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1 border border-gray-200 overflow-x-auto">
              <button
                onClick={() => setFilterType('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${
                  filterType === 'all' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {t('customer.marketingDocs.filter.all')}
              </button>
              {MARKETING_DOC_TYPES.map((type) => (
                <button
                  key={type}
                  onClick={() => setFilterType(type)}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${
                    filterType === type ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {t(`customer.marketingDocs.type.${type}`)}
                </button>
              ))}
            </div>

            {canEdit && (
              <button
                onClick={() => { setEditingDocument(null); setIsDrawerOpen(true); }}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium text-sm whitespace-nowrap"
              >
                <Plus size={16} />
                {t('customer.marketingDocs.add')}
              </button>
            )}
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
                {documents.length === 0
                  ? t('customer.marketingDocs.empty')
                  : t('customer.marketingDocs.noMatch')}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="group flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md hover:border-blue-200 transition-all"
                >
                  <div className="flex-shrink-0">
                    {getFileIcon(doc.fileType, doc.sourceType)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="font-medium text-gray-900 truncate">{doc.name}</h4>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${getTypeBadge(doc.type)}`}>
                        {t(`customer.marketingDocs.type.${doc.type}`) || doc.type.replace('_', ' ')}
                      </span>
                      {doc.sourceType === 'URL' && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-blue-50 text-blue-700 border-blue-200">
                          URL
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-500">
                      {doc.sourceType === 'Upload' && <span>{formatFileSize(doc.fileSize)}</span>}
                      {doc.sourceType === 'Upload' && <span>•</span>}
                      <span>{t('customer.marketingDocs.addedBy')} {getCreatorDisplayName(doc.uploadedBy)}</span>
                      <span>•</span>
                      <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                    </div>
                    {doc.comments && (
                      <p className="text-xs text-gray-600 mt-1 line-clamp-1">{doc.comments}</p>
                    )}
                  </div>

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
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors"
                      title={doc.sourceType === 'URL' ? 'Open URL' : (t('common.download') || 'Download')}
                    >
                      {doc.sourceType === 'URL' ? <ExternalLink size={12} /> : <Download size={12} />}
                      {doc.sourceType === 'URL' ? 'Open' : (t('common.download') || 'Download')}
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDocumentToDelete(doc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors"
                        title={t('common.delete') || 'Delete'}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-gray-50 border-t border-gray-200 text-xs text-center text-gray-500">
          {filteredDocuments.length} {filteredDocuments.length !== 1 ? 'documents' : 'document'}
          {filteredDocuments.length > 0 && filteredDocuments.some((d) => d.sourceType === 'Upload') && (
            <span>
              {' '}• Total size:{' '}
              {(
                filteredDocuments
                  .filter((d) => d.sourceType === 'Upload')
                  .reduce((acc, d) => acc + parseInt(d.fileSize || '0'), 0) /
                (1024 * 1024)
              ).toFixed(1)}{' '}
              MB
            </span>
          )}
        </div>
      </div>

      {/* Upload / Add Drawer — reuse ProjectDocumentDrawer with label overrides */}
      <ProjectDocumentDrawer
        isOpen={isDrawerOpen}
        onClose={() => { setIsDrawerOpen(false); setEditingDocument(null); }}
        initialData={editingDocument}
        onSave={handleSave}
        labelOverrides={{
          addTitle: t('customer.marketingDocs.add'),
          editTitle: t('customer.marketingDocs.edit'),
          description: t('customer.marketingDocs.description'),
          nameLabel: t('project.documents.form.name'),
          typeLabel: t('project.documents.form.type'),
          saveLabel: t('common.save'),
        }}
        typeOptions={MARKETING_DOC_TYPE_OPTIONS.map((o) => ({
          value: o.value,
          label: t(`customer.marketingDocs.type.${o.value}`) || o.label,
        }))}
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
            <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('customer.marketingDocs.deleteConfirmTitle')}</h3>
            <p className="text-sm text-gray-600 mb-4">
              {(t('customer.marketingDocs.deleteConfirm') || '').replace('{name}', documentToDelete.name || '')}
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

export default CustomerMarketingDocs;
