import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    ArrowLeft,
    Calendar,
    Download,
    Eye,
    ExternalLink,
    File,
    FileText,
    FilePlus,
    FileSpreadsheet,
    FolderOpen,
    Globe,
    History,
    Image,
    Link as LinkIcon,
    Package,
    Plus,
    Search,
    Server,
    X,
    Wrench,
    FileJson
} from 'lucide-react';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { Customer, CustomerDirectoryMember, CustomerStatus, PRDDocument, ProductLine, RDTask, SalesMember } from '../../../types';
import { LOGGED_IN_USER_ROLE_NAME } from '../../../constants/permissions';
import ReleaseHistoryDrawer from './ReleaseHistoryDrawer';
import RDTaskPickerDrawer from '../../uicontrols/RDTaskPickerDrawer';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import { getPrivateAvatarProxyUrl } from '../../../utils/avatar';
import { loadRdTasksForReleasePicker } from '../../../utils/rdTaskPickerScopeLoad';
import ProjectDocumentDrawer from '../../project/ProjectDocumentDrawer';
import ProductStructureVersionList from '../ProductLine/ProductStructureVersionList';
import ProductStructureDetail from '../ProductLine/ProductStructureDetail';

type ReleaseTopTab = 'DETAIL' | 'RESOURCE_VERSIONS' | 'DOCUMENTS';
type DetailAnchor = 'DETAIL' | 'TECHNICAL' | 'BROWSER' | 'EXTENSION' | 'DEPLOYMENT';

const DOCUMENT_TYPES = [
    'Product',
    'Technical',
    'Changelog',
    'User_Manual',
    'Software',
    'Other'
];

interface ReleaseDetailProps {
    releaseId: string;
    onBack: () => void;
}

interface LocalBrowserClient {
    id: string;
    version: string;
    platform: 'Windows' | 'Mac' | 'Linux';
    clientFile: string;
}

interface LocalExtensionInfo {
    id: string;
    category: 'Biz Extension' | 'Base Extension';
    version: string;
    gitlabBranch: string;
    packageFile: string;
}

interface LocalDocumentItem {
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
    confirmedContactIds?: string[];
    confirmedMemberIds?: (string | number)[];
}

interface LocalReleaseTeam {
    pm_ids: number[];
    frontend_ids: number[];
    backend_ids: number[];
    qa_ids: number[];
    ops_ids: number[];
}

interface LocalReleaseExtraData {
    legacyIssueTaskIds: string[];
    releaseTeam: LocalReleaseTeam;
    technicalDetails: {
        backendBranch: string;
        frontendBranch: string;
        gatewayVersion: string;
        serverImageVersion: string;
    };
    browserClients: LocalBrowserClient[];
    extensions: LocalExtensionInfo[];
    deployment: {
        nacosConfig: string;
        nginxConfig: string;
    };
    documents: LocalDocumentItem[];
}

const emptyBrowserClient: LocalBrowserClient = {
    id: '',
    version: '',
    platform: 'Windows',
    clientFile: ''
};

const emptyExtensionInfo: LocalExtensionInfo = {
    id: '',
    category: 'Biz Extension',
    version: '',
    gitlabBranch: '',
    packageFile: ''
};

const emptyExtraData: LocalReleaseExtraData = {
    legacyIssueTaskIds: [],
    releaseTeam: { pm_ids: [], frontend_ids: [], backend_ids: [], qa_ids: [], ops_ids: [] },
    technicalDetails: {
        backendBranch: '',
        frontendBranch: '',
        gatewayVersion: '',
        serverImageVersion: ''
    },
    browserClients: [],
    extensions: [],
    deployment: {
        nacosConfig: '',
        nginxConfig: ''
    },
    documents: []
};

