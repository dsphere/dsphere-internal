import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Calendar, Package, FileText, User, Users, Save, Trash2, ChevronDown, ChevronRight, Wrench, Globe, Server, Plus, Minus, Upload, CheckCircle } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { useAuth } from '../../../contexts/useAuth';
import { api } from '../../../services/api';
import { reportUsage } from '../../../utils/reportUsage';
import { SalesMember, ProductLine, Customer, PRDDocument } from '../../../types';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import MemberMultiSelect from '../../uicontrols/MemberMultiSelect';
import DatePicker from '../../uicontrols/DatePicker';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import CustomerMultiSelect from '../../uicontrols/CustomerMultiSelect';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import EmailVerificationDialog from '../../uicontrols/EmailVerificationDialog';
import PRDDocumentSelect from '../../uicontrols/PRDDocumentSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';

interface ReleaseTeam {
    pm_ids: (number | string)[];
    frontend_ids: (number | string)[];
    backend_ids: (number | string)[];
    qa_ids: (number | string)[];
    ops_ids: (number | string)[];
}

interface ReleaseHistoryDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    release: any | null;
    onSave: (release: any) => void;
    onDelete: (id: string) => Promise<void>;
    members: SalesMember[];
    readOnly?: boolean;
    /** When true, hides release_status field, auto-sets status to 'released', and changes save button text */
    publishMode?: boolean;
}

