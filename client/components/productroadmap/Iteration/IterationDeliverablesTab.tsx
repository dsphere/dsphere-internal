import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    FileText, Plus, Search, Download, ExternalLink,
    Globe, Server, Wrench, ChevronDown, ChevronRight,
    Trash2, Package, Loader2, ArrowUp, ArrowDown, ArrowUpDown,
    Upload as UploadIcon, Link as LinkIcon
} from 'lucide-react';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import ProjectDocumentDrawer from '../../project/ProjectDocumentDrawer';

const DOCUMENT_TYPES = ['Product', 'Technical', 'Changelog', 'User_Manual', 'Other'];
const SOFTWARE_TYPES = ['Software'];

interface IterationDeliverablesTabProps {
    iterationId: string;
    readOnly?: boolean;
}

interface DocumentItem {
    id: string;
    name: string;
    type: string;
    softwareSubtype?: string | null;
    sourceType: 'Upload' | 'URL';
    url: string;
    fileName: string;
    comments: string;
    createdAt: string;
    fileType?: string | null;
    fileSize?: string | null;
    filePath?: string;
    uploadedBy?: string;
}

interface BrowserClient {
    id: string;
    version: string;
    platform: string;
    clientFile: string;
    linkedAssetId?: number;
}

interface ExtensionInfo {
    id: string;
    category: string;
    version: string;
    gitlabBranch: string;
    packageFile: string;
    linkedAssetId?: number;
}

interface TechnicalDetails {
    backendBranch: string;
    frontendBranch: string;
    gatewayVersion: string;
    serverImageVersion: string;
}

interface SoftwareItem {
    id: string;
    name: string;
    subType: string;
    version: string;
    file: string;
    platform?: string;
    category?: string;
    sourceType?: 'Upload' | 'URL';
    fileSize?: string | null;
    uploadedBy?: string;
    createdAt?: string;
}

type SortField = 'name' | 'type' | 'sourceType' | 'createdAt';
type SortDir = 'asc' | 'desc';