const ReleaseDetail: React.FC<ReleaseDetailProps> = ({ releaseId, onBack }) => {
    const { t: rawT } = useLanguage();
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const t = (key: string, fallback?: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        return fallback || key;
    };

    const [loading, setLoading] = useState(true);
    const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);
    const [isTaskPickerOpen, setIsTaskPickerOpen] = useState(false);
    const [isTechnicalDrawerOpen, setIsTechnicalDrawerOpen] = useState(false);
    const [isBrowserDrawerOpen, setIsBrowserDrawerOpen] = useState(false);
    const [isExtensionDrawerOpen, setIsExtensionDrawerOpen] = useState(false);
    const [isDeploymentDrawerOpen, setIsDeploymentDrawerOpen] = useState(false);
    const [isDocumentFormDrawerOpen, setIsDocumentFormDrawerOpen] = useState(false);
    const [editingDocument, setEditingDocument] = useState<LocalDocumentItem | null>(null);
    const [previewDocument, setPreviewDocument] = useState<LocalDocumentItem | null>(null);
    const [technicalDraft, setTechnicalDraft] = useState(emptyExtraData.technicalDetails);
    const [browserDraft, setBrowserDraft] = useState<LocalBrowserClient>(emptyBrowserClient);
    const [extensionDraft, setExtensionDraft] = useState<LocalExtensionInfo>(emptyExtensionInfo);
    const [deploymentDraft, setDeploymentDraft] = useState(emptyExtraData.deployment);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [prdDocuments, setPrdDocuments] = useState<PRDDocument[]>([]);
    const [rdTasks, setRdTasks] = useState<RDTask[]>([]);
    const [documentSearch, setDocumentSearch] = useState('');
    const [documentFilterType, setDocumentFilterType] = useState<string>('all');
    const [resourceReloadToken, setResourceReloadToken] = useState(0);
    const [resourceImportTriggerToken, setResourceImportTriggerToken] = useState(0);
    const [selectedResourceVersionId, setSelectedResourceVersionId] = useState<string | null>(null);
    const autoSelectedResourceVersionRef = useRef(false);

    const [formData, setFormData] = useState({
        release_date: '',
        product_name: '',
        product_line_id: '',
        iteration_id: '' as string | null,
        customer_ids: [] as string[],
        module_name: '',
        version: '',
        release_notes: '',
        prd_link: '',
        prd_ids: [] as string[],
        manager_id: null as number | null,
        manager_name: ''
    });

    const [extraData, setExtraData] = useState<LocalReleaseExtraData>(emptyExtraData);

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const [activeAnchor, setActiveAnchor] = useState<DetailAnchor>('DETAIL');

    const activeTopTab = (searchParams.get('releaseTab') as ReleaseTopTab) || 'DETAIL';
    const isNew = releaseId === 'new';

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) next.delete(key);
                else next.set(key, value);
            });
            return next;
        }, { replace: true });
    };

    const setActiveTopTab = (tab: ReleaseTopTab) => {
        if (tab !== 'RESOURCE_VERSIONS') {
            autoSelectedResourceVersionRef.current = false;
        }
        updateParams({ releaseTab: tab });
    };

    useEffect(() => {
        if (activeTopTab !== 'RESOURCE_VERSIONS' || !formData.product_line_id || autoSelectedResourceVersionRef.current) return;
        autoSelectedResourceVersionRef.current = true;
        (async () => {
            try {
                const versions = await api.getProductLineResourceVersions(
                    formData.product_line_id,
                    formData.iteration_id ? { iterationId: formData.iteration_id } : undefined
                );
                if (!versions || versions.length === 0) return;
                const match = formData.version
                    ? versions.find(v => v.version === formData.version)
                    : null;
                setSelectedResourceVersionId(match ? match.id : versions[0].id);
            } catch { /* ignore */ }
        })();
    }, [activeTopTab, formData.product_line_id, formData.version, formData.iteration_id]);

    const mapDirectoryMembersToSalesMembers = (rows: CustomerDirectoryMember[]): SalesMember[] =>
        (Array.isArray(rows) ? rows : []).map((member) => ({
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

    const mapDirectoryCustomersToCustomerType = (
        rows: Array<{ id: string; companyName: string; shortName?: string; logo?: string }>
    ): Customer[] =>
        (Array.isArray(rows) ? rows : []).map((customer) => ({
            id: String(customer.id),
            companyName: customer.companyName || customer.shortName || '-',
            shortName: customer.shortName || customer.companyName || '-',
            logo: customer.logo,
            industry: '',
            status: CustomerStatus.Active,
            addresses: [],
            website: '',
            contacts: [],
            interactions: [],
            tags: []
        }));

    const normalizeExtraDataFromRelease = (detail: any): LocalReleaseExtraData => {
        const technical = detail?.technical_details && typeof detail.technical_details === 'object'
            ? detail.technical_details
            : {};
        const browserClients = Array.isArray(detail?.browser_clients) ? detail.browser_clients : [];
        const extensions = Array.isArray(detail?.extensions) ? detail.extensions : [];
        const rt = detail?.release_team && typeof detail.release_team === 'object' ? detail.release_team : {};
        return {
            legacyIssueTaskIds: Array.isArray(detail?.legacy_issue_task_ids)
                ? detail.legacy_issue_task_ids.map((id: unknown) => String(id))
                : [],
            releaseTeam: {
                pm_ids: Array.isArray(rt.pm_ids) ? rt.pm_ids.map(Number) : [],
                frontend_ids: Array.isArray(rt.frontend_ids) ? rt.frontend_ids.map(Number) : [],
                backend_ids: Array.isArray(rt.backend_ids) ? rt.backend_ids.map(Number) : [],
                qa_ids: Array.isArray(rt.qa_ids) ? rt.qa_ids.map(Number) : [],
                ops_ids: Array.isArray(rt.ops_ids) ? rt.ops_ids.map(Number) : []
            },
            technicalDetails: {
                backendBranch: String(technical.backendBranch || ''),
                frontendBranch: String(technical.frontendBranch || ''),
                gatewayVersion: String(technical.gatewayVersion || ''),
                serverImageVersion: String(technical.serverImageVersion || '')
            },
            browserClients: browserClients.map((item: any, idx: number) => ({
                id: String(item?.id || `browser-${idx + 1}`),
                version: String(item?.version || ''),
                platform: item?.platform === 'Mac' || item?.platform === 'Linux' ? item.platform : 'Windows',
                clientFile: String(item?.clientFile || '')
            })),
            extensions: extensions.map((item: any, idx: number) => ({
                id: String(item?.id || `extension-${idx + 1}`),
                category: item?.category === 'Base Extension' ? 'Base Extension' : 'Biz Extension',
                version: String(item?.version || ''),
                gitlabBranch: String(item?.gitlabBranch || ''),
                packageFile: String(item?.packageFile || '')
            })),
            deployment: {
                nacosConfig: String(detail?.deployment_nacos_config || ''),
                nginxConfig: String(detail?.deployment_nginx_config || '')
            },
            documents: []
        };
    };

    const mapReleaseDocumentToLocal = (doc: any): LocalDocumentItem => ({
        id: String(doc.id),
        name: doc.name || '',
        type: doc.type || 'Other',
        softwareSubtype: doc.softwareSubtype || doc.software_subtype || null,
        sourceType: doc.sourceType === 'URL' ? 'URL' : 'Upload',
        url: doc.url || '',
        fileName: doc.filePath ? String(doc.filePath).split('/').pop() || '' : '',
        comments: doc.comments || '',
        createdAt: doc.createdAt || '',
        fileType: doc.fileType || null,
        fileSize: doc.fileSize || null,
        filePath: doc.filePath || '',
        uploadedBy: doc.uploadedBy || '',
        confirmedContactIds: Array.isArray(doc.confirmedContactIds) ? doc.confirmedContactIds.map((id: unknown) => String(id)) : [],
        confirmedMemberIds: Array.isArray(doc.confirmedMemberIds) ? doc.confirmedMemberIds : []
    });

    const buildExtraDataPayload = (data: LocalReleaseExtraData) => ({
        legacy_issue_task_ids: data.legacyIssueTaskIds,
        technical_details: data.technicalDetails,
        browser_clients: data.browserClients,
        extensions: data.extensions,
        deployment_nacos_config: data.deployment.nacosConfig,
        deployment_nginx_config: data.deployment.nginxConfig
    });

    useEffect(() => {
        let mounted = true;
        const load = async () => {
            try {
                setLoading(true);
                const [membersData, customerList, docs] = await Promise.all([
                    api.getCustomerDirectoryMembers(),
                    api.getCustomerDirectory(),
                    api.getPRDDocuments()
                ]);

                if (!mounted) return;

                setMembers(mapDirectoryMembersToSalesMembers(Array.isArray(membersData) ? membersData : []));
                setCustomers(mapDirectoryCustomersToCustomerType(Array.isArray(customerList) ? customerList : []));
                setPrdDocuments(docs || []);
                setRdTasks([]);

                if (!isNew) {
                    const [detail, releaseDocuments] = await Promise.all([
                        api.getReleaseHistoryById(releaseId),
                        api.getReleaseDocuments(releaseId)
                    ]);
                    if (!mounted) return;

                    const legacyPrdIds = Array.isArray(detail?.prd_ids) ? detail.prd_ids.map((id: unknown) => String(id)) : [];
                    const matchedLegacyPrd = detail?.prd_link
                        ? (docs || []).find((doc) => doc.file_path && doc.file_path === detail.prd_link)
                        : undefined;

                    setFormData({
                        release_date: detail?.release_date ? new Date(detail.release_date).toISOString().split('T')[0] : '',
                        product_name: detail?.product_name || '',
                        product_line_id: detail?.product_line_id || '',
                        iteration_id: detail?.iteration_id || null,
                        customer_ids: Array.isArray(detail?.customer_ids) ? detail.customer_ids.map((id: unknown) => String(id)) : [],
                        module_name: detail?.module_name || '',
                        version: detail?.version || '',
                        release_notes: detail?.release_notes || '',
                        prd_link: detail?.prd_link || '',
                        prd_ids: legacyPrdIds.length > 0 ? legacyPrdIds : (matchedLegacyPrd?.id ? [matchedLegacyPrd.id] : []),
                        manager_id: detail?.manager_id || null,
                        manager_name: detail?.manager_name || ''
                    });
                    const normalizedExtra = normalizeExtraDataFromRelease(detail);
                    const legacyTaskIds = Array.isArray(normalizedExtra.legacyIssueTaskIds)
                        ? normalizedExtra.legacyIssueTaskIds
                        : [];
                    if (legacyTaskIds.length > 0) {
                        const linkedLegacyTasks = (await Promise.all(
                            legacyTaskIds.map((taskId) => api.getRDTaskById(String(taskId)).catch(() => null))
                        )).filter(Boolean) as RDTask[];
                        if (mounted) setRdTasks(linkedLegacyTasks);
                    } else {
                        setRdTasks([]);
                    }
                    setExtraData({
                        ...normalizedExtra,
                        documents: Array.isArray(releaseDocuments) ? releaseDocuments.map(mapReleaseDocumentToLocal) : []
                    });
                } else {
                    setFormData({
                        release_date: new Date().toISOString().split('T')[0],
                        product_name: '',
                        product_line_id: '',
                        iteration_id: null,
                        customer_ids: [],
                        module_name: '',
                        version: '',
                        release_notes: '',
                        prd_link: '',
                        prd_ids: [],
                        manager_id: null,
                        manager_name: ''
                    });
                    setExtraData(emptyExtraData);
                }
            } catch (error) {
                console.error('Failed to load release detail', error);
                if (mounted) showNotification(t('roadmap.release.loadError', 'Failed to load release history'), 'error');
            } finally {
                if (mounted) setLoading(false);
            }
        };

        load();
        return () => {
            mounted = false;
        };
    }, [isNew, releaseId]);

    useEffect(() => {
        if (isNew) {
            setIsDetailDrawerOpen(true);
        }
    }, [isNew]);

    const selectedPrdNames = useMemo(() => {
        const selected = new Set(formData.prd_ids);
        return (prdDocuments || [])
            .filter((doc) => selected.has(doc.id))
            .map((doc) => doc.name || doc.id);
    }, [prdDocuments, formData.prd_ids]);

    const selectedCustomers = useMemo(() => {
        const selected = new Set(formData.customer_ids);
        return (customers || [])
            .filter((customer) => selected.has(String(customer.id)))
            .map((customer) => ({
                id: String(customer.id),
                name: customer.shortName || customer.companyName || String(customer.id),
                logo: customer.logo
            }));
    }, [customers, formData.customer_ids]);

    const selectedProductLine = useMemo(() => {
        const line = (productLines || []).find((item) => item.id === formData.product_line_id);
        return {
            name: line?.name || formData.product_name || '-',
            logoUrl: line?.logo_url
        };
    }, [productLines, formData.product_line_id, formData.product_name]);

    const managerDisplayName = useMemo(() => {
        if (formData.manager_name) return formData.manager_name;
        const member = members.find((item) => String(item.id) === String(formData.manager_id || ''));
        return member?.name || '-';
    }, [members, formData.manager_id, formData.manager_name]);

    const managerMember = useMemo(() => {
        return members.find((item) => String(item.id) === String(formData.manager_id || '')) || null;
    }, [members, formData.manager_id]);

    const selectedLegacyTasks = useMemo(() => {
        const selected = new Set(extraData.legacyIssueTaskIds);
        return rdTasks.filter(task => selected.has(task.id));
    }, [rdTasks, extraData.legacyIssueTaskIds]);

    const filteredDocuments = useMemo(() => {
        return extraData.documents.filter((doc) => {
            const matchesSearch = doc.name.toLowerCase().includes(documentSearch.toLowerCase());
            const matchesType = documentFilterType === 'all' || doc.type === documentFilterType;
            return matchesSearch && matchesType;
        });
    }, [extraData.documents, documentSearch, documentFilterType]);

    const selectedCustomerContactsForDocuments = useMemo(() => {
        const selectedCustomerIds = new Set(formData.customer_ids.map(String));
        const contacts = customers
            .filter((customer) => selectedCustomerIds.has(String(customer.id)))
            .flatMap((customer) => customer.contacts || []);
        const seen = new Set<string>();
        return contacts.filter((contact) => {
            if (!contact?.id) return false;
            if (seen.has(contact.id)) return false;
            seen.add(contact.id);
            return true;
        });
    }, [customers, formData.customer_ids]);

    const getFileIcon = (fileType: string | null | undefined, sourceType: string) => {
        if (sourceType === 'URL') return <LinkIcon size={20} className="text-blue-500" />;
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
            Contract: 'bg-red-100 text-red-700 border-red-200',
            Proposal: 'bg-blue-100 text-blue-700 border-blue-200',
            Technical: 'bg-purple-100 text-purple-700 border-purple-200',
            Report: 'bg-green-100 text-green-700 border-green-200',
            Product: 'bg-orange-100 text-orange-700 border-orange-200',
            Changelog: 'bg-yellow-100 text-yellow-700 border-yellow-200',
            User_Manual: 'bg-indigo-100 text-indigo-700 border-indigo-200',
            Software: 'bg-cyan-100 text-cyan-700 border-cyan-200',
            Customer_Confirmed: 'bg-emerald-100 text-emerald-700 border-emerald-200',
            Other: 'bg-gray-100 text-gray-700 border-gray-200'
        };
        return colors[type] || colors.Other;
    };

    const formatFileSize = (bytes: string | null | undefined) => {
        if (!bytes) return 'N/A';
        const size = parseInt(bytes, 10);
        if (Number.isNaN(size)) return 'N/A';
        if (size < 1024) return `${size} B`;
        if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
        return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    };

    const getReleaseDocumentDownloadUrl = (doc: LocalDocumentItem) => {
        if (doc.sourceType === 'URL') return doc.url || '';
        if (!doc.filePath) return '';
        return `/api/oss/proxy?key=${encodeURIComponent(doc.filePath)}`;
    };

    const persistReleaseExtraData = async (nextData: LocalReleaseExtraData) => {
        if (isNew) {
            showNotification(t('roadmap.release.saveFirst', 'Please save release detail first'), 'warning');
            return false;
        }
        await api.updateReleaseHistory(releaseId, buildExtraDataPayload(nextData));
        setExtraData(nextData);
        return true;
    };

    const handleDownloadDocument = (doc: LocalDocumentItem) => {
        if (doc.sourceType === 'URL' && doc.url) {
            window.open(doc.url, '_blank');
            return;
        }
        const downloadUrl = getReleaseDocumentDownloadUrl(doc);
        if (downloadUrl) {
            window.open(downloadUrl, '_blank');
        }
    };

    const handlePreviewDocument = (doc: LocalDocumentItem) => {
        if (doc.sourceType === 'Upload' && doc.filePath) {
            setPreviewDocument(doc);
        }
    };

    const handleSaveDocument = async (documentData: any, file?: File) => {
        try {
            if (isNew) {
                showNotification(t('roadmap.release.saveFirst', 'Please save release detail first'), 'warning');
                return;
            }
            if (editingDocument?.id) {
                const updated = await api.updateReleaseDocument(editingDocument.id, documentData);
                setExtraData((prev) => ({
                    ...prev,
                    documents: prev.documents.map((doc) => doc.id === editingDocument.id ? mapReleaseDocumentToLocal(updated) : doc)
                }));
            } else {
                const created = file
                    ? await api.uploadReleaseDocument(releaseId, file, documentData)
                    : await api.createReleaseUrlDocument(releaseId, documentData);
                setExtraData((prev) => ({ ...prev, documents: [mapReleaseDocumentToLocal(created), ...prev.documents] }));
            }
            setIsDocumentFormDrawerOpen(false);
            setEditingDocument(null);
        } catch (error) {
            console.error('Failed to save release document', error);
            showNotification(t('project.documents.alert.saveFailed', 'Failed to save document'), 'error');
        }
    };

    const handleDrawerSave = (savedRelease: any) => {
        const legacyPrdIds = Array.isArray(savedRelease?.prd_ids) ? savedRelease.prd_ids.map((id: unknown) => String(id)) : [];
        const matchedLegacyPrd = savedRelease?.prd_link
            ? prdDocuments.find((doc) => doc.file_path && doc.file_path === savedRelease.prd_link)
            : undefined;

        setFormData({
            release_date: savedRelease?.release_date ? new Date(savedRelease.release_date).toISOString().split('T')[0] : '',
            product_name: savedRelease?.product_name || '',
            product_line_id: savedRelease?.product_line_id || '',
            iteration_id: savedRelease?.iteration_id || null,
            customer_ids: Array.isArray(savedRelease?.customer_ids) ? savedRelease.customer_ids.map((id: unknown) => String(id)) : [],
            module_name: savedRelease?.module_name || '',
            version: savedRelease?.version || '',
            release_notes: savedRelease?.release_notes || '',
            prd_link: savedRelease?.prd_link || '',
            prd_ids: legacyPrdIds.length > 0 ? legacyPrdIds : (matchedLegacyPrd?.id ? [matchedLegacyPrd.id] : []),
            manager_id: savedRelease?.manager_id || null,
            manager_name: savedRelease?.manager_name || ''
        });

        const updatedExtra = normalizeExtraDataFromRelease(savedRelease);
        setExtraData(prev => ({
            ...prev,
            releaseTeam: updatedExtra.releaseTeam,
            technicalDetails: updatedExtra.technicalDetails,
            browserClients: updatedExtra.browserClients,
            extensions: updatedExtra.extensions,
            deployment: updatedExtra.deployment
        }));

        if (isNew && savedRelease?.id) {
            navigate(`/product/release/${savedRelease.id}?tab=ITERATIONS&view=RELEASE_HISTORY&releaseTab=${activeTopTab}`, { replace: true });
        }
    };

    const handleDrawerDelete = async (id: string) => {
        await api.deleteReleaseHistory(id);
        onBack();
    };

    const openTaskPicker = () => {
        setIsTaskPickerOpen(true);
    };

    useEffect(() => {
        if (!isTaskPickerOpen) return;
        let mounted = true;
        (async () => {
            try {
                const allTasks = await loadRdTasksForReleasePicker({
                    product_line_id: formData.product_line_id,
                    iteration_id: formData.iteration_id
                });
                if (!mounted) return;
                setRdTasks(allTasks);
            } catch (error) {
                console.error('Failed to load RD tasks for picker', error);
                if (mounted) setRdTasks([]);
            }
        })();
        return () => { mounted = false; };
    }, [isTaskPickerOpen, formData.product_line_id, formData.iteration_id]);

    useEffect(() => {
        if (!isDetailDrawerOpen) return;
        if (productLines.length > 0) return;
        let mounted = true;
        (async () => {
            try {
                const lines = await api.getProductLines();
                if (mounted) setProductLines(Array.isArray(lines) ? lines : []);
            } catch (error) {
                console.error('Failed to load product lines for release drawer', error);
            }
        })();
        return () => { mounted = false; };
    }, [isDetailDrawerOpen, productLines.length]);

    const applyTaskPicker = async (selectedIds: string[]) => {
        const nextData = {
            ...extraData,
            legacyIssueTaskIds: selectedIds
        };
        try {
            const saved = await persistReleaseExtraData(nextData);
            if (saved) setIsTaskPickerOpen(false);
        } catch (error) {
            console.error('Failed to save linked legacy issues', error);
            showNotification(t('roadmap.release.saveError', 'Failed to save release history'), 'error');
        }
    };

    const topTabs: Array<{ id: ReleaseTopTab; label: string; icon: React.ReactNode }> = [
        { id: 'DETAIL', label: t('common.detail', 'Detail'), icon: <FileText size={16} /> },
        { id: 'RESOURCE_VERSIONS', label: t('license.management.section.resources', 'Resource Versions'), icon: <FileJson size={16} /> },
        { id: 'DOCUMENTS', label: t('project.drawer.tab.documents', 'Documents'), icon: <FolderOpen size={16} /> }
    ];

    const detailAnchors: Array<{ id: DetailAnchor; label: string; icon: React.ReactNode }> = [
        { id: 'DETAIL', label: t('common.detail', 'Detail'), icon: <FileText size={16} /> },
        { id: 'TECHNICAL', label: t('roadmap.release.tab.technicalDetails', 'Technical Details'), icon: <Wrench size={16} /> },
        { id: 'BROWSER', label: t('roadmap.release.tab.browser', 'Browser Packages'), icon: <Globe size={16} /> },
        { id: 'EXTENSION', label: t('roadmap.release.tab.extension', 'Extension Packages'), icon: <Package size={16} /> },
        { id: 'DEPLOYMENT', label: t('roadmap.release.tab.deployment', 'Deployment Guide'), icon: <Server size={16} /> }
    ];

    const scrollToSection = useCallback((sectionId: string) => {
        const el = document.getElementById(`section-${sectionId}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, []);

    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container || loading || activeTopTab !== 'DETAIL') return;
        const sectionIds: DetailAnchor[] = ['DETAIL', 'TECHNICAL', 'BROWSER', 'EXTENSION', 'DEPLOYMENT'];
        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        setActiveAnchor(entry.target.id.replace('section-', '') as DetailAnchor);
                    }
                }
            },
            { root: container, rootMargin: '-5% 0px -75% 0px', threshold: 0 }
        );
        sectionIds.forEach(id => {
            const el = document.getElementById(`section-${id}`);
            if (el) observer.observe(el);
        });
        return () => observer.disconnect();
    }, [loading, activeTopTab]);

    const inputClass = 'w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all';
    const inputCompactClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all';
    const cardClass = 'bg-white border border-gray-200 rounded-xl shadow-sm';
    const tableHeadRowClass = 'bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200';
    const thClass = 'px-6 py-4 font-medium';
    const tdClass = 'px-6 py-4 text-sm text-gray-700';
    const sectionHeaderBtnClass = 'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors shadow-sm';

    if (loading) {
        return (
            <div className="bg-white shadow-md overflow-hidden min-h-[600px] flex items-center justify-center">
                <div className="text-gray-500">{t('roadmap.loading', 'Loading roadmaps...')}</div>
            </div>
        );
    }

    return (
        <div className="bg-white shadow-md min-h-[600px] relative animate-fade-in [scrollbar-gutter:stable]">
            <div className="sticky top-16 z-10 bg-white shadow-sm">
                <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={onBack}
                            className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h2 className="text-xl font-bold text-gray-800">
                                {isNew ? t('roadmap.release.newLog', 'Log Release') : `${formData.product_name || 'Release'} ${formData.version ? `(${formData.version})` : ''}`}
                            </h2>
                            <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-gray-500">
                                <div className="inline-flex items-center gap-1">
                                    <Calendar size={14} />
                                    <span>{formData.release_date || '-'}</span>
                                </div>
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                                    {formData.version || '-'}
                                </span>
                            </div>
                        </div>
                    </div>

                    <button
                        onClick={() => setIsDetailDrawerOpen(true)}
                        className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 hover:text-gray-900 font-medium transition-colors shadow-sm"
                    >
                        <FileText size={16} />
                        <span className="hidden sm:inline">{t('common.edit', 'Edit')}</span>
                    </button>
                </div>

                <nav className="border-b border-gray-200 px-6">
                <div className="flex gap-1 overflow-x-auto">
                    {topTabs.map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTopTab(tab.id)}
                            className={`px-5 py-3 text-sm font-medium whitespace-nowrap transition-all flex items-center gap-2 border-b-2 ${activeTopTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
                        >
                            {tab.icon}
                            {tab.label}
                        </button>
                    ))}
                </div>
                </nav>
            </div>

            {/* === DETAIL Tab: left anchor nav + right scrollable content === */}
            {activeTopTab === 'DETAIL' && (
                <div className="flex h-[calc(100vh-12rem)]">
                        <aside className="w-52 flex-shrink-0 border-r border-gray-200 bg-gray-50/80 py-4 px-2 space-y-1 overflow-y-auto">
                            {detailAnchors.map(anchor => (
                                <button
                                    key={anchor.id}
                                    onClick={() => scrollToSection(anchor.id)}
                                    className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-all ${activeAnchor === anchor.id ? 'bg-blue-50 text-blue-700 font-medium shadow-sm ring-1 ring-blue-200' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-800'}`}
                                >
                                    {anchor.icon}
                                    {anchor.label}
                                </button>
                            ))}
                        </aside>
                        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto bg-gray-50/50">
                            <div className="p-6 space-y-8 max-w-5xl">

                            {/* DETAIL section: Overview + Legacy Issues */}
                            <section id="section-DETAIL" className="scroll-mt-4">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800">
                                        <FileText size={18} className="text-blue-500" />
                                        {t('common.detail', 'Basic Info')}
                                    </h3>
                                </div>
                                <div className={`w-full p-5 ${cardClass}`}>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
                                        <div>
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.date', 'Release Date')}</div>
                                            <div className="mt-1.5 text-sm text-gray-900">{formData.release_date ? new Date(formData.release_date).toLocaleDateString() : '-'}</div>
                                        </div>
                                        <div>
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.version', 'Version')}</div>
                                            <div className="mt-1.5 text-sm text-gray-900">{formData.version || '-'}</div>
                                        </div>
                                        <div>
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.productName', 'Product Name')}</div>
                                            <div className="mt-1.5 flex items-center gap-2 text-sm text-gray-900">
                                                {selectedProductLine.logoUrl ? (
                                                    <img src={selectedProductLine.logoUrl} alt="" className="w-5 h-5 rounded object-contain border border-gray-200 bg-white" />
                                                ) : null}
                                                <span>{selectedProductLine.name}</span>
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.moduleName', 'Module Name')}</div>
                                            <div className="mt-1.5 text-sm text-gray-900">{formData.module_name || '-'}</div>
                                        </div>
                                        <div>
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.relatedCustomers', 'Related Customers')}</div>
                                            <div className="mt-1.5 text-sm text-gray-900">
                                                {selectedCustomers.length > 0 ? (
                                                    <div className="flex flex-wrap gap-2">
                                                        {selectedCustomers.map((customer) => (
                                                            <span key={customer.id} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-gray-200 bg-gray-50">
                                                                {customer.logo ? <img src={customer.logo} alt="" className="w-4 h-4 rounded object-cover border border-gray-200 bg-white" /> : null}
                                                                <span>{customer.name}</span>
                                                            </span>
                                                        ))}
                                                    </div>
                                                ) : '-'}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.manager', 'Product Manager')}</div>
                                            <div className="mt-1.5 flex items-center gap-2 text-sm text-gray-900">
                                                {(() => {
                                                    const mgrUrl = getPrivateAvatarProxyUrl(managerMember?.avatarUrl);
                                                    const mgrInitials = managerDisplayName.slice(0, 2).toUpperCase();
                                                    return mgrUrl && mgrUrl.length > 10 ? (
                                                        <img
                                                            src={mgrUrl}
                                                            alt={managerDisplayName}
                                                            className="w-6 h-6 rounded-full object-cover border border-gray-200"
                                                        />
                                                    ) : (
                                                        <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 border border-indigo-200 flex items-center justify-center text-xs font-bold">
                                                            {mgrInitials}
                                                        </div>
                                                    );
                                                })()}
                                                <span>{managerDisplayName}</span>
                                            </div>
                                        </div>
                                        <div className="md:col-span-2">
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.prd', 'PRD Document')}</div>
                                            <div className="mt-1.5 text-sm text-gray-900">{selectedPrdNames.length > 0 ? selectedPrdNames.join(', ') : '-'}</div>
                                        </div>
                                        <div className="md:col-span-2">
                                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.notes', 'Release Notes')}</div>
                                            <div className="mt-1.5 text-sm text-gray-900 whitespace-pre-wrap leading-6" dangerouslySetInnerHTML={{ __html: formData.release_notes || '<span class="text-gray-400">-</span>' }} />
                                        </div>
                                    </div>
                                </div>

                                {/* Legacy Issues sub-section */}
                                <div className="mt-6">
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                                            <History size={16} className="text-blue-500" />
                                            {t('roadmap.release.tab.legacyIssue', 'Legacy Issue')}
                                        </h4>
                                        <button onClick={openTaskPicker} className={`${sectionHeaderBtnClass} bg-blue-600 text-white hover:bg-blue-700`}>
                                            <Plus size={14} />
                                            {t('roadmap.release.addRdTask', 'Add RD Task')}
                                        </button>
                                    </div>
                                    <div className={cardClass}>
                                        <table className="w-full text-left border-collapse table-fixed">
                                            <thead>
                                                <tr className={tableHeadRowClass}>
                                                    <th className={`${thClass} w-[46%]`}>{t('roadmap.release.legacy.task', 'Task')}</th>
                                                    <th className={thClass}>{t('roadmap.release.legacy.status', 'Status')}</th>
                                                    <th className={thClass}>{t('roadmap.release.legacy.priority', 'Priority')}</th>
                                                    <th className={thClass}>{t('roadmap.release.legacy.owner', 'Owner')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {selectedLegacyTasks.map(task => {
                                                    const ownerMember = members.find((m) => String(m.id) === String(task.assignedTo || '') || String(m.name || '').toLowerCase() === String(task.assignedToName || '').toLowerCase());
                                                    const ownerName = ownerMember?.name || task.assignedToName || '-';
                                                    const statusClass = task.status?.includes('Fail') ? 'bg-red-100 text-red-700' : task.status === 'On Hold' ? 'bg-amber-100 text-amber-700' : task.status === 'Closed' || task.status === 'Online' || task.status === 'Deployed' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700';
                                                    const priorityClass = task.priority === 'Critical' ? 'bg-red-100 text-red-700' : task.priority === 'High' ? 'bg-orange-100 text-orange-700' : task.priority === 'Medium' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700';
                                                    return (
                                                        <tr key={task.id} className="hover:bg-blue-50/30">
                                                            <td className={`${tdClass} w-[46%]`}>
                                                                <div className="font-medium text-gray-800 truncate" title={task.title}>{task.title}</div>
                                                                <div className="text-xs text-gray-500">{task.id}</div>
                                                            </td>
                                                            <td className={tdClass}><span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusClass}`}>{task.status || '-'}</span></td>
                                                            <td className={tdClass}><span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${priorityClass}`}>{task.priority || '-'}</span></td>
                                                            <td className={tdClass}>
                                                                <div className="flex items-center gap-2">
                                                                    {(() => {
                                                                        const owUrl = getPrivateAvatarProxyUrl(ownerMember?.avatarUrl);
                                                                        const owInitials = ownerName.slice(0, 2).toUpperCase();
                                                                        return owUrl && owUrl.length > 10 ? (
                                                                            <img
                                                                                src={owUrl}
                                                                                alt={ownerName}
                                                                                className="w-7 h-7 rounded-full object-cover border border-gray-200"
                                                                            />
                                                                        ) : (
                                                                            <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-600 border border-indigo-200 flex items-center justify-center text-xs font-bold">
                                                                                {owInitials}
                                                                            </div>
                                                                        );
                                                                    })()}
                                                                    <span>{ownerName}</span>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                                {selectedLegacyTasks.length === 0 && (
                                                    <tr><td colSpan={4} className="px-6 py-12 text-center text-sm text-gray-400">{t('roadmap.release.legacy.noTasks', 'No linked RD tasks yet.')}</td></tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="text-xs text-gray-500 mt-2">{t('roadmap.release.legacy.linkedTasks', 'Linked tasks')}: {selectedLegacyTasks.length}</div>
                                </div>
                            </section>

                            {/* TECHNICAL section */}
                            <section id="section-TECHNICAL" className="scroll-mt-4">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800">
                                        <Wrench size={18} className="text-indigo-500" />
                                        {t('roadmap.release.tab.technicalDetails', 'Technical Details')}
                                    </h3>
                                    <button onClick={() => { setTechnicalDraft({ ...extraData.technicalDetails }); setIsTechnicalDrawerOpen(true); }} className={`${sectionHeaderBtnClass} bg-indigo-600 text-white hover:bg-indigo-700`}>
                                        <Plus size={14} />
                                        {t('common.edit', 'Edit')}
                                    </button>
                                </div>
                                <div className={`p-5 grid grid-cols-1 md:grid-cols-2 gap-5 ${cardClass}`}>
                                    <div>
                                        <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.technical.backendBranch', 'Backend Branch')}</div>
                                        <div className="mt-1.5 text-sm text-gray-900">{extraData.technicalDetails.backendBranch || '-'}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.technical.frontendBranch', 'Frontend Branch')}</div>
                                        <div className="mt-1.5 text-sm text-gray-900">{extraData.technicalDetails.frontendBranch || '-'}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.technical.gatewayVersion', 'Gateway Version')}</div>
                                        <div className="mt-1.5 text-sm text-gray-900">{extraData.technicalDetails.gatewayVersion || '-'}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{t('roadmap.release.technical.serverImageVersion', 'Server Image Version')}</div>
                                        <div className="mt-1.5 text-sm text-gray-900">{extraData.technicalDetails.serverImageVersion || '-'}</div>
                                    </div>
                                </div>
                            </section>

                            {/* BROWSER section */}
                            <section id="section-BROWSER" className="scroll-mt-4">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800">
                                        <Globe size={18} className="text-cyan-500" />
                                        {t('roadmap.release.tab.browser', 'Browser Packages')}
                                    </h3>
                                    <button onClick={() => { setBrowserDraft(extraData.browserClients[0] ? { ...extraData.browserClients[0] } : { ...emptyBrowserClient, id: `browser-${Date.now()}` }); setIsBrowserDrawerOpen(true); }} className={`${sectionHeaderBtnClass} bg-cyan-600 text-white hover:bg-cyan-700`}>
                                        <Plus size={14} />
                                        {t('common.edit', 'Edit')}
                                    </button>
                                </div>
                                <div className={cardClass}>
                                    <table className="w-full text-left border-collapse">
                                        <thead><tr className={tableHeadRowClass}>
                                            <th className={thClass}>{t('roadmap.release.browser.version', 'Version')}</th>
                                            <th className={thClass}>{t('roadmap.release.browser.platform', 'Platform')}</th>
                                            <th className={thClass}>{t('roadmap.release.browser.clientFile', 'Client File')}</th>
                                        </tr></thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {extraData.browserClients.map((item) => (
                                                <tr key={item.id}>
                                                    <td className={tdClass}>{item.version || '-'}</td>
                                                    <td className={tdClass}>{item.platform || '-'}</td>
                                                    <td className={tdClass}>
                                                        {item.clientFile ? <a href={item.clientFile.startsWith('http') ? item.clientFile : `/uploads/${item.clientFile}`} download target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-blue-600 hover:text-blue-800 hover:underline"><Download size={14} /><span className="truncate max-w-[200px]">{item.clientFile.split('/').pop()}</span></a> : '-'}
                                                    </td>
                                                </tr>
                                            ))}
                                            {extraData.browserClients.length === 0 && <tr><td colSpan={3} className="px-6 py-8 text-center text-sm text-gray-400">{t('roadmap.release.browser.empty', 'No browser client information yet.')}</td></tr>}
                                        </tbody>
                                    </table>
                                </div>
                            </section>

                            {/* EXTENSION section */}
                            <section id="section-EXTENSION" className="scroll-mt-4">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800">
                                        <Package size={18} className="text-purple-500" />
                                        {t('roadmap.release.tab.extension', 'Extension Packages')}
                                    </h3>
                                    <button onClick={() => { setExtensionDraft(extraData.extensions[0] ? { ...extraData.extensions[0] } : { ...emptyExtensionInfo, id: `extension-${Date.now()}` }); setIsExtensionDrawerOpen(true); }} className={`${sectionHeaderBtnClass} bg-purple-600 text-white hover:bg-purple-700`}>
                                        <Plus size={14} />
                                        {t('common.edit', 'Edit')}
                                    </button>
                                </div>
                                <div className={cardClass}>
                                    <table className="w-full text-left border-collapse">
                                        <thead><tr className={tableHeadRowClass}>
                                            <th className={thClass}>{t('roadmap.release.extension.category', 'Category')}</th>
                                            <th className={thClass}>{t('roadmap.release.extension.version', 'Version')}</th>
                                            <th className={thClass}>{t('roadmap.release.extension.gitlabBranch', 'Gitlab Branch')}</th>
                                            <th className={thClass}>{t('roadmap.release.extension.packageFile', 'Package File')}</th>
                                        </tr></thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {extraData.extensions.map((item) => (
                                                <tr key={item.id}>
                                                    <td className={tdClass}>{item.category || '-'}</td>
                                                    <td className={tdClass}>{item.version || '-'}</td>
                                                    <td className={tdClass}>{item.gitlabBranch || '-'}</td>
                                                    <td className={tdClass}>
                                                        {item.packageFile ? <a href={item.packageFile.startsWith('http') ? item.packageFile : `/uploads/${item.packageFile}`} download target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-blue-600 hover:text-blue-800 hover:underline"><Download size={14} /><span className="truncate max-w-[200px]">{item.packageFile.split('/').pop()}</span></a> : '-'}
                                                    </td>
                                                </tr>
                                            ))}
                                            {extraData.extensions.length === 0 && <tr><td colSpan={4} className="px-6 py-8 text-center text-sm text-gray-400">{t('roadmap.release.extension.empty', 'No extension information yet.')}</td></tr>}
                                        </tbody>
                                    </table>
                                </div>
                            </section>

                            {/* DEPLOYMENT section */}
                            <section id="section-DEPLOYMENT" className="scroll-mt-4">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800">
                                        <Server size={18} className="text-blue-500" />
                                        {t('roadmap.release.tab.deployment', 'Deployment Guide')}
                                    </h3>
                                    <button onClick={() => { setDeploymentDraft({ ...extraData.deployment }); setIsDeploymentDrawerOpen(true); }} className={`${sectionHeaderBtnClass} bg-blue-600 text-white hover:bg-blue-700`}>
                                        <Plus size={14} />
                                        {t('common.edit', 'Edit')}
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 gap-5">
                                    <div className={`${cardClass} p-5`}>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">{t('roadmap.release.deployment.nacosConfig', 'Nacos Config')}</label>
                                        <pre className="text-xs text-gray-800 bg-gray-50 border border-gray-200 rounded-lg p-3 whitespace-pre-wrap min-h-[120px]">{extraData.deployment.nacosConfig || '-'}</pre>
                                    </div>
                                    <div className={`${cardClass} p-5`}>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">{t('roadmap.release.deployment.nginxConfig', 'Nginx Config')}</label>
                                        <pre className="text-xs text-gray-800 bg-gray-50 border border-gray-200 rounded-lg p-3 whitespace-pre-wrap min-h-[120px]">{extraData.deployment.nginxConfig || '-'}</pre>
                                    </div>
                                </div>
                            </section>

                            </div>
                        </div>
                    </div>
                )}

            {/* === RESOURCE_VERSIONS Tab === */}
            {activeTopTab === 'RESOURCE_VERSIONS' && (
                <div className="bg-gray-50/50 p-6">
                        {selectedResourceVersionId ? (
                            <ProductStructureDetail
                                versionId={selectedResourceVersionId}
                                onClose={() => setSelectedResourceVersionId(null)}
                                embedInPanel={true}
                                showBackButton={false}
                            />
                        ) : (
                            <ProductStructureVersionList
                                productLineId={formData.product_line_id || undefined}
                                iterationId={formData.iteration_id || undefined}
                                reloadToken={resourceReloadToken}
                                importTriggerToken={resourceImportTriggerToken}
                                onViewDetail={(id) => setSelectedResourceVersionId(id)}
                            />
                        )}
                    </div>
                )}

            {/* === DOCUMENTS Tab === */}
            {activeTopTab === 'DOCUMENTS' && (
                <div className="bg-gray-50/50 p-6">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800">
                                <FolderOpen size={18} className="text-teal-500" />
                                {t('project.drawer.tab.documents', 'Documents')}
                            </h3>
                            <button onClick={() => { setEditingDocument(null); setIsDocumentFormDrawerOpen(true); }} className={`${sectionHeaderBtnClass} bg-teal-600 text-white hover:bg-teal-700`}>
                                <Plus size={14} />
                                {t('project.documents.add', 'Add Document')}
                            </button>
                        </div>
                        <div className={`${cardClass} overflow-hidden flex flex-col`}>
                            <div className="p-4 border-b border-gray-200 space-y-3">
                                <div className="flex gap-3">
                                    <div className="flex-1 relative">
                                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input type="text" placeholder={t('project.documents.search')} value={documentSearch} onChange={(e) => setDocumentSearch(e.target.value)} className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent" />
                                    </div>
                                    <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1 border border-gray-200 overflow-x-auto">
                                        <button onClick={() => setDocumentFilterType('all')} className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${documentFilterType === 'all' ? 'bg-white text-teal-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>{t('project.documents.filter.all')}</button>
                                        {DOCUMENT_TYPES.map((type) => (
                                            <button key={type} onClick={() => setDocumentFilterType(type)} className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${documentFilterType === type ? 'bg-white text-teal-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>{t(`project.documents.type.${type}`)}</button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                            <div className="flex-1 overflow-y-auto p-4">
                                {filteredDocuments.length === 0 ? (
                                    <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                                        <FilePlus size={48} className="mb-3 opacity-50" />
                                        <p className="text-sm">{extraData.documents.length === 0 ? t('project.documents.empty') : t('project.documents.noMatch')}</p>
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {filteredDocuments.map((doc) => (
                                            <div key={doc.id} className="group flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md hover:border-teal-200 transition-all">
                                                <div className="flex-shrink-0">{getFileIcon(doc.fileType, doc.sourceType)}</div>
                                                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => { setEditingDocument(doc); setIsDocumentFormDrawerOpen(true); }}>
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <h4 className="font-medium text-gray-900 truncate">{doc.name}</h4>
                                                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${getTypeBadge(doc.type)}`}>{t(`project.documents.type.${doc.type}`) || doc.type.replace('_', ' ')}</span>
                                                        {doc.sourceType === 'URL' && <span className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-blue-50 text-blue-700 border-blue-200">{t('project.documents.urlBadge')}</span>}
                                                    </div>
                                                    <div className="flex items-center gap-3 text-xs text-gray-500">
                                                        {doc.sourceType === 'Upload' && <span>{formatFileSize(doc.fileSize)}</span>}
                                                        {doc.sourceType === 'Upload' && <span>•</span>}
                                                        <span>{t('project.documents.addedBy')} {doc.uploadedBy || t('project.documents.unknownUploader')}</span>
                                                        <span>•</span>
                                                        <span>{doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : '-'}</span>
                                                    </div>
                                                    {doc.comments && <p className="text-xs text-gray-600 mt-1 line-clamp-1">{doc.comments}</p>}
                                                    {doc.type === 'Customer_Confirmed' && (
                                                        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 mt-1">
                                                            <span>{t('project.documents.form.confirmedContacts') || 'Confirmed Customer Contacts'}: {(doc.confirmedContactIds || []).map((id: string) => selectedCustomerContactsForDocuments.find((contact) => contact.id === id)?.name || id).join(', ') || '-'}</span>
                                                            <span>•</span>
                                                            <span>{t('project.documents.form.confirmedMembers') || 'Confirmed Members'}: {(doc.confirmedMemberIds || []).map((id: string | number) => members.find((member) => String(member.id) === String(id))?.name || String(id)).join(', ') || '-'}</span>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    {doc.sourceType === 'Upload' && (
                                                        <button onClick={() => handlePreviewDocument(doc)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors" title={t('common.preview') || 'Preview'}>
                                                            <Eye size={12} />{t('common.preview') || 'Preview'}
                                                        </button>
                                                    )}
                                                    <button onClick={() => handleDownloadDocument(doc)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-600 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 transition-colors" title={doc.sourceType === 'URL' ? (t('project.documents.openUrl') || 'Open URL') : (t('common.download') || 'Download')}>
                                                        {doc.sourceType === 'URL' ? <ExternalLink size={12} /> : <Download size={12} />}
                                                        {doc.sourceType === 'URL' ? (t('project.documents.openUrl') || 'Open URL') : (t('common.download') || 'Download')}
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div className="p-3 bg-gray-50 border-t border-gray-200 text-xs text-center text-gray-500">
                                {filteredDocuments.length} {(filteredDocuments.length !== 1 ? (t('project.documents.documents') || 'documents') : (t('project.documents.document') || 'document'))}
                                {filteredDocuments.length > 0 && filteredDocuments.some((d) => d.sourceType === 'Upload') && (
                                    <span> • {t('project.documents.totalSize') || 'Total size'}: {(filteredDocuments.filter((d) => d.sourceType === 'Upload').reduce((acc, doc) => acc + (parseInt(doc.fileSize || '0', 10)), 0) / (1024 * 1024)).toFixed(1)} MB</span>
                                )}
                            </div>
                        </div>
                    </div>
                )}

            <RDTaskPickerDrawer
                isOpen={isTaskPickerOpen}
                onClose={() => setIsTaskPickerOpen(false)}
                tasks={rdTasks}
                selectedTaskIds={extraData.legacyIssueTaskIds}
                onApply={applyTaskPicker}
                title={t('roadmap.release.rdTaskPicker.title', 'R&D Task Picker')}
            />
            <StandardDrawer
                isOpen={isTechnicalDrawerOpen}
                onClose={() => setIsTechnicalDrawerOpen(false)}
                title={t('roadmap.release.tab.technicalDetails', 'Technical Details')}
                widthClass="MiddleDrawerWidth"
                headerIcon={<Wrench size={18} />}
                footer={
                    <>
                        <button onClick={() => setIsTechnicalDrawerOpen(false)} className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium">{t('common.cancel', 'Cancel')}</button>
                        <button
                            onClick={async () => {
                                const nextData = { ...extraData, technicalDetails: { ...technicalDraft } };
                                try {
                                    const saved = await persistReleaseExtraData(nextData);
                                    if (saved) setIsTechnicalDrawerOpen(false);
                                } catch (error) {
                                    console.error('Failed to save technical details', error);
                                    showNotification(t('roadmap.release.saveError', 'Failed to save release history'), 'error');
                                }
                            }}
                            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                        >
                            {t('common.save', 'Save')}
                        </button>
                    </>
                }
            >
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.technical.backendBranch', 'Backend Branch')}</label>
                        <input className={inputClass} value={technicalDraft.backendBranch} onChange={(e) => setTechnicalDraft((p) => ({ ...p, backendBranch: e.target.value }))} />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.technical.frontendBranch', 'Frontend Branch')}</label>
                        <input className={inputClass} value={technicalDraft.frontendBranch} onChange={(e) => setTechnicalDraft((p) => ({ ...p, frontendBranch: e.target.value }))} />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.technical.gatewayVersion', 'Gateway Version')}</label>
                        <input className={inputClass} value={technicalDraft.gatewayVersion} onChange={(e) => setTechnicalDraft((p) => ({ ...p, gatewayVersion: e.target.value }))} />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.technical.serverImageVersion', 'Server Image Version')}</label>
                        <input className={inputClass} value={technicalDraft.serverImageVersion} onChange={(e) => setTechnicalDraft((p) => ({ ...p, serverImageVersion: e.target.value }))} />
                    </div>
                </div>
            </StandardDrawer>
            <StandardDrawer
                isOpen={isBrowserDrawerOpen}
                onClose={() => setIsBrowserDrawerOpen(false)}
                title={t('roadmap.release.browser.drawerTitle', 'Browser Clients')}
                widthClass="MiddleDrawerWidth"
                headerIcon={<Globe size={18} />}
                footer={
                    <>
                        <button onClick={() => setIsBrowserDrawerOpen(false)} className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium">{t('common.cancel', 'Cancel')}</button>
                        <button
                            onClick={async () => {
                                const nextData = {
                                    ...extraData,
                                    browserClients: [{ ...browserDraft, id: browserDraft.id || `browser-${Date.now()}` }]
                                };
                                try {
                                    const saved = await persistReleaseExtraData(nextData);
                                    if (saved) setIsBrowserDrawerOpen(false);
                                } catch (error) {
                                    console.error('Failed to save browser clients', error);
                                    showNotification(t('roadmap.release.saveError', 'Failed to save release history'), 'error');
                                }
                            }}
                            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                        >
                            {t('common.save', 'Save')}
                        </button>
                    </>
                }
            >
                <div className={`${cardClass} p-5 space-y-4`}>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.browser.version', 'Version')}</label>
                        <input
                            className={inputClass}
                            value={browserDraft.version}
                            onChange={(e) => setBrowserDraft((prev) => ({ ...prev, version: e.target.value }))}
                            placeholder={t('roadmap.release.browser.versionPlaceholder', 'e.g., 1.0.0')}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.browser.platform', 'Platform')}</label>
                        <select
                            className={inputClass}
                            value={browserDraft.platform}
                            onChange={(e) => setBrowserDraft((prev) => ({ ...prev, platform: e.target.value as LocalBrowserClient['platform'] }))}
                        >
                            <option value="Windows">{t('roadmap.release.browser.platform.windows', 'Windows')}</option>
                            <option value="Mac">{t('roadmap.release.browser.platform.mac', 'Mac')}</option>
                            <option value="Linux">{t('roadmap.release.browser.platform.linux', 'Linux')}</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.browser.clientFile', 'Client File')}</label>
                        <div className="space-y-2">
                            <div className="text-xs text-gray-600 truncate" title={browserDraft.clientFile || ''}>
                                {browserDraft.clientFile || t('roadmap.release.file.noFileSelected', 'No file selected')}
                            </div>
                            <div className="flex items-center gap-2">
                                <label
                                    htmlFor="browser-client-file-input"
                                    className="px-3 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded cursor-pointer hover:bg-blue-100 transition-colors"
                                >
                                    {t('common.upload', 'Upload')}
                                </label>
                                <input
                                    id="browser-client-file-input"
                                    type="file"
                                    className="hidden"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        setBrowserDraft((prev) => ({ ...prev, clientFile: file.name }));
                                    }}
                                />
                                <input
                                    className={inputClass}
                                    value={browserDraft.clientFile}
                                    onChange={(e) => setBrowserDraft((prev) => ({ ...prev, clientFile: e.target.value }))}
                                    placeholder={t('roadmap.release.browser.clientFilePlaceholder', 'client package/file name')}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </StandardDrawer>
            <StandardDrawer
                isOpen={isExtensionDrawerOpen}
                onClose={() => setIsExtensionDrawerOpen(false)}
                title={t('roadmap.release.extension.drawerTitle', 'Extensions')}
                widthClass="MiddleDrawerWidth"
                headerIcon={<Package size={18} />}
                footer={
                    <>
                        <button onClick={() => setIsExtensionDrawerOpen(false)} className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium">{t('common.cancel', 'Cancel')}</button>
                        <button
                            onClick={async () => {
                                const nextData = {
                                    ...extraData,
                                    extensions: [{ ...extensionDraft, id: extensionDraft.id || `extension-${Date.now()}` }]
                                };
                                try {
                                    const saved = await persistReleaseExtraData(nextData);
                                    if (saved) setIsExtensionDrawerOpen(false);
                                } catch (error) {
                                    console.error('Failed to save extensions', error);
                                    showNotification(t('roadmap.release.saveError', 'Failed to save release history'), 'error');
                                }
                            }}
                            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                        >
                            {t('common.save', 'Save')}
                        </button>
                    </>
                }
            >
                <div className={`${cardClass} p-5 space-y-4`}>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.extension.category', 'Category')}</label>
                        <select
                            className={inputClass}
                            value={extensionDraft.category}
                            onChange={(e) => setExtensionDraft((prev) => ({ ...prev, category: e.target.value as LocalExtensionInfo['category'] }))}
                        >
                            <option value="Biz Extension">{t('roadmap.release.extension.category.biz', 'Biz Extension')}</option>
                            <option value="Base Extension">{t('roadmap.release.extension.category.base', 'Base Extension')}</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.extension.version', 'Version')}</label>
                        <input
                            className={inputClass}
                            value={extensionDraft.version}
                            onChange={(e) => setExtensionDraft((prev) => ({ ...prev, version: e.target.value }))}
                            placeholder={t('roadmap.release.extension.versionPlaceholder', 'e.g., 2.0.0')}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.extension.gitlabBranch', 'Gitlab Branch')}</label>
                        <input
                            className={inputClass}
                            value={extensionDraft.gitlabBranch}
                            onChange={(e) => setExtensionDraft((prev) => ({ ...prev, gitlabBranch: e.target.value }))}
                            placeholder={t('roadmap.release.extension.gitlabBranchPlaceholder', 'feature/release-extension')}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.extension.packageFile', 'Package File')}</label>
                        <div className="space-y-2">
                            <div className="text-xs text-gray-600 truncate" title={extensionDraft.packageFile || ''}>
                                {extensionDraft.packageFile || t('roadmap.release.file.noFileSelected', 'No file selected')}
                            </div>
                            <div className="flex items-center gap-2">
                                <label
                                    htmlFor="extension-package-file-input"
                                    className="px-3 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded cursor-pointer hover:bg-blue-100 transition-colors"
                                >
                                    {t('common.upload', 'Upload')}
                                </label>
                                <input
                                    id="extension-package-file-input"
                                    type="file"
                                    className="hidden"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        setExtensionDraft((prev) => ({ ...prev, packageFile: file.name }));
                                    }}
                                />
                                <input
                                    className={inputClass}
                                    value={extensionDraft.packageFile}
                                    onChange={(e) => setExtensionDraft((prev) => ({ ...prev, packageFile: e.target.value }))}
                                    placeholder={t('roadmap.release.extension.packageFilePlaceholder', 'package file name')}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </StandardDrawer>
            <StandardDrawer
                isOpen={isDeploymentDrawerOpen}
                onClose={() => setIsDeploymentDrawerOpen(false)}
                title={t('roadmap.release.tab.deployment', 'Deployment')}
                widthClass="MiddleDrawerWidth"
                headerIcon={<Server size={18} />}
                footer={
                    <>
                        <button onClick={() => setIsDeploymentDrawerOpen(false)} className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium">{t('common.cancel', 'Cancel')}</button>
                        <button
                            onClick={async () => {
                                const nextData = { ...extraData, deployment: { ...deploymentDraft } };
                                try {
                                    const saved = await persistReleaseExtraData(nextData);
                                    if (saved) setIsDeploymentDrawerOpen(false);
                                } catch (error) {
                                    console.error('Failed to save deployment config', error);
                                    showNotification(t('roadmap.release.saveError', 'Failed to save release history'), 'error');
                                }
                            }}
                            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                        >
                            {t('common.save', 'Save')}
                        </button>
                    </>
                }
            >
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.deployment.nacosConfig', 'Nacos Config')}</label>
                        <textarea rows={10} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none" value={deploymentDraft.nacosConfig} onChange={(e) => setDeploymentDraft((p) => ({ ...p, nacosConfig: e.target.value }))} />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('roadmap.release.deployment.nginxConfig', 'Nginx Config')}</label>
                        <textarea rows={10} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none" value={deploymentDraft.nginxConfig} onChange={(e) => setDeploymentDraft((p) => ({ ...p, nginxConfig: e.target.value }))} />
                    </div>
                </div>
            </StandardDrawer>
            <ProjectDocumentDrawer
                isOpen={isDocumentFormDrawerOpen}
                onClose={() => {
                    setIsDocumentFormDrawerOpen(false);
                    setEditingDocument(null);
                }}
                initialData={editingDocument}
                onSave={handleSaveDocument}
                contacts={selectedCustomerContactsForDocuments}
                members={members}
            />
            {previewDocument && (
                <>
                    <div
                        className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50"
                        onClick={() => setPreviewDocument(null)}
                    />
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] flex flex-col">
                            <div className="flex items-center justify-between p-4 border-b border-gray-200">
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-lg font-bold text-gray-900 truncate">{previewDocument.name}</h3>
                                    <p className="text-sm text-gray-500 mt-1">
                                        {previewDocument.type} • {formatFileSize(previewDocument.fileSize)}
                                    </p>
                                </div>
                                <button
                                    onClick={() => setPreviewDocument(null)}
                                    className="ml-4 p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>
                            <div className="flex-1 overflow-auto bg-gray-50 p-4">
                                {previewDocument.fileType === 'pdf' ? (
                                    <iframe
                                        src={getReleaseDocumentDownloadUrl(previewDocument)}
                                        className="w-full h-full min-h-[600px] rounded-lg border border-gray-200"
                                        title={previewDocument.name}
                                    />
                                ) : previewDocument.fileType === 'img' ? (
                                    <div className="flex items-center justify-center h-full">
                                        <img
                                            src={getReleaseDocumentDownloadUrl(previewDocument)}
                                            alt={previewDocument.name}
                                            className="max-w-full max-h-full object-contain rounded-lg shadow-lg"
                                        />
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center h-full text-gray-500 py-16">
                                        <FileText size={64} className="mb-4 opacity-50" />
                                        <p className="text-lg font-medium mb-2">{t('project.documents.previewNotAvailable') || 'Preview not available'}</p>
                                        <p className="text-sm mb-4">{t('project.documents.previewNotSupported') || 'This file type cannot be previewed in the browser'}</p>
                                        <button
                                            onClick={() => handleDownloadDocument(previewDocument)}
                                            className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors"
                                        >
                                            <Download size={16} />
                                            {t('project.documents.downloadFile') || 'Download File'}
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div className="p-4 border-t border-gray-200 bg-gray-50 flex justify-between items-center">
                                <div className="text-sm text-gray-600">
                                    {previewDocument.comments && (
                                        <p><strong>{t('project.documents.comments') || 'Comments'}:</strong> {previewDocument.comments}</p>
                                    )}
                                </div>
                                <button
                                    onClick={() => handleDownloadDocument(previewDocument)}
                                    className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors"
                                >
                                    <Download size={16} />
                                    {t('common.download') || 'Download'}
                                </button>
                            </div>
                        </div>
                    </div>
                </>
            )}
            <ReleaseHistoryDrawer
                isOpen={isDetailDrawerOpen}
                onClose={() => {
                    if (isNew) {
                        onBack();
                        return;
                    }
                    setIsDetailDrawerOpen(false);
                }}
                release={isNew ? null : {
                    id: releaseId,
                    ...formData,
                    release_team: extraData.releaseTeam,
                    technical_details: extraData.technicalDetails,
                    browser_clients: extraData.browserClients,
                    extensions: extraData.extensions,
                    deployment_nacos_config: extraData.deployment.nacosConfig,
                    deployment_nginx_config: extraData.deployment.nginxConfig
                }}
                onSave={handleDrawerSave}
                onDelete={handleDrawerDelete}
                members={members}
            />
        </div>
    );
};

export default ReleaseDetail;