const ReleaseHistoryDrawer: React.FC<ReleaseHistoryDrawerProps> = ({
    isOpen,
    onClose,
    release,
    onSave,
    onDelete,
    members,
    readOnly = false,
    publishMode = false
}) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { user } = useAuth();
    const { showNotification } = useNotification();
    const [isSaving, setIsSaving] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [showDeleteVerification, setShowDeleteVerification] = useState(false);
    const [isLoadingOptions, setIsLoadingOptions] = useState(false);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [prdDocuments, setPrdDocuments] = useState<PRDDocument[]>([]);
    const [formData, setFormData] = useState({
        release_date: '',
        release_status: 'planned' as string,
        product_name: '',
        product_line_id: '',
        customer_ids: [] as string[],
        module_name: '',
        version: '',
        release_notes: '',
        prd_link: '',
        prd_ids: [] as string[],
        manager_id: null as number | null,
        manager_name: '',
        release_team: { pm_ids: [], frontend_ids: [], backend_ids: [], qa_ids: [], ops_ids: [] } as ReleaseTeam,
        technical_details: {
            backendBranch: '',
            frontendBranch: '',
            gatewayVersion: '',
            serverImageVersion: ''
        },
        browser_clients: [] as Array<{ id: string; version: string; platform: string; clientFile: string; linkedAssetId?: number }>,
        extensions: [] as Array<{ id: string; category: string; version: string; gitlabBranch: string; packageFile: string; linkedAssetId?: number }>,
        deployment_nacos_config: '',
        deployment_nginx_config: ''
    });
    const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
    const [uploadingFiles, setUploadingFiles] = useState<Record<string, boolean>>({});

    // Asset data from Delivery Assets modules
    const [activeFrontendBranches, setActiveFrontendBranches] = useState<any[]>([]);
    const [activeBackendBranches, setActiveBackendBranches] = useState<any[]>([]);
    const [gatewayImages, setGatewayImages] = useState<any[]>([]);
    const [backendImages, setBackendImages] = useState<any[]>([]);
    const [clientPackages, setClientPackages] = useState<any[]>([]);
    const [extensionPackages, setExtensionPackages] = useState<any[]>([]);
    const [nacosConfigs, setNacosConfigs] = useState<any[]>([]);
    const [nginxConfigs, setNginxConfigs] = useState<any[]>([]);
    const [loadingNacosContent, setLoadingNacosContent] = useState(false);
    const [loadingNginxContent, setLoadingNginxContent] = useState(false);
    const toggleSection = (key: string) => setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));

    const MAX_UPLOAD_SIZE_MB = 500;
    const handleFileUpload = async (file: File, folder: string, onSuccess: (filePath: string) => void, uploadKey: string) => {
        if (file.size > MAX_UPLOAD_SIZE_MB * 1024 * 1024) {
            showNotification(`${t('common.fileTooLarge') || 'File too large'}. Max ${MAX_UPLOAD_SIZE_MB}MB`, 'error');
            return;
        }
        setUploadingFiles(prev => ({ ...prev, [uploadKey]: true }));
        try {
            const result = await api.uploadFile(file, folder);
            onSuccess(result.filePath || result.url || file.name);
            showNotification(t('common.uploadSuccess') || 'File uploaded', 'success');
        } catch (error) {
            console.error('Upload failed:', error);
            showNotification(t('common.uploadError') || 'Upload failed', 'error');
        } finally {
            setUploadingFiles(prev => ({ ...prev, [uploadKey]: false }));
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        let mounted = true;
        const loadOptions = async () => {
            try {
                setIsLoadingOptions(true);
                const [lines, customerList, docs] = await Promise.all([
                    api.getProductLines(),
                    api.getCustomerDirectory(),
                    api.getPRDDocuments()
                ]);
                if (!mounted) return;
                setProductLines(lines || []);
                setCustomers((customerList as any) || []);
                setPrdDocuments(docs || []);
            } catch (error) {
                console.error('Failed to load release history drawer options', error);
                showNotification(t('roadmap.release.loadError'), 'error');
            } finally {
                if (mounted) setIsLoadingOptions(false);
            }
        };

        const loadAssetData = async () => {
            try {
                const [
                    frontBranches, backBranches,
                    gwImages, srvImages,
                    clientPkgs, extPkgs,
                    nacosCfg, nginxCfg
                ] = await Promise.all([
                    api.getActiveCodeBranches('Frontend'),
                    api.getActiveCodeBranches('Backend'),
                    api.getServiceImages({ service_name: '网关服务', limit: 100 }),
                    api.getServiceImages({ service_name: '后端核心服务', limit: 100 }),
                    api.getClientPackages({ asset_type: 'Client', status: 'Active', limit: 100 }),
                    api.getClientPackages({ asset_type: 'Extension', status: 'Active', limit: 100 }),
                    api.getActiveDeploymentConfigs({ config_type: 'Nacos' }),
                    api.getActiveDeploymentConfigs({ config_type: 'Nginx' }),
                ]);
                if (!mounted) return;
                setActiveFrontendBranches(frontBranches || []);
                setActiveBackendBranches(backBranches || []);
                setGatewayImages(gwImages?.data || []);
                setBackendImages(srvImages?.data || []);
                setClientPackages(clientPkgs?.data || []);
                setExtensionPackages(extPkgs?.data || []);
                setNacosConfigs(nacosCfg || []);
                setNginxConfigs(nginxCfg || []);
            } catch (error) {
                console.error('Failed to load asset data for release form', error);
            }
        };

        loadOptions();
        loadAssetData();
        return () => {
            mounted = false;
        };
    }, [isOpen]);

    useEffect(() => {
        if (release) {
            const legacyPrdIds = Array.isArray(release.prd_ids) ? release.prd_ids.map((id: unknown) => String(id)) : [];
            const matchedLegacyPrd = release.prd_link
                ? prdDocuments.find((doc) => doc.file_path && doc.file_path === release.prd_link)
                : undefined;
            const td = release.technical_details && typeof release.technical_details === 'object' ? release.technical_details : {};
            setFormData({
                release_date: release.release_date ? new Date(release.release_date).toISOString().split('T')[0] : '',
                release_status: release.release_status || release.status || 'planned',
                product_name: release.product_name || '',
                product_line_id: release.product_line_id || '',
                customer_ids: Array.isArray(release.customer_ids) ? release.customer_ids.map((id: unknown) => String(id)) : [],
                module_name: release.module_name || '',
                version: release.version || '',
                release_notes: release.release_notes || '',
                prd_link: release.prd_link || '',
                prd_ids: legacyPrdIds.length > 0
                    ? legacyPrdIds
                    : (matchedLegacyPrd?.id ? [matchedLegacyPrd.id] : []),
                manager_id: release.manager_id || null,
                manager_name: release.manager_name || '',
                release_team: {
                    pm_ids: Array.isArray(release.release_team?.pm_ids) ? release.release_team.pm_ids : [],
                    frontend_ids: Array.isArray(release.release_team?.frontend_ids) ? release.release_team.frontend_ids : [],
                    backend_ids: Array.isArray(release.release_team?.backend_ids) ? release.release_team.backend_ids : [],
                    qa_ids: Array.isArray(release.release_team?.qa_ids) ? release.release_team.qa_ids : [],
                    ops_ids: Array.isArray(release.release_team?.ops_ids) ? release.release_team.ops_ids : []
                },
                technical_details: {
                    backendBranch: String(td.backendBranch || ''),
                    frontendBranch: String(td.frontendBranch || ''),
                    gatewayVersion: String(td.gatewayVersion || ''),
                    serverImageVersion: String(td.serverImageVersion || '')
                },
                browser_clients: Array.isArray(release.browser_clients)
                    ? release.browser_clients.map((b: any, i: number) => ({
                        id: String(b?.id || `browser-${i + 1}`),
                        version: String(b?.version || ''),
                        platform: String(b?.platform || 'Windows'),
                        clientFile: String(b?.clientFile || '')
                    }))
                    : [],
                extensions: Array.isArray(release.extensions)
                    ? release.extensions.map((e: any, i: number) => ({
                        id: String(e?.id || `ext-${i + 1}`),
                        category: String(e?.category || 'Biz Extension'),
                        version: String(e?.version || ''),
                        gitlabBranch: String(e?.gitlabBranch || ''),
                        packageFile: String(e?.packageFile || '')
                    }))
                    : [],
                deployment_nacos_config: String(release.deployment_nacos_config || ''),
                deployment_nginx_config: String(release.deployment_nginx_config || '')
            });
        } else {
            setFormData({
                release_date: new Date().toISOString().split('T')[0],
                release_status: 'planned',
                product_name: '',
                product_line_id: '',
                customer_ids: [],
                module_name: '',
                version: '',
                release_notes: '',
                prd_link: '',
                prd_ids: [],
                manager_id: null,
                manager_name: '',
                release_team: { pm_ids: [], frontend_ids: [], backend_ids: [], qa_ids: [], ops_ids: [] },
                technical_details: { backendBranch: '', frontendBranch: '', gatewayVersion: '', serverImageVersion: '' },
                browser_clients: [],
                extensions: [],
                deployment_nacos_config: '',
                deployment_nginx_config: ''
            });
        }
    }, [release, isOpen, prdDocuments]);

    const customerOptions = useMemo(
        () => (customers || []).map((c) => ({
            id: String(c.id),
            name: c.shortName || c.companyName || String(c.id),
            logo: c.logo
        })),
        [customers]
    );

    const stripHtmlTags = (value?: string) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

    const handleSave = async () => {
        if (readOnly) return;
        if (!formData.release_date || !formData.product_name || !formData.version) {
            showNotification(t('roadmap.release.requiredFields'), 'error');
            return;
        }

        setIsSaving(true);
        try {
            let savedRelease;
            const firstPrd = prdDocuments.find((doc) => doc.id === formData.prd_ids[0]);
            const { release_status: _rs, ...formPayload } = formData;
            const payload = {
                ...formPayload,
                status: publishMode ? 'released' : formData.release_status,
                prd_link: firstPrd?.file_path || '',
                product_line_id: formData.product_line_id || null,
                customer_ids: formData.customer_ids || [],
                prd_ids: formData.prd_ids || [],
                release_team: formData.release_team,
                technical_details: formData.technical_details,
                browser_clients: formData.browser_clients.filter(b => b.version || b.clientFile),
                extensions: formData.extensions.filter(e => e.version || e.gitlabBranch || e.packageFile),
                deployment_nacos_config: formData.deployment_nacos_config,
                deployment_nginx_config: formData.deployment_nginx_config
            };
            if (release?.id) {
                savedRelease = await api.updateReleaseHistory(release.id, payload);
                reportUsage('PRODUCT_ROADMAP', 'edit');
                showNotification(t('roadmap.release.updateSuccess'), 'success');
            } else {
                savedRelease = await api.createReleaseHistory(payload);
                reportUsage('PRODUCT_ROADMAP', 'create');
                showNotification(t('roadmap.release.createSuccess'), 'success');
            }
            onSave(savedRelease);
            onClose();
        } catch (error) {
            console.error('Failed to save release history:', error);
            showNotification(t('roadmap.release.saveError'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleRequestDelete = () => {
        if (!release?.id) return;
        if (!user?.email) {
            showNotification(t('roadmap.release.userEmailNotFound'), 'error');
            return;
        }
        setShowDeleteVerification(true);
    };

    const handleSendDeleteCode = async () => {
        if (!user?.email || !release?.id) {
            throw new Error('Missing email or release id');
        }
        await api.sendActionCode(user.email, `发布记录删除 / Release Deletion: ${release.version || release.id}`);
    };

    const handleVerifyAndDelete = async (code: string) => {
        if (!user?.email || !release?.id) return;
        setIsDeleting(true);
        try {
            await api.verifyActionCode(user.email, code);
            await onDelete(release.id);
            setShowDeleteVerification(false);
            onClose();
            showNotification(t('roadmap.release.deleteSuccess'), 'success');
        } catch (error) {
            console.error('Failed to delete release history', error);
            showNotification(t('roadmap.release.deleteError'), 'error');
            throw error;
        } finally {
            setIsDeleting(false);
        }
    };

    if (!isOpen) return null;

    if (readOnly) {
        const productLineName = productLines.find((line) => String(line.id) === String(formData.product_line_id))?.name
            || formData.product_name
            || '-';
        const customerNames = (formData.customer_ids || [])
            .map((id) => customers.find((c) => String(c.id) === String(id)))
            .filter(Boolean)
            .map((c) => (c!.shortName || c!.companyName || String(c!.id)))
            .join(', ');
        const prdNames = (formData.prd_ids || [])
            .map((id) => prdDocuments.find((doc) => String(doc.id) === String(id)))
            .filter(Boolean)
            .map((doc) => doc!.name || String(doc!.id))
            .join(', ');
        const managerName = members.find((m) => String(m.id) === String(formData.manager_id || ''))?.name
            || formData.manager_name
            || '-';

        return (
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={t('roadmap.release.view') || 'View Release'}
                subtitle={t('roadmap.release.notesPlaceholder')}
                widthClass="w-full sm:w-[760px]"
                zIndexClass="z-[61]"
                headerIcon={<FileText size={20} />}
                readOnly={true}
                readOnlyStyleMode="sales-overview"
                footerRightActions={[
                    {
                        id: 'close-release-drawer',
                        label: t('common.close') || 'Close',
                        onClick: onClose,
                        variant: 'secondary'
                    }
                ]}
            >
                <div className="space-y-6">
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                            <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                <FileText size={14} />
                            </span>
                            <span>{tt('project.drawer.tab.overview', 'Overview')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.date')}</div>
                                <div className="text-sm text-gray-900 mt-1">{formData.release_date ? new Date(formData.release_date).toLocaleDateString() : '-'}</div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.version')}</div>
                                <div className="text-sm text-gray-900 mt-1">{formData.version || '-'}</div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.productName')}</div>
                                <div className="text-sm text-gray-900 mt-1">{productLineName}</div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.moduleName')}</div>
                                <div className="text-sm text-gray-900 mt-1">{formData.module_name || '-'}</div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.relatedCustomers')}</div>
                                <div className="text-sm text-gray-900 mt-1">{customerNames || '-'}</div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.manager')}</div>
                                <div className="mt-1">
                                    <UserNameAvatar
                                        name={managerName}
                                        avatarUrl={members.find((m) => String(m.id) === String(formData.manager_id || ''))?.avatarUrl}
                                        avatarSize={22}
                                    />
                                </div>
                            </div>
                            <div className="md:col-span-2">
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.notes')}</div>
                                <div className="text-sm text-gray-900 mt-1 whitespace-pre-wrap">{stripHtmlTags(formData.release_notes) || '-'}</div>
                            </div>
                            <div className="md:col-span-2">
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('roadmap.release.prd')}</div>
                                <div className="text-sm text-gray-900 mt-1">{prdNames || (formData.prd_link || '-')}</div>
                            </div>
                        </div>
                    </div>
                </div>
            </StandardDrawer>
        );
    }

    return (
        <>
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[60] transition-opacity"
                onClick={onClose}
            />

            {/* Drawer */}
            <div className="fixed right-0 top-0 h-full w-full sm:w-[760px] bg-white shadow-2xl z-[61] transform transition-transform animate-slide-in flex flex-col">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-indigo-600">
                    <div>
                        <h2 className="text-xl font-bold text-white flex items-center gap-2">
                        <FileText size={24} />
                        {readOnly ? (t('roadmap.release.view') || 'View Release') : (release ? t('roadmap.release.edit') : t('roadmap.release.newLog'))}
                        </h2>
                        <p className="text-sm text-blue-100 mt-1">{t('roadmap.release.notesPlaceholder')}</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-white/10 rounded-lg transition-colors text-white"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-gray-50/50">
                    {/* Release Date + Version + Status */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <div className="mb-2">
                                <label className="block text-sm font-medium text-gray-700">
                                    {t('roadmap.release.date')} <span className="text-red-500">*</span>
                                </label>
                            </div>
                            <DatePicker
                                value={formData.release_date}
                                onChange={(value) => setFormData(prev => ({ ...prev, release_date: value }))}
                                placeholder={t('roadmap.drawer.selectDate')}
                                className="[&>div]:h-[42px] [&>div]:py-2.5"
                                disabled={readOnly}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.release.version')} <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={formData.version}
                                onChange={(e) => setFormData(prev => ({ ...prev, version: e.target.value }))}
                                placeholder={t('roadmap.release.versionPlaceholder')}
                                className="w-full h-[42px] px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                disabled={readOnly}
                            />
                        </div>
                        {!publishMode && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.release.statusLabel') || '状态'}
                            </label>
                            <select
                                value={formData.release_status}
                                onChange={(e) => setFormData(prev => ({ ...prev, release_status: e.target.value }))}
                                className="w-full h-[42px] px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                disabled={readOnly}
                            >
                                <option value="planned">{t('roadmap.release.status.planned') || '计划中'}</option>
                                <option value="in_progress">{t('roadmap.release.status.in_progress') || '进行中'}</option>
                                <option value="released">{t('roadmap.release.status.released') || '已发布'}</option>
                                <option value="rollback">{t('roadmap.release.status.rollback') || '已回滚'}</option>
                            </select>
                        </div>
                        )}
                    </div>

                    {/* Product Name + Module Name */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.release.productName')} <span className="text-red-500">*</span>
                            </label>
                            <ProductLineMultiSelect
                                productLines={productLines}
                                selectedIds={formData.product_line_id ? [formData.product_line_id] : []}
                                onChange={(ids) => {
                                    const selectedId = ids[0] || '';
                                    const selected = productLines.find((line) => line.id === selectedId);
                                    setFormData((prev) => ({
                                        ...prev,
                                        product_line_id: selectedId,
                                        product_name: selected?.name || ''
                                    }));
                                }}
                                placeholder={t('roadmap.release.productNamePlaceholder')}
                                showLabel={false}
                                selectionMode="single"
                                disabled={isLoadingOptions || readOnly}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.release.moduleName')}
                            </label>
                            <input
                                type="text"
                                value={formData.module_name}
                                onChange={(e) => setFormData(prev => ({ ...prev, module_name: e.target.value }))}
                                placeholder={t('roadmap.release.moduleNamePlaceholder')}
                                className="w-full h-[42px] px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                disabled={readOnly}
                            />
                        </div>
                    </div>

                    {/* Related Customers */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('roadmap.release.relatedCustomers')}
                        </label>
                        <CustomerMultiSelect
                            customers={customerOptions}
                            selectedIds={formData.customer_ids}
                            onChange={(ids) => setFormData((prev) => ({ ...prev, customer_ids: ids }))}
                            placeholder={t('roadmap.release.relatedCustomersPlaceholder')}
                            disabled={isLoadingOptions || readOnly}
                        />
                    </div>

                    {/* Team Members by Role */}
                    <div className="border border-gray-200 rounded-lg bg-white p-4 space-y-3">
                        <div className="flex items-center gap-2 mb-1">
                            <Users size={16} className="text-blue-500" />
                            <span className="text-sm font-medium text-gray-700">{t('roadmap.release.teamMembers') || 'Team Members'}</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.role.pm') || 'Product Manager'}</label>
                                <MemberMultiSelect
                                    members={members}
                                    selectedIds={formData.release_team.pm_ids}
                                    onChange={(ids) => setFormData(prev => ({ ...prev, release_team: { ...prev.release_team, pm_ids: ids } }))}
                                    placeholder={t('roadmap.release.selectMembers') || 'Select...'}
                                    disabled={readOnly}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.role.frontend') || 'Frontend Developer'}</label>
                                <MemberMultiSelect
                                    members={members}
                                    selectedIds={formData.release_team.frontend_ids}
                                    onChange={(ids) => setFormData(prev => ({ ...prev, release_team: { ...prev.release_team, frontend_ids: ids } }))}
                                    placeholder={t('roadmap.release.selectMembers') || 'Select...'}
                                    disabled={readOnly}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.role.backend') || 'Backend Developer'}</label>
                                <MemberMultiSelect
                                    members={members}
                                    selectedIds={formData.release_team.backend_ids}
                                    onChange={(ids) => setFormData(prev => ({ ...prev, release_team: { ...prev.release_team, backend_ids: ids } }))}
                                    placeholder={t('roadmap.release.selectMembers') || 'Select...'}
                                    disabled={readOnly}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.role.qa') || 'QA Tester'}</label>
                                <MemberMultiSelect
                                    members={members}
                                    selectedIds={formData.release_team.qa_ids}
                                    onChange={(ids) => setFormData(prev => ({ ...prev, release_team: { ...prev.release_team, qa_ids: ids } }))}
                                    placeholder={t('roadmap.release.selectMembers') || 'Select...'}
                                    disabled={readOnly}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.role.ops') || 'Ops / DevOps'}</label>
                                <MemberMultiSelect
                                    members={members}
                                    selectedIds={formData.release_team.ops_ids}
                                    onChange={(ids) => setFormData(prev => ({ ...prev, release_team: { ...prev.release_team, ops_ids: ids } }))}
                                    placeholder={t('roadmap.release.selectMembers') || 'Select...'}
                                    disabled={readOnly}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Release Notes */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('roadmap.release.notes')}
                        </label>
                        <RichTextEditor
                            value={formData.release_notes}
                            onChange={(value) => setFormData(prev => ({ ...prev, release_notes: value }))}
                            placeholder={t('roadmap.release.notesPlaceholder')}
                            className="border border-gray-300 rounded-lg"
                            readOnly={readOnly}
                        />
                    </div>

                    {/* PRD Multi Select */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('roadmap.release.prd')}
                        </label>
                        <PRDDocumentSelect
                            documents={prdDocuments}
                            selectedIds={formData.prd_ids}
                            onChange={(ids) => setFormData((prev) => ({ ...prev, prd_ids: ids }))}
                            placeholder={t('roadmap.release.prdPlaceholder')}
                            disabled={isLoadingOptions || readOnly}
                            selectionMode="multiple"
                        />
                    </div>

                    {/* --- Advanced Sections --- */}
                    <div className="border-t border-gray-200 pt-4 space-y-3">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                            {t('roadmap.release.advancedInfo') || 'Advanced Information'}
                        </p>

                        {/* Technical Details */}
                        <div className="border border-gray-200 rounded-lg bg-white overflow-hidden">
                            <button
                                type="button"
                                onClick={() => toggleSection('technical')}
                                className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                            >
                                {expandedSections.technical ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                <Wrench size={16} className="text-indigo-500" />
                                {t('roadmap.release.tab.technicalDetails') || 'Technical Details'}
                            </button>
                            {expandedSections.technical && (
                                <div className="px-4 pb-4 space-y-3 border-t border-gray-100">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3">
                                        <div>
                                            <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.technical.backendBranch') || 'Backend Branch'}</label>
                                            <select
                                                value={formData.technical_details.backendBranch}
                                                onChange={(e) => setFormData(prev => ({ ...prev, technical_details: { ...prev.technical_details, backendBranch: e.target.value } }))}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                                disabled={readOnly}
                                            >
                                                <option value="">{t('roadmap.release.technical.selectBranch') || '-- Select Branch --'}</option>
                                                {activeBackendBranches.map(b => (
                                                    <option key={b.id} value={`${b.repo_name}/${b.branch_name}`}>{b.repo_name} / {b.branch_name}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.technical.frontendBranch') || 'Frontend Branch'}</label>
                                            <select
                                                value={formData.technical_details.frontendBranch}
                                                onChange={(e) => setFormData(prev => ({ ...prev, technical_details: { ...prev.technical_details, frontendBranch: e.target.value } }))}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                                disabled={readOnly}
                                            >
                                                <option value="">{t('roadmap.release.technical.selectBranch') || '-- Select Branch --'}</option>
                                                {activeFrontendBranches.map(b => (
                                                    <option key={b.id} value={`${b.repo_name}/${b.branch_name}`}>{b.repo_name} / {b.branch_name}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.technical.gatewayVersion') || 'Gateway Version'}</label>
                                            <select
                                                value={formData.technical_details.gatewayVersion}
                                                onChange={(e) => setFormData(prev => ({ ...prev, technical_details: { ...prev.technical_details, gatewayVersion: e.target.value } }))}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                                disabled={readOnly}
                                            >
                                                <option value="">{t('roadmap.release.technical.selectImage') || '-- Select Image --'}</option>
                                                {gatewayImages.map((img: any) => (
                                                    <option key={img.id} value={img.image_tag}>{img.image_tag}{img.source_branch ? ` (${img.source_branch})` : ''}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-gray-600 mb-1">{t('roadmap.release.technical.serverImageVersion') || 'Server Image Version'}</label>
                                            <select
                                                value={formData.technical_details.serverImageVersion}
                                                onChange={(e) => setFormData(prev => ({ ...prev, technical_details: { ...prev.technical_details, serverImageVersion: e.target.value } }))}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                                disabled={readOnly}
                                            >
                                                <option value="">{t('roadmap.release.technical.selectImage') || '-- Select Image --'}</option>
                                                {backendImages.map((img: any) => (
                                                    <option key={img.id} value={img.image_tag}>{img.image_tag}{img.source_branch ? ` (${img.source_branch})` : ''}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Browser Clients (multi) */}
                        <div className="border border-gray-200 rounded-lg bg-white overflow-hidden">
                            <button
                                type="button"
                                onClick={() => toggleSection('browser')}
                                className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                            >
                                <span className="flex items-center gap-2">
                                    {expandedSections.browser ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                    <Globe size={16} className="text-cyan-500" />
                                    {t('roadmap.release.tab.browser') || 'Browser'}
                                    {formData.browser_clients.length > 0 && (
                                        <span className="text-xs bg-cyan-100 text-cyan-700 px-1.5 py-0.5 rounded-full">{formData.browser_clients.length}</span>
                                    )}
                                </span>
                            </button>
                            {expandedSections.browser && (
                                <div className="px-4 pb-4 space-y-3 border-t border-gray-100 pt-3">
                                    {formData.browser_clients.map((item, idx) => {
                                        const isLinked = !!item.linkedAssetId;
                                        return (
                                        <div key={item.id} className="border border-gray-100 rounded-lg p-3 bg-gray-50/50 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-medium text-gray-500">#{idx + 1}</span>
                                                {!readOnly && (
                                                    <button type="button" onClick={() => setFormData(prev => ({ ...prev, browser_clients: prev.browser_clients.filter((_, i) => i !== idx) }))}
                                                        className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                                                        <Minus size={14} />
                                                    </button>
                                                )}
                                            </div>
                                            {!readOnly && (
                                                <div>
                                                    <select
                                                        value={item.linkedAssetId || ''}
                                                        onChange={(e) => {
                                                            const assetId = e.target.value ? Number(e.target.value) : undefined;
                                                            const pkg = clientPackages.find((p: any) => p.id === assetId);
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                browser_clients: prev.browser_clients.map((b, i) => i === idx
                                                                    ? pkg
                                                                        ? { ...b, linkedAssetId: pkg.id, platform: pkg.category || b.platform, version: pkg.version || '', clientFile: pkg.file_url || '' }
                                                                        : { ...b, linkedAssetId: undefined, platform: 'Windows', version: '', clientFile: '' }
                                                                    : b)
                                                            }));
                                                        }}
                                                        className="w-full px-3 py-2 border border-blue-200 bg-blue-50/50 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                                                    >
                                                        <option value="">🔍 {t('roadmap.release.browser.selectFromAssetLib') || 'Select from Asset Library...'}</option>
                                                        {clientPackages.map((pkg: any) => (
                                                            <option key={pkg.id} value={pkg.id}>{pkg.asset_name} - {pkg.version} ({pkg.category || '-'})</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}
                                            <div className="grid grid-cols-3 gap-2">
                                                <div>
                                                    <label className="block text-xs text-gray-500 mb-0.5">{t('roadmap.release.browser.platform') || 'Platform'}</label>
                                                    <select value={item.platform}
                                                        onChange={(e) => setFormData(prev => ({ ...prev, browser_clients: prev.browser_clients.map((b, i) => i === idx ? { ...b, platform: e.target.value } : b) }))}
                                                        className={`w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none ${isLinked ? 'bg-gray-100 text-gray-500' : ''}`}
                                                        disabled={readOnly || isLinked}>
                                                        <option value="Windows">Windows</option>
                                                        <option value="Mac">Mac</option>
                                                        <option value="Linux">Linux</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-xs text-gray-500 mb-0.5">{t('roadmap.release.browser.version') || 'Version'}</label>
                                                    <input type="text" value={item.version} placeholder="e.g., 1.0.0"
                                                        onChange={(e) => setFormData(prev => ({ ...prev, browser_clients: prev.browser_clients.map((b, i) => i === idx ? { ...b, version: e.target.value } : b) }))}
                                                        className={`w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none ${isLinked ? 'bg-gray-100 text-gray-500' : ''}`}
                                                        disabled={readOnly || isLinked} readOnly={isLinked} />
                                                </div>
                                                <div>
                                                    <label className="block text-xs text-gray-500 mb-0.5">{t('roadmap.release.browser.clientFile') || 'Client File'}</label>
                                                    {isLinked ? (
                                                        <div className="flex items-center gap-1.5 px-3 py-2 bg-green-50 border border-green-200 rounded-lg text-xs text-green-700">
                                                            <CheckCircle size={14} />
                                                            <span>{t('roadmap.release.linkedSystemFile') || '✅ Bound to System File'}</span>
                                                        </div>
                                                    ) : (
                                                        <div className="flex gap-1">
                                                            <input type="text" value={item.clientFile} placeholder="package name"
                                                                onChange={(e) => setFormData(prev => ({ ...prev, browser_clients: prev.browser_clients.map((b, i) => i === idx ? { ...b, clientFile: e.target.value } : b) }))}
                                                                className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                                                                disabled={readOnly} />
                                                            {!readOnly && item.clientFile && (
                                                                <button type="button"
                                                                    onClick={() => setFormData(prev => ({ ...prev, browser_clients: prev.browser_clients.map((b, i) => i === idx ? { ...b, clientFile: '' } : b) }))}
                                                                    className="flex items-center justify-center p-2 border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                                                                    title={t('common.delete') || 'Delete'}>
                                                                    <Trash2 size={16} className="text-red-400" />
                                                                </button>
                                                            )}
                                                            {!readOnly && (
                                                                <label className={`flex items-center justify-center p-2 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors ${uploadingFiles[`browser-${idx}`] ? 'opacity-50 pointer-events-none' : ''}`}>
                                                                    {uploadingFiles[`browser-${idx}`]
                                                                        ? <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                                                        : <Upload size={16} className="text-gray-500" />}
                                                                    <input type="file" className="hidden"
                                                                        accept=".exe,.msi,.dmg,.pkg,.deb,.rpm,.zip,.tar.gz,.7z,.rar"
                                                                        onChange={(e) => {
                                                                        const file = e.target.files?.[0];
                                                                        if (file) handleFileUpload(file, 'release-browser', (filePath) => {
                                                                            setFormData(prev => ({ ...prev, browser_clients: prev.browser_clients.map((b, i) => i === idx ? { ...b, clientFile: filePath } : b) }));
                                                                        }, `browser-${idx}`);
                                                                        e.target.value = '';
                                                                    }} />
                                                                </label>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        );
                                    })}
                                    {!readOnly && (
                                        <button type="button"
                                            onClick={() => setFormData(prev => ({
                                                ...prev,
                                                browser_clients: [...prev.browser_clients, { id: `browser-${Date.now()}`, version: '', platform: 'Windows', clientFile: '' }]
                                            }))}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-cyan-700 bg-cyan-50 border border-cyan-200 rounded-lg hover:bg-cyan-100 transition-colors"
                                        >
                                            <Plus size={14} />
                                            {t('roadmap.release.browser.add') || 'Add Browser Client'}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Extensions (multi) */}
                        <div className="border border-gray-200 rounded-lg bg-white overflow-hidden">
                            <button
                                type="button"
                                onClick={() => toggleSection('extension')}
                                className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                            >
                                <span className="flex items-center gap-2">
                                    {expandedSections.extension ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                    <Package size={16} className="text-purple-500" />
                                    {t('roadmap.release.tab.extension') || 'Extension'}
                                    {formData.extensions.length > 0 && (
                                        <span className="text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">{formData.extensions.length}</span>
                                    )}
                                </span>
                            </button>
                            {expandedSections.extension && (
                                <div className="px-4 pb-4 space-y-3 border-t border-gray-100 pt-3">
                                    {formData.extensions.map((item, idx) => {
                                        const isLinked = !!item.linkedAssetId;
                                        return (
                                        <div key={item.id} className="border border-gray-100 rounded-lg p-3 bg-gray-50/50 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-medium text-gray-500">#{idx + 1} {item.category}</span>
                                                {!readOnly && (
                                                    <button type="button" onClick={() => setFormData(prev => ({ ...prev, extensions: prev.extensions.filter((_, i) => i !== idx) }))}
                                                        className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                                                        <Minus size={14} />
                                                    </button>
                                                )}
                                            </div>
                                            {!readOnly && (
                                                <div>
                                                    <select
                                                        value={item.linkedAssetId || ''}
                                                        onChange={(e) => {
                                                            const assetId = e.target.value ? Number(e.target.value) : undefined;
                                                            const pkg = extensionPackages.find((p: any) => p.id === assetId);
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                extensions: prev.extensions.map((x, i) => i === idx
                                                                    ? pkg
                                                                        ? { ...x, linkedAssetId: pkg.id, category: pkg.category || x.category, version: pkg.version || '', gitlabBranch: pkg.gitlab_branch || '', packageFile: pkg.file_url || '' }
                                                                        : { ...x, linkedAssetId: undefined, category: 'Biz Extension', version: '', gitlabBranch: '', packageFile: '' }
                                                                    : x)
                                                            }));
                                                        }}
                                                        className="w-full px-2.5 py-1.5 border border-purple-200 bg-purple-50/50 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 focus:outline-none"
                                                    >
                                                        <option value="">🔍 {t('roadmap.release.extension.selectFromAssetLib') || 'Select from Asset Library...'}</option>
                                                        {extensionPackages.map((pkg: any) => (
                                                            <option key={pkg.id} value={pkg.id}>{pkg.asset_name} - {pkg.version} ({pkg.category || '-'})</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}
                                            <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                    <label className="block text-xs text-gray-500 mb-0.5">{t('roadmap.release.extension.category') || 'Category'}</label>
                                                    <select value={item.category}
                                                        onChange={(e) => setFormData(prev => ({ ...prev, extensions: prev.extensions.map((x, i) => i === idx ? { ...x, category: e.target.value } : x) }))}
                                                        className={`w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none ${isLinked ? 'bg-gray-100 text-gray-500' : ''}`}
                                                        disabled={readOnly || isLinked}>
                                                        <option value="Biz Extension">{t('roadmap.release.extension.category.biz') || 'Biz Extension'}</option>
                                                        <option value="Base Extension">{t('roadmap.release.extension.category.base') || 'Base Extension'}</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-xs text-gray-500 mb-0.5">{t('roadmap.release.extension.version') || 'Version'}</label>
                                                    <input type="text" value={item.version} placeholder="e.g., 2.0.0"
                                                        onChange={(e) => setFormData(prev => ({ ...prev, extensions: prev.extensions.map((x, i) => i === idx ? { ...x, version: e.target.value } : x) }))}
                                                        className={`w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none ${isLinked ? 'bg-gray-100 text-gray-500' : ''}`}
                                                        disabled={readOnly || isLinked} readOnly={isLinked} />
                                                </div>
                                                <div>
                                                    <label className="block text-xs text-gray-500 mb-0.5">{t('roadmap.release.extension.gitlabBranch') || 'Gitlab Branch'}</label>
                                                    <input type="text" value={item.gitlabBranch} placeholder="feature/release"
                                                        onChange={(e) => setFormData(prev => ({ ...prev, extensions: prev.extensions.map((x, i) => i === idx ? { ...x, gitlabBranch: e.target.value } : x) }))}
                                                        className={`w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none ${isLinked ? 'bg-gray-100 text-gray-500' : ''}`}
                                                        disabled={readOnly || isLinked} readOnly={isLinked} />
                                                </div>
                                                <div>
                                                    <label className="block text-xs text-gray-500 mb-0.5">{t('roadmap.release.extension.packageFile') || 'Package File'}</label>
                                                    {isLinked ? (
                                                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-green-50 border border-green-200 rounded-lg text-xs text-green-700">
                                                            <CheckCircle size={13} />
                                                            <span>{t('roadmap.release.linkedSystemFile') || '✅ Bound to System File'}</span>
                                                        </div>
                                                    ) : (
                                                        <div className="flex gap-1">
                                                            <input type="text" value={item.packageFile} placeholder="file name"
                                                                onChange={(e) => setFormData(prev => ({ ...prev, extensions: prev.extensions.map((x, i) => i === idx ? { ...x, packageFile: e.target.value } : x) }))}
                                                                className="flex-1 min-w-0 px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                                                                disabled={readOnly} />
                                                            {!readOnly && item.packageFile && (
                                                                <button type="button"
                                                                    onClick={() => setFormData(prev => ({ ...prev, extensions: prev.extensions.map((x, i) => i === idx ? { ...x, packageFile: '' } : x) }))}
                                                                    className="flex items-center justify-center p-1.5 border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                                                                    title={t('common.delete') || 'Delete'}>
                                                                    <Trash2 size={14} className="text-red-400" />
                                                                </button>
                                                            )}
                                                            {!readOnly && (
                                                                <label className={`flex items-center justify-center p-1.5 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors ${uploadingFiles[`ext-${idx}`] ? 'opacity-50 pointer-events-none' : ''}`}>
                                                                    {uploadingFiles[`ext-${idx}`]
                                                                        ? <div className="w-3.5 h-3.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                                                        : <Upload size={14} className="text-gray-500" />}
                                                                    <input type="file" className="hidden"
                                                                        onChange={(e) => {
                                                                        const file = e.target.files?.[0];
                                                                        if (file) handleFileUpload(file, 'release-extension', (filePath) => {
                                                                            setFormData(prev => ({ ...prev, extensions: prev.extensions.map((x, i) => i === idx ? { ...x, packageFile: filePath } : x) }));
                                                                        }, `ext-${idx}`);
                                                                        e.target.value = '';
                                                                    }} />
                                                                </label>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        );
                                    })}
                                    {!readOnly && (
                                        <button type="button"
                                            onClick={() => setFormData(prev => ({
                                                ...prev,
                                                extensions: [...prev.extensions, { id: `ext-${Date.now()}`, category: 'Biz Extension', version: '', gitlabBranch: '', packageFile: '' }]
                                            }))}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors"
                                        >
                                            <Plus size={14} />
                                            {t('roadmap.release.extension.add') || 'Add Extension'}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Deployment Config */}
                        <div className="border border-gray-200 rounded-lg bg-white overflow-hidden">
                            <button
                                type="button"
                                onClick={() => toggleSection('deployment')}
                                className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                            >
                                {expandedSections.deployment ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                <Server size={16} className="text-blue-500" />
                                {t('roadmap.release.tab.deployment') || 'Deployment'}
                            </button>
                            {expandedSections.deployment && (
                                <div className="px-4 pb-4 space-y-4 border-t border-gray-100">
                                    <div className="pt-3 space-y-2">
                                        <label className="block text-xs font-medium text-gray-600">{t('roadmap.release.deployment.nacosConfig') || 'Nacos Config'}</label>
                                        {!readOnly && (
                                            <select
                                                defaultValue=""
                                                onChange={async (e) => {
                                                    const cfgId = e.target.value;
                                                    if (!cfgId) return;
                                                    setLoadingNacosContent(true);
                                                    try {
                                                        const detail = await api.getDeploymentConfigById(Number(cfgId));
                                                        if (detail?.content) {
                                                            setFormData(prev => ({ ...prev, deployment_nacos_config: detail.content }));
                                                        }
                                                    } catch (err) {
                                                        console.error('Failed to load Nacos config content:', err);
                                                    } finally {
                                                        setLoadingNacosContent(false);
                                                    }
                                                }}
                                                className="w-full px-3 py-2 border border-teal-200 bg-teal-50/50 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500 focus:outline-none"
                                            >
                                                <option value="">📑 {t('roadmap.release.deployment.loadTemplate') || 'Load Config Template...'}</option>
                                                {nacosConfigs.map((cfg: any) => (
                                                    <option key={cfg.id} value={cfg.id}>{cfg.config_name} ({cfg.environment}{cfg.version ? ` - ${cfg.version}` : ''})</option>
                                                ))}
                                            </select>
                                        )}
                                        <textarea
                                            rows={6}
                                            value={formData.deployment_nacos_config}
                                            onChange={(e) => setFormData(prev => ({ ...prev, deployment_nacos_config: e.target.value }))}
                                            placeholder={loadingNacosContent ? 'Loading...' : ''}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                            disabled={readOnly || loadingNacosContent}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="block text-xs font-medium text-gray-600">{t('roadmap.release.deployment.nginxConfig') || 'Nginx Config'}</label>
                                        {!readOnly && (
                                            <select
                                                defaultValue=""
                                                onChange={async (e) => {
                                                    const cfgId = e.target.value;
                                                    if (!cfgId) return;
                                                    setLoadingNginxContent(true);
                                                    try {
                                                        const detail = await api.getDeploymentConfigById(Number(cfgId));
                                                        if (detail?.content) {
                                                            setFormData(prev => ({ ...prev, deployment_nginx_config: detail.content }));
                                                        }
                                                    } catch (err) {
                                                        console.error('Failed to load Nginx config content:', err);
                                                    } finally {
                                                        setLoadingNginxContent(false);
                                                    }
                                                }}
                                                className="w-full px-3 py-2 border border-orange-200 bg-orange-50/50 rounded-lg text-sm focus:ring-2 focus:ring-orange-500 focus:border-orange-500 focus:outline-none"
                                            >
                                                <option value="">📑 {t('roadmap.release.deployment.loadTemplate') || 'Load Config Template...'}</option>
                                                {nginxConfigs.map((cfg: any) => (
                                                    <option key={cfg.id} value={cfg.id}>{cfg.config_name} ({cfg.environment}{cfg.version ? ` - ${cfg.version}` : ''})</option>
                                                ))}
                                            </select>
                                        )}
                                        <textarea
                                            rows={6}
                                            value={formData.deployment_nginx_config}
                                            onChange={(e) => setFormData(prev => ({ ...prev, deployment_nginx_config: e.target.value }))}
                                            placeholder={loadingNginxContent ? 'Loading...' : ''}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                                            disabled={readOnly || loadingNginxContent}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex items-center justify-between gap-3">
                    <div>
                        {!!release?.id && !readOnly && (
                            <button
                                onClick={handleRequestDelete}
                                disabled={isSaving || isDeleting}
                                className="px-5 py-2.5 text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors font-medium flex items-center gap-2 disabled:opacity-50"
                            >
                                <Trash2 size={16} />
                                {t('common.delete')}
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={onClose}
                            disabled={isSaving}
                            className="px-5 py-2.5 text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg transition-colors font-medium"
                        >
                            {readOnly ? (t('common.close') || 'Close') : t('roadmap.release.cancel')}
                        </button>
                        {!readOnly ? (
                            <button
                                onClick={handleSave}
                                disabled={isSaving || !formData.release_date || !formData.product_name || !formData.version}
                                className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium shadow-sm flex items-center gap-2"
                            >
                                {isSaving ? (
                                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                ) : (
                                    <Save size={18} />
                                )}
                                {isSaving ? t('roadmap.release.saving') : publishMode ? (t('iteration.action.publish') || '发布') : (release ? t('roadmap.release.update') : t('roadmap.release.save'))}
                            </button>
                        ) : null}
                    </div>
                </div>
            </div>
            <EmailVerificationDialog
                isOpen={showDeleteVerification}
                title={t('roadmap.release.deleteTitle')}
                message={t('roadmap.release.deleteMessage')}
                userEmail={user?.email || ''}
                onConfirm={handleVerifyAndDelete}
                onCancel={() => setShowDeleteVerification(false)}
                onSendCode={handleSendDeleteCode}
            />
        </>
    );
};

export default ReleaseHistoryDrawer;