const IterationDeliverablesTab: React.FC<IterationDeliverablesTabProps> = ({
    iterationId,
    readOnly = false,
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();

    const [loading, setLoading] = useState(true);
    const [releaseId, setReleaseId] = useState<string | null>(null);
    const [documents, setDocuments] = useState<DocumentItem[]>([]);
    const [browserClients, setBrowserClients] = useState<BrowserClient[]>([]);
    const [extensions, setExtensions] = useState<ExtensionInfo[]>([]);
    const [technicalDetails, setTechnicalDetails] = useState<TechnicalDetails>({
        backendBranch: '', frontendBranch: '', gatewayVersion: '', serverImageVersion: ''
    });
    const [nacosConfig, setNacosConfig] = useState('');
    const [nginxConfig, setNginxConfig] = useState('');

    const [searchQuery, setSearchQuery] = useState('');
    const [filterType, setFilterType] = useState('all');
    const [sortField, setSortField] = useState<SortField>('createdAt');
    const [sortDir, setSortDir] = useState<SortDir>('desc');
    const [isDocFormOpen, setIsDocFormOpen] = useState(false);
    const [editingDocument, setEditingDocument] = useState<DocumentItem | null>(null);

    const [softSearchQuery, setSoftSearchQuery] = useState('');
    const [softFilterType, setSoftFilterType] = useState<'all' | 'Client' | 'Plugin'>('all');
    const [isSoftFormOpen, setIsSoftFormOpen] = useState(false);

    const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
        technical: false, deployment: false
    });

    const toggleSection = (key: string) =>
        setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const allReleases = await api.getReleaseHistory();
            const linked = allReleases.find((r: any) => r.iteration_id === iterationId);

            if (!linked) {
                setReleaseId(null);
                setLoading(false);
                return;
            }

            setReleaseId(linked.id);

            const td = linked.technical_details && typeof linked.technical_details === 'object'
                ? linked.technical_details : {};
            setTechnicalDetails({
                backendBranch: td.backendBranch || '',
                frontendBranch: td.frontendBranch || '',
                gatewayVersion: td.gatewayVersion || '',
                serverImageVersion: td.serverImageVersion || '',
            });
            setBrowserClients(
                Array.isArray(linked.browser_clients)
                    ? linked.browser_clients.map((b: any, i: number) => ({
                        id: b.id || `browser-${i}`,
                        version: b.version || '',
                        platform: b.platform || 'Windows',
                        clientFile: b.clientFile || '',
                        linkedAssetId: b.linkedAssetId,
                    }))
                    : []
            );
            setExtensions(
                Array.isArray(linked.extensions)
                    ? linked.extensions.map((e: any, i: number) => ({
                        id: e.id || `ext-${i}`,
                        category: e.category || 'Biz Extension',
                        version: e.version || '',
                        gitlabBranch: e.gitlabBranch || '',
                        packageFile: e.packageFile || '',
                        linkedAssetId: e.linkedAssetId,
                    }))
                    : []
            );
            setNacosConfig(linked.deployment_nacos_config || '');
            setNginxConfig(linked.deployment_nginx_config || '');

            try {
                const docs = await api.getReleaseDocuments(linked.id);
                setDocuments(
                    (docs || []).map((d: any) => ({
                        id: d.id,
                        name: d.name || '',
                        type: d.type || 'Other',
                        softwareSubtype: d.softwareSubtype || d.software_subtype || null,
                        sourceType: d.sourceType || d.source_type || 'Upload',
                        url: d.url || '',
                        fileName: d.fileName || d.file_name || (d.filePath || d.file_path ? String(d.filePath || d.file_path).split('/').pop() || '' : ''),
                        comments: d.comments || '',
                        createdAt: d.createdAt || d.created_at || '',
                        fileType: d.fileType || d.file_type || null,
                        fileSize: d.fileSize || d.file_size || null,
                        filePath: d.filePath || d.file_path || '',
                        uploadedBy: d.uploadedBy || d.uploaded_by || d.uploaded_by_name || '',
                    }))
                );
            } catch {
                setDocuments([]);
            }
        } catch (e) {
            console.error('Failed to load deliverables:', e);
        } finally {
            setLoading(false);
        }
    }, [iterationId]);

    useEffect(() => { loadData(); }, [loadData]);

    const ensureReleaseId = async (): Promise<string | null> => {
        if (releaseId) return releaseId;
        try {
            const newRelease = await api.createReleaseHistory({
                iteration_id: iterationId,
                product_name: '-',
                version: '-',
                release_date: new Date().toISOString().split('T')[0],
                status: 'planned',
            });
            const id = newRelease?.id || newRelease?.data?.id;
            if (id) {
                setReleaseId(id);
                return id;
            }
        } catch (e) {
            console.error('Failed to create release record:', e);
        }
        return null;
    };

    const handleDocumentSave = async (data: any, file?: File) => {
        const rid = await ensureReleaseId();
        if (!rid) {
            showNotification('无法创建发布记录', 'error');
            return;
        }
        try {
            if (editingDocument) {
                await api.updateReleaseDocument(editingDocument.id, {
                    name: data.name,
                    type: data.type,
                    url: data.url,
                    comments: data.comments,
                });
            } else if (data.sourceType === 'Upload' && file) {
                await api.uploadReleaseDocument(rid, file, {
                    name: data.name,
                    type: data.type,
                    comments: data.comments,
                });
            } else if (data.sourceType === 'URL') {
                await api.createReleaseUrlDocument(rid, {
                    name: data.name,
                    type: data.type,
                    url: data.url,
                    comments: data.comments,
                });
            } else {
                showNotification('请选择文件或 URL', 'warning');
                return;
            }
            setIsDocFormOpen(false);
            setEditingDocument(null);
            await loadData();
        } catch (e) {
            console.error('Failed to save document:', e);
            showNotification(e instanceof Error ? e.message : (t('common.error') || 'Error'), 'error');
        }
    };

    const handleDeleteDocument = async (docId: string) => {
        try {
            await api.deleteReleaseDocument(docId);
            await loadData();
        } catch {
            showNotification(t('common.error') || 'Error', 'error');
        }
    };

    const handleSoftwareSave = async (data: any, file?: File) => {
        const rid = await ensureReleaseId();
        if (!rid) {
            showNotification('无法创建发布记录', 'error');
            return;
        }
        try {
            if (data.sourceType === 'Upload' && file) {
                await api.uploadReleaseDocument(rid, file, {
                    name: data.name,
                    type: 'Software',
                    softwareSubtype: data.type,
                    comments: data.comments,
                });
            } else if (data.sourceType === 'URL') {
                await api.createReleaseUrlDocument(rid, {
                    name: data.name,
                    type: 'Software',
                    softwareSubtype: data.type,
                    url: data.url,
                    comments: data.comments,
                });
            } else {
                showNotification('请选择文件或 URL', 'warning');
                return;
            }
            setIsSoftFormOpen(false);
            await loadData();
        } catch (e) {
            console.error('Failed to save software:', e);
            showNotification(e instanceof Error ? e.message : (t('common.error') || 'Error'), 'error');
        }
    };

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortDir('asc');
        }
    };

    const getDocTypeLabel = (type: string) =>
        t(`project.documents.type.${type}`) || type;

    const formatFileSize = (size: string | null | undefined) => {
        if (!size) return '-';
        const bytes = parseInt(size, 10);
        if (isNaN(bytes)) return size;
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    const getOssProxyUrl = (filePath?: string) =>
        filePath ? `/api/oss/proxy?key=${encodeURIComponent(filePath)}` : '';

    const getDocumentAccessUrl = (doc: DocumentItem) =>
        doc.sourceType === 'URL' ? (doc.url || '') : getOssProxyUrl(doc.filePath);

    const getSoftwareItemAccessUrl = (item: SoftwareItem) =>
        item.sourceType === 'URL' ? item.file : getOssProxyUrl(item.file);

    const sortedFilteredDocuments = useMemo(() => {
        let result = documents.filter(d => {
            if (SOFTWARE_TYPES.includes(d.type)) return false;
            const matchSearch = !searchQuery ||
                d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                d.comments?.toLowerCase().includes(searchQuery.toLowerCase());
            const matchType = filterType === 'all' || d.type === filterType;
            return matchSearch && matchType;
        });

        result.sort((a, b) => {
            let cmp = 0;
            switch (sortField) {
                case 'name': cmp = a.name.localeCompare(b.name); break;
                case 'type': cmp = a.type.localeCompare(b.type); break;
                case 'sourceType': cmp = a.sourceType.localeCompare(b.sourceType); break;
                case 'createdAt': cmp = (a.createdAt || '').localeCompare(b.createdAt || ''); break;
            }
            return sortDir === 'asc' ? cmp : -cmp;
        });

        return result;
    }, [documents, searchQuery, filterType, sortField, sortDir]);

    const softwareItems = useMemo<SoftwareItem[]>(() => [
        ...browserClients.map(bc => ({
            id: bc.id,
            name: bc.clientFile?.split('/').pop() || bc.platform,
            subType: 'Client',
            version: bc.version,
            platform: bc.platform,
            file: bc.clientFile,
            sourceType: 'Upload' as const,
            fileSize: null,
            uploadedBy: '',
            createdAt: '',
        })),
        ...extensions.map(ext => ({
            id: ext.id,
            name: ext.packageFile?.split('/').pop() || ext.category,
            subType: 'Plugin',
            version: ext.version,
            category: ext.category,
            file: ext.packageFile,
            sourceType: 'Upload' as const,
            fileSize: null,
            uploadedBy: '',
            createdAt: '',
        })),
                ...documents
            .filter(d => SOFTWARE_TYPES.includes(d.type))
            .map(d => ({
                id: d.id,
                name: d.name,
                subType: d.softwareSubtype || 'Software',
                version: '',
                file: d.sourceType === 'Upload' ? (d.filePath || '') : (d.url || ''),
                sourceType: d.sourceType,
                fileSize: d.fileSize || null,
                uploadedBy: d.uploadedBy || '',
                createdAt: d.createdAt || '',
            })),
    ], [browserClients, extensions, documents]);

    const filteredSoftwareItems = useMemo(() => {
        return softwareItems.filter(item => {
            const matchSearch = !softSearchQuery ||
                item.name.toLowerCase().includes(softSearchQuery.toLowerCase()) ||
                (item.version || '').toLowerCase().includes(softSearchQuery.toLowerCase());
            const matchType = softFilterType === 'all' || item.subType === softFilterType;
            return matchSearch && matchType;
        });
    }, [softwareItems, softSearchQuery, softFilterType]);

    const SortIcon = ({ field }: { field: SortField }) => {
        if (sortField !== field) return <ArrowUpDown size={12} className="text-gray-300" />;
        return sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
    };

    const SectionHeader = ({ sectionKey, icon, title, count }: { sectionKey: string; icon: React.ReactNode; title: string; count?: number }) => (
        <button
            onClick={() => toggleSection(sectionKey)}
            className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
        >
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                {icon}
                {title}
                {count !== undefined && (
                    <span className="ml-1 text-xs font-normal text-gray-400">({count})</span>
                )}
            </div>
            {expandedSections[sectionKey] ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
        </button>
    );

    if (loading) {
        return (
            <div className="flex items-center justify-center py-20 text-gray-400">
                <Loader2 size={24} className="animate-spin mr-2" />
                {t('common.loading') || 'Loading...'}
            </div>
        );
    }

    const hasTechnicalInfo = technicalDetails.backendBranch || technicalDetails.frontendBranch ||
        technicalDetails.gatewayVersion || technicalDetails.serverImageVersion;
    const hasDeploymentInfo = nacosConfig || nginxConfig;

    return (
        <div className="space-y-6">
            {!releaseId && (
                <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50 px-4 py-3">
                    <div className="flex items-start gap-3">
                        <Package size={18} className="mt-0.5 text-amber-600 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-sm font-medium text-amber-900">
                                {t('iteration.deliverables.noRelease') || '当前迭代还没有关联发布记录'}
                            </p>
                            <p className="mt-1 text-sm text-amber-800">
                                {readOnly
                                    ? (t('iteration.deliverables.empty') || '暂无交付物数据')
                                    : (t('iteration.deliverables.createOnFirstSave') || '你仍然可以直接添加交付物，首次保存时会自动创建关联发布记录。')}
                            </p>
                        </div>
                    </div>
                </div>
            )}
            {/* ── Documents Section ── */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="flex items-center gap-2 px-4 pt-4 pb-2">
                    <FileText size={16} className="text-blue-600" />
                    <h3 className="text-sm font-semibold text-gray-800">
                        {t('iteration.tab.documents')}
                    </h3>
                    <span className="text-xs text-gray-400">({documents.length})</span>
                </div>
                <div className="px-4 pb-3">
                    <div className="flex items-center gap-3">
                        <div className="relative flex-1">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder={t('common.search') || 'Search...'}
                                className="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>
                        <select
                            value={filterType}
                            onChange={e => setFilterType(e.target.value)}
                            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                            <option value="all">{t('common.all') || 'All'}</option>
                            {DOCUMENT_TYPES.map(type => (
                                <option key={type} value={type}>{getDocTypeLabel(type)}</option>
                            ))}
                        </select>
                        {!readOnly && (
                            <button
                                onClick={() => { setEditingDocument(null); setIsDocFormOpen(true); }}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium shrink-0"
                            >
                                <Plus size={14} /> {t('iteration.deliverables.add') || '添加'}
                            </button>
                        )}
                    </div>
                </div>

                <div className="overflow-x-auto border-t border-gray-100">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs font-medium text-gray-500 uppercase bg-gray-50 border-b border-gray-100">
                                <th className="py-3 px-4 min-w-[200px] cursor-pointer select-none" onClick={() => handleSort('name')}>
                                    <div className="flex items-center gap-1">
                                        {t('iteration.deliverables.nameLabel') || '名称'}
                                        <SortIcon field="name" />
                                    </div>
                                </th>
                                <th className="py-3 px-4 min-w-[100px] cursor-pointer select-none" onClick={() => handleSort('type')}>
                                    <div className="flex items-center gap-1">
                                        {t('iteration.deliverables.typeLabel') || '类型'}
                                        <SortIcon field="type" />
                                    </div>
                                </th>
                                <th className="py-3 px-4 min-w-[80px] cursor-pointer select-none" onClick={() => handleSort('sourceType')}>
                                    <div className="flex items-center gap-1">
                                        {t('iteration.deliverables.source') || '来源'}
                                        <SortIcon field="sourceType" />
                                    </div>
                                </th>
                                <th className="py-3 px-4 min-w-[80px]">
                                    {t('iteration.deliverables.size') || '大小'}
                                </th>
                                <th className="py-3 px-4 min-w-[100px]">
                                    {t('iteration.deliverables.addedBy') || '添加人'}
                                </th>
                                <th className="py-3 px-4 min-w-[100px] cursor-pointer select-none" onClick={() => handleSort('createdAt')}>
                                    <div className="flex items-center gap-1">
                                        {t('iteration.deliverables.date') || '日期'}
                                        <SortIcon field="createdAt" />
                                    </div>
                                </th>
                                <th className="py-3 px-4 min-w-[80px]">
                                    {t('common.action') || '操作'}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {sortedFilteredDocuments.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="py-12 text-center text-gray-400 text-sm">
                                        {t('common.noData') || 'No data'}
                                    </td>
                                </tr>
                            ) : (
                                sortedFilteredDocuments.map(doc => (
                                    <tr key={doc.id} className="hover:bg-gray-50 transition-colors">
                                        <td className="py-3 px-4">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <FileText size={14} className="text-gray-400 shrink-0" />
                                                <span className="text-sm font-medium text-gray-800 truncate">{doc.name}</span>
                                            </div>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-xs">
                                                {getDocTypeLabel(doc.type)}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                                                {doc.sourceType === 'Upload'
                                                    ? <><UploadIcon size={12} /> Upload</>
                                                    : <><LinkIcon size={12} /> URL</>
                                                }
                                            </span>
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-500">
                                            {doc.sourceType === 'Upload' ? formatFileSize(doc.fileSize) : '-'}
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-500">
                                            {doc.uploadedBy || '-'}
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-500 whitespace-nowrap">
                                            {doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : '-'}
                                        </td>
                                        <td className="py-3 px-4">
                                            <div className="flex items-center gap-1">
                                                {doc.sourceType === 'Upload' && doc.filePath && (
                                                    <a
                                                        href={getDocumentAccessUrl(doc)}
                                                        download={doc.fileName || doc.name}
                                                        className="p-1.5 text-gray-400 hover:text-blue-600 rounded"
                                                        title={t('common.download') || 'Download'}
                                                    >
                                                        <Download size={14} />
                                                    </a>
                                                )}
                                                {doc.sourceType === 'URL' && doc.url && (
                                                    <a
                                                        href={doc.url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="p-1.5 text-gray-400 hover:text-blue-600 rounded"
                                                        title={t('common.open') || 'Open'}
                                                    >
                                                        <ExternalLink size={14} />
                                                    </a>
                                                )}
                                                {!readOnly && (
                                                    <button
                                                        onClick={() => handleDeleteDocument(doc.id)}
                                                        className="p-1.5 text-gray-400 hover:text-red-600 rounded"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* ── Software Section ── */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="flex items-center gap-2 px-4 pt-4 pb-2">
                    <Package size={16} className="text-green-600" />
                    <h3 className="text-sm font-semibold text-gray-800">
                        {t('iteration.deliverables.software')}
                    </h3>
                    <span className="text-xs text-gray-400">({softwareItems.length})</span>
                </div>
                <div className="px-4 pb-3">
                    <div className="flex items-center gap-3">
                        <div className="relative flex-1">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                value={softSearchQuery}
                                onChange={e => setSoftSearchQuery(e.target.value)}
                                placeholder={t('common.search') || 'Search...'}
                                className="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>
                        <select
                            value={softFilterType}
                            onChange={e => setSoftFilterType(e.target.value as 'all' | 'Client' | 'Plugin')}
                            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                            <option value="all">{t('common.all') || 'All'}</option>
                            <option value="Client">{t('iteration.deliverables.subType.client')}</option>
                            <option value="Plugin">{t('iteration.deliverables.subType.plugin')}</option>
                        </select>
                        {!readOnly && (
                            <button
                                onClick={() => setIsSoftFormOpen(true)}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium shrink-0"
                            >
                                <Plus size={14} /> {t('iteration.deliverables.add') || '添加'}
                            </button>
                        )}
                    </div>
                </div>
                <div className="overflow-x-auto border-t border-gray-100">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs font-medium text-gray-500 uppercase bg-gray-50 border-b border-gray-100">
                                <th className="py-3 px-4 min-w-[200px]">
                                    {t('iteration.deliverables.nameLabel') || '名称'}
                                </th>
                                <th className="py-3 px-4 min-w-[100px]">
                                    {t('iteration.deliverables.subType') || '子类型'}
                                </th>
                                <th className="py-3 px-4 min-w-[100px]">
                                    {t('iteration.deliverables.version') || '版本'}
                                </th>
                                <th className="py-3 px-4 min-w-[90px]">
                                    {t('iteration.deliverables.size') || '大小'}
                                </th>
                                <th className="py-3 px-4 min-w-[110px]">
                                    {t('iteration.deliverables.addedBy') || '添加人'}
                                </th>
                                <th className="py-3 px-4 min-w-[110px]">
                                    {t('iteration.deliverables.date') || '日期'}
                                </th>
                                <th className="py-3 px-4 min-w-[200px]">
                                    {t('iteration.deliverables.file') || '文件'}
                                </th>
                                <th className="py-3 px-4 min-w-[80px]">
                                    {t('common.action') || '操作'}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {filteredSoftwareItems.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="py-12 text-center text-gray-400 text-sm">
                                        {t('common.noData') || 'No data'}
                                    </td>
                                </tr>
                            ) : (
                                filteredSoftwareItems.map(item => (
                                    <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                                        <td className="py-3 px-4">
                                            <div className="flex items-center gap-2 min-w-0">
                                                {item.subType === 'Client'
                                                    ? <Globe size={14} className="text-gray-400 shrink-0" />
                                                    : <Package size={14} className="text-gray-400 shrink-0" />
                                                }
                                                <span className="text-sm font-medium text-gray-800 truncate">{item.name}</span>
                                            </div>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs ${
                                                item.subType === 'Client'
                                                    ? 'bg-blue-50 text-blue-600'
                                                    : item.subType === 'Plugin'
                                                        ? 'bg-purple-50 text-purple-600'
                                                        : 'bg-gray-100 text-gray-600'
                                            }`}>
                                                {item.subType === 'Client'
                                                    ? (t('iteration.deliverables.subType.client') || '客户端')
                                                    : item.subType === 'Plugin'
                                                        ? (t('iteration.deliverables.subType.plugin') || '插件')
                                                        : item.subType}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-700">
                                            {item.version || '-'}
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-500">
                                            {formatFileSize(item.fileSize)}
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-500">
                                            {item.uploadedBy || '-'}
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-500 whitespace-nowrap">
                                            {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '-'}
                                        </td>
                                        <td className="py-3 px-4 text-sm text-gray-500 truncate max-w-xs">
                                            {item.file ? (
                                                <a
                                                    href={getSoftwareItemAccessUrl(item)}
                                                    className="text-blue-600 hover:underline"
                                                    download={item.sourceType === 'URL' ? undefined : true}
                                                    target={item.sourceType === 'URL' ? '_blank' : undefined}
                                                    rel={item.sourceType === 'URL' ? 'noopener noreferrer' : undefined}
                                                >
                                                    {item.file.split('/').pop()}
                                                </a>
                                            ) : '-'}
                                        </td>
                                        <td className="py-3 px-4">
                                            {item.file && (
                                                <a
                                                    href={getSoftwareItemAccessUrl(item)}
                                                    download={item.sourceType === 'URL' ? undefined : true}
                                                    target={item.sourceType === 'URL' ? '_blank' : undefined}
                                                    rel={item.sourceType === 'URL' ? 'noopener noreferrer' : undefined}
                                                    className="p-1.5 text-gray-400 hover:text-blue-600 rounded inline-flex"
                                                    title={item.sourceType === 'URL' ? (t('common.open') || 'Open') : (t('common.download') || 'Download')}
                                                >
                                                    {item.sourceType === 'URL' ? <ExternalLink size={14} /> : <Download size={14} />}
                                                </a>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* ── Technical Details (collapsible) ── */}
            {hasTechnicalInfo && (
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                    <SectionHeader sectionKey="technical" icon={<Wrench size={16} />} title={t('iteration.deliverables.technicalDetails')} />
                    {expandedSections.technical && (
                        <div className="border-t border-gray-100 p-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-xs font-medium text-gray-500 uppercase">{t('iteration.deliverables.backendBranch')}</label>
                                    <div className="mt-1 text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
                                        {technicalDetails.backendBranch || '-'}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-xs font-medium text-gray-500 uppercase">{t('iteration.deliverables.frontendBranch')}</label>
                                    <div className="mt-1 text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
                                        {technicalDetails.frontendBranch || '-'}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-xs font-medium text-gray-500 uppercase">{t('iteration.deliverables.gatewayVersion')}</label>
                                    <div className="mt-1 text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
                                        {technicalDetails.gatewayVersion || '-'}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-xs font-medium text-gray-500 uppercase">{t('iteration.deliverables.serverImageVersion')}</label>
                                    <div className="mt-1 text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
                                        {technicalDetails.serverImageVersion || '-'}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ── Deployment Config (collapsible) ── */}
            {hasDeploymentInfo && (
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                    <SectionHeader sectionKey="deployment" icon={<Server size={16} />} title={t('iteration.deliverables.deploymentConfig')} />
                    {expandedSections.deployment && (
                        <div className="border-t border-gray-100 p-4 space-y-4">
                            {nacosConfig && (
                                <div>
                                    <label className="text-xs font-medium text-gray-500 uppercase">{t('iteration.deliverables.nacosConfig')}</label>
                                    <pre className="mt-1 text-sm text-gray-700 bg-gray-50 rounded-lg p-3 border border-gray-200 max-h-60 overflow-auto whitespace-pre-wrap font-mono">
                                        {nacosConfig}
                                    </pre>
                                </div>
                            )}
                            {nginxConfig && (
                                <div>
                                    <label className="text-xs font-medium text-gray-500 uppercase">{t('iteration.deliverables.nginxConfig')}</label>
                                    <pre className="mt-1 text-sm text-gray-700 bg-gray-50 rounded-lg p-3 border border-gray-200 max-h-60 overflow-auto whitespace-pre-wrap font-mono">
                                        {nginxConfig}
                                    </pre>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Document Form Drawer */}
            <ProjectDocumentDrawer
                isOpen={isDocFormOpen}
                onClose={() => { setIsDocFormOpen(false); setEditingDocument(null); }}
                initialData={editingDocument ? {
                    id: editingDocument.id,
                    name: editingDocument.name,
                    type: editingDocument.type,
                    source_type: editingDocument.sourceType,
                    url: editingDocument.url,
                    comments: editingDocument.comments,
                } : null}
                onSave={handleDocumentSave}
                labelOverrides={{
                    addTitle: t('iteration.deliverables.add') || '添加',
                    editTitle: t('common.edit') || '编辑',
                    description: t('iteration.deliverables.drawerDescription') || '上传文件或添加网页URL作为交付物',
                    nameLabel: t('iteration.deliverables.nameLabel') || '名称',
                    typeLabel: t('iteration.deliverables.typeLabel') || '类型',
                    saveLabel: t('common.save') || '保存',
                }}
            />

            {/* Software Form Drawer */}
            <ProjectDocumentDrawer
                isOpen={isSoftFormOpen}
                onClose={() => setIsSoftFormOpen(false)}
                initialData={null}
                onSave={handleSoftwareSave}
                typeOptions={[
                    { value: 'Client', label: t('iteration.deliverables.subType.client') || '客户端' },
                    { value: 'Plugin', label: t('iteration.deliverables.subType.plugin') || '插件' },
                ]}
                labelOverrides={{
                    addTitle: t('iteration.deliverables.add') || '添加',
                    description: t('iteration.deliverables.drawerDescription') || '上传文件或添加网页URL作为交付物',
                    nameLabel: t('iteration.deliverables.nameLabel') || '名称',
                    typeLabel: t('iteration.deliverables.typeLabel') || '类型',
                    saveLabel: t('common.save') || '保存',
                    namePlaceholder: t('iteration.deliverables.softwareNamePlaceholder') || '输入名称',
                    commentsPlaceholder: t('iteration.deliverables.softwareCommentsPlaceholder') || '添加有关此文件的备注或评论',
                    uploadMaxSize: t('iteration.deliverables.softwareMaxSize') || '最大文件大小：200MB',
                }}
            />
        </div>
    );
};

export default IterationDeliverablesTab;
