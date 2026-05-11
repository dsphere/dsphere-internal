import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../../contexts/useLanguage';
import { ProductLine, ProductLineGitRepo } from '../../../types';
import { Save, Loader2, Package, Link as LinkIcon, Image, Trash2, Info, FileText, FileJson, Upload, Globe, Database, ListTree, Plus, GitBranch, Download, ChevronDown } from 'lucide-react';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import { api } from '../../../services/api';
import { useNotification } from '../../../contexts/useNotification';
import { useAuth } from '../../../contexts/useAuth';
import { useStorageQuotaUpload } from '../../../hooks/useStorageQuotaUpload';
import EmailVerificationDialog from '../../uicontrols/EmailVerificationDialog';
import StorageQuotaConfirmDialog from '../../uicontrols/StorageQuotaConfirmDialog';
import StandardSubPage from '../../uicontrols/StandardSubPage';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import ProductStructureVersionList from './ProductStructureVersionList';
import ProductStructureDetail from './ProductStructureDetail';
import DatabaseMetaTab from './DatabaseMetaTab';
import APIListTab from './APIListTab';

type DetailListTab = 'OVERVIEW' | 'RESOURCE_VERSIONS' | 'DATABASE_META' | 'API_LIST';

const DETAIL_LIST_TAB_VALUES: DetailListTab[] = ['OVERVIEW', 'RESOURCE_VERSIONS', 'DATABASE_META', 'API_LIST'];
const isValidDetailListTab = (v: string): v is DetailListTab => DETAIL_LIST_TAB_VALUES.includes(v as DetailListTab);
const SSH_GIT_REPO_REGEX = /^[^\s@]+@[^:\s]+:[^\s]+\.git$/;
type InfoDrawerTab = 'BASIC' | 'GIT_REPO';

const RESOURCE_VERSION_TEMPLATE_FILES: Record<string, unknown> = {
    'Menu.json': {
        ROOT: {
            name: 'Root Menu',
            uid: 'root',
            children: [
                {
                    name: 'Top Level Menu',
                    uid: 'menu_top_level',
                    children: [
                        {
                            name: 'Sub Menu',
                            uid: 'menu_sub_item',
                            children: []
                        }
                    ]
                }
            ]
        }
    },
    'Strategy.json': [
        {
            code: 'STRATEGY_CLASSIFY_EXAMPLE',
            name: 'Example Strategy Group',
            children: [
                {
                    code: 'STRATEGY_EXAMPLE_ITEM',
                    name: 'Example Strategy Item'
                }
            ]
        }
    ],
    'Feature.json': [
        {
            configCode: 'feature_example',
            name: 'Example Feature'
        }
    ],
    'AllFeature.json': [
        {
            configCode: 'feature_example',
            name: 'Example Feature',
            des: 'Feature description',
            menuUids: ['menu_sub_item'],
            dependenciesEl: [],
            mutexEl: [],
            since: ['1.0.0'],
            ext: {}
        }
    ],
    'AllFeatureGroup.json': ['feature_example']
};

const slugifyCodePart = (raw: string, fallback = 'item') => {
    const normalized = String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return normalized || fallback;
};

const createAutoResourceVersionPayload = (
    productLineName: string,
    nodes: Array<{ id: string; parentId?: string | null; nodeType: 'collection' | 'folder' | 'request'; name: string; sortOrder?: number }>,
    requests: Array<{ nodeId: string; protocol?: string | null; httpMethod?: string | null; requestUrl?: string | null; description?: string | null; sourcePageUrls?: string[] | null }>
) => {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const requestByNodeId = new Map(requests.map((request) => [request.nodeId, request]));
    const childrenMap = new Map<string, typeof nodes>();
    nodes.forEach((node) => {
        const key = String(node.parentId || '__root__');
        const rows = childrenMap.get(key) || [];
        rows.push(node);
        childrenMap.set(key, rows);
    });
    childrenMap.forEach((rows) => {
        rows.sort((a, b) => (Number(a.sortOrder || 0) - Number(b.sortOrder || 0)) || a.name.localeCompare(b.name));
    });

    const menuUidByNodeId = new Map<string, string>();
    const buildMenuNode = (node: typeof nodes[number]) => {
        const uid = `menu_${slugifyCodePart(node.name, slugifyCodePart(node.id, 'node'))}_${slugifyCodePart(node.id, 'node')}`;
        menuUidByNodeId.set(node.id, uid);
        const children = (childrenMap.get(node.id) || []).map(buildMenuNode);
        return {
            name: node.name || 'Untitled',
            uid,
            children
        };
    };

    const rootChildren = (childrenMap.get('__root__') || []).map(buildMenuNode);
    const menu_json = {
        ROOT: {
            name: `${productLineName || 'Product'} Root`,
            uid: 'root',
            children: rootChildren
        }
    };

    const requestNodes = nodes.filter((node) => node.nodeType === 'request');
    const featureRows = requestNodes.map((node, index) => {
        const req = requestByNodeId.get(node.id);
        const method = String(req?.httpMethod || 'GET').toUpperCase();
        const urlPart = slugifyCodePart(String(req?.requestUrl || ''), slugifyCodePart(node.name, `request_${index + 1}`));
        const configCode = `api_${method.toLowerCase()}_${urlPart}`;
        const uid = menuUidByNodeId.get(node.id) || `menu_request_${index + 1}`;
        const sourceUrls = Array.isArray(req?.sourcePageUrls) ? req?.sourcePageUrls?.filter(Boolean) : [];
        return {
            configCode,
            name: node.name || `${method} ${String(req?.requestUrl || '').trim() || `request_${index + 1}`}`,
            des: String(req?.description || '').trim() || undefined,
            menuUids: [uid],
            dependenciesEl: [],
            mutexEl: [],
            since: ['1.0.0'],
            ext: {
                protocol: req?.protocol || 'http',
                httpMethod: method,
                requestUrl: req?.requestUrl || null,
                sourcePageUrls: sourceUrls
            }
        };
    });

    const feature_json = featureRows.map((row) => ({ configCode: row.configCode, name: row.name }));
    const all_feature_json = featureRows;
    const feature_group_json = featureRows.map((row) => row.configCode);

    const findTopRootNode = (nodeId: string) => {
        let current = nodeById.get(nodeId);
        let last = current;
        while (current && current.parentId) {
            last = current;
            current = nodeById.get(String(current.parentId));
        }
        return current || last;
    };
    const featureByTopRoot = new Map<string, Array<{ code: string; name: string }>>();
    featureRows.forEach((row, index) => {
        const requestNode = requestNodes[index];
        const rootNode = requestNode ? findTopRootNode(requestNode.id) : null;
        const key = rootNode?.id || '__default__';
        const rows = featureByTopRoot.get(key) || [];
        rows.push({ code: row.configCode, name: row.name });
        featureByTopRoot.set(key, rows);
    });
    const strategy_json = Array.from(featureByTopRoot.entries()).map(([rootId, items], index) => {
        const rootNode = rootId === '__default__' ? null : nodeById.get(rootId);
        const groupName = rootNode?.name || `Auto Group ${index + 1}`;
        return {
            code: `STRATEGY_${slugifyCodePart(groupName, `group_${index + 1}`).toUpperCase()}`,
            name: groupName,
            children: items.map((item) => ({ code: item.code, name: item.name }))
        };
    });

    return {
        menu_json,
        strategy_json,
        feature_json,
        all_feature_json,
        feature_group_json
    };
};

const normalizeGitRepoRows = (repos: ProductLineGitRepo[] | null | undefined, fallbackGitRepo?: string | null): ProductLineGitRepo[] => {
    if (Array.isArray(repos) && repos.length > 0) {
        return repos.map((repo) => ({
            id: repo.id,
            git_repo: String(repo.git_repo || ''),
            description: String(repo.description || '')
        }));
    }
    const normalizedFallback = String(fallbackGitRepo || '').trim();
    if (!normalizedFallback) return [];
    return [{ git_repo: normalizedFallback, description: '' }];
};

interface ProductLineDetailProps {
    productLine: ProductLine | null; // null means new
    onBack: () => void;
    onSave?: () => void; // Callback to refresh parent list
}

const ProductLineDetail: React.FC<ProductLineDetailProps> = ({ productLine, onBack, onSave }) => {
    const { t: rawT } = useLanguage();
    const t = useCallback((key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    }, [rawT]);
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const {
        quotaDialogOpen,
        closeQuotaDialog,
        preflightFiles,
        handleUploadErrorBody,
    } = useStorageQuotaUpload();
    // Basic Info Drawer State
    const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
    const [infoDrawerTab, setInfoDrawerTab] = useState<InfoDrawerTab>('BASIC');
    const [formData, setFormData] = useState<Partial<ProductLine>>({
        name: '',
        description: '',
        logo_url: '',
        website: ''
    });
    const [gitRepoRows, setGitRepoRows] = useState<ProductLineGitRepo[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [isUploadingLogo, setIsUploadingLogo] = useState(false);
    const [isDeleteVerificationOpen, setIsDeleteVerificationOpen] = useState(false);
    const [isDeletingProductLine, setIsDeletingProductLine] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [searchParams, setSearchParams] = useSearchParams();
    const DETAIL_TAB_PARAM = 'plTab';
    const tabFromUrl = searchParams.get(DETAIL_TAB_PARAM);
    const initialTab: DetailListTab = isValidDetailListTab(tabFromUrl || '') ? (tabFromUrl as DetailListTab) : 'OVERVIEW';
    const [activeListTab, setActiveListTab] = useState<DetailListTab>(initialTab);

    useEffect(() => {
        const t = searchParams.get(DETAIL_TAB_PARAM);
        if (t && isValidDetailListTab(t)) {
            setActiveListTab(t as DetailListTab);
        }
    }, [searchParams]);

    const setListTab = (tab: DetailListTab) => {
        setActiveListTab(tab);
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set(DETAIL_TAB_PARAM, tab);
            return next;
        }, { replace: true });
    };

    const [resourceReloadToken, setResourceReloadToken] = useState(0);
    const [resourceImportTriggerToken, setResourceImportTriggerToken] = useState(0);
    const [resourceAutoGenerating, setResourceAutoGenerating] = useState(false);
    const [databaseMetaToolbar, setDatabaseMetaToolbar] = useState<React.ReactNode>(null);
    const [apiListToolbar, setApiListToolbar] = useState<React.ReactNode>(null);
    const [resourceVersionToolbar, setResourceVersionToolbar] = useState<React.ReactNode>(null);
    const [selectedResourceVersionId, setSelectedResourceVersionId] = useState<string | null>(null);
    const [showResourceImportMenu, setShowResourceImportMenu] = useState(false);
    const resourceImportMenuRef = useRef<HTMLDivElement>(null);
    const lastLoadedProductLineIdRef = useRef<string | null>(null);
    const lastSyncedProductLineIdRef = useRef<string | null>(null);

    const productLineIdFromUrl = searchParams.get('productLineId') || '';
    useEffect(() => {
        const currentProductLineId = String(productLine?.id || '').trim();
        if (!currentProductLineId) {
            const isFreshCreateState = (
                !lastLoadedProductLineIdRef.current
                && !lastSyncedProductLineIdRef.current
            );
            const isOpeningExistingFromUrl = Boolean(productLineIdFromUrl.trim());
            if (isFreshCreateState) {
                setFormData({ name: '', description: '', logo_url: '', website: '' });
                setGitRepoRows([]);
                setInfoDrawerTab('BASIC');
                if (!isOpeningExistingFromUrl) {
                    setInfoDrawerOpen(true);
                }
            }
            return;
        }

        if (lastSyncedProductLineIdRef.current !== currentProductLineId) {
            setFormData({
                name: productLine?.name || '',
                description: productLine?.description || '',
                logo_url: productLine?.logo_url || '',
                website: productLine?.website || ''
            });
            setGitRepoRows(normalizeGitRepoRows(productLine?.git_repos, productLine?.git_repo));
            setInfoDrawerTab('BASIC');
            lastSyncedProductLineIdRef.current = currentProductLineId;
        }

        lastLoadedProductLineIdRef.current = currentProductLineId;
    }, [productLine?.id, productLineIdFromUrl]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (resourceImportMenuRef.current && !resourceImportMenuRef.current.contains(event.target as Node)) {
                setShowResourceImportMenu(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // --- Basic Info Handlers ---

    const handleSaveBasic = async () => {
        if (!formData.name?.trim()) {
            showNotification(t('roadmap.settings.nameRequired'), 'error');
            return;
        }

        setIsSaving(true);
        try {
            let savedLine: ProductLine;
            if (productLine) {
                // Update
                savedLine = await api.updateProductLine({ ...formData, id: productLine.id });
                showNotification(t('roadmap.settings.updateSuccess'), 'success');
            } else {
                // Create
                const createPayload: Partial<ProductLine> = { ...formData };
                if (gitRepoRows.length > 0) {
                    createPayload.git_repos = gitRepoRows.map((repo) => ({
                        git_repo: String(repo.git_repo || '').trim(),
                        description: String(repo.description || '').trim()
                    }));
                }
                savedLine = await api.createProductLine(createPayload);
                showNotification(t('roadmap.settings.createSuccess'), 'success');
            }
            if (onSave) onSave();
            setInfoDrawerOpen(false);

            // If it was new, we might want to navigate or just close.
            // In a real app we'd redirect to the ID url, here we rely on parent refresh or close.
            if (!productLine) {
                onBack();
            }

        } catch (error) {
            console.error('Failed to save product line', error);
            showNotification(t('roadmap.settings.saveError'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const validateGitRepoRows = () => {
        const normalizedRows = gitRepoRows
            .map((repo) => ({
                git_repo: String(repo.git_repo || '').trim(),
                description: String(repo.description || '').trim()
            }))
            .filter((repo) => repo.git_repo || repo.description);
        if (normalizedRows.length === 0) {
            return [];
        }
        for (const row of normalizedRows) {
            if (!row.git_repo) {
                showNotification(t('roadmap.settings.gitRepoRequired') || 'Git Repo is required.', 'error');
                return null;
            }
            if (!SSH_GIT_REPO_REGEX.test(row.git_repo)) {
                showNotification(
                    t('roadmap.settings.gitRepoSshFormatRequired') || 'Git Repo must use SSH format like dsphere@github.com:dsphere/internal.git',
                    'error'
                );
                return null;
            }
        }
        return normalizedRows;
    };

    const handleSaveGitRepos = async () => {
        if (!productLine?.id) {
            showNotification(t('roadmap.settings.saveBasicBeforeGitRepos') || 'Please save basic information first.', 'warning');
            return;
        }
        const normalizedRows = validateGitRepoRows();
        if (normalizedRows === null) return;

        setIsSaving(true);
        try {
            await api.updateProductLine({
                id: productLine.id,
                git_repos: normalizedRows
            });
            showNotification(t('roadmap.settings.updateSuccess'), 'success');
            if (onSave) onSave();
            setInfoDrawerOpen(false);
        } catch (error) {
            console.error('Failed to save product line git repos', error);
            showNotification(t('roadmap.settings.saveError'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const addGitRepoRow = () => {
        setGitRepoRows((prev) => [...prev, { git_repo: '', description: '' }]);
    };

    const updateGitRepoRow = (index: number, patch: Partial<ProductLineGitRepo>) => {
        setGitRepoRows((prev) => prev.map((repo, repoIndex) => (repoIndex === index ? { ...repo, ...patch } : repo)));
    };

    const removeGitRepoRow = (index: number) => {
        setGitRepoRows((prev) => prev.filter((_, repoIndex) => repoIndex !== index));
    };

    const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            showNotification(t('error.upload.image'), 'error');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            showNotification(t('common.error.fileSizeExceeded'), 'error');
            return;
        }

        setIsUploadingLogo(true);
        try {
            const allowed = await preflightFiles([file]);
            if (!allowed) return;

            const formData = new FormData();
            formData.append('file', file);
            formData.append('folder', 'product-logos');

            const response = await fetch('/api/upload', {
                method: 'POST',
                body: formData,
                credentials: 'include'
            });

            const rawText = await response.text();
            let data: { filePath?: string } = {};
            try {
                data = rawText ? (JSON.parse(rawText) as typeof data) : {};
            } catch {
                data = {};
            }

            if (!response.ok) {
                if (handleUploadErrorBody(data)) return;
                throw new Error(t('common.uploadFailed'));
            }
            const logoUrl = `/api/oss/proxy?key=${encodeURIComponent(data.filePath)}`;
            setFormData(prev => ({ ...prev, logo_url: logoUrl }));
            showNotification(t('roadmap.message.logoUploaded'), 'success');
        } catch (error) {
            console.error('Failed to upload logo:', error);
            showNotification(t('roadmap.message.logoUploadFailed'), 'error');
        } finally {
            setIsUploadingLogo(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleRequestDeleteProductLine = () => {
        if (!productLine?.id) return;
        if (!user?.email) {
            showNotification(t('roadmap.settings.userEmailNotFound'), 'error');
            return;
        }
        setIsDeleteVerificationOpen(true);
    };

    const handleDownloadResourceVersionTemplate = async () => {
        try {
            const { default: JSZip } = await import('jszip');
            const zip = new JSZip();
            Object.entries(RESOURCE_VERSION_TEMPLATE_FILES).forEach(([fileName, fileContent]) => {
                zip.file(fileName, `${JSON.stringify(fileContent, null, 2)}\n`);
            });
            const zipBlob = await zip.generateAsync({ type: 'blob' });
            const objectUrl = URL.createObjectURL(zipBlob);
            const anchor = document.createElement('a');
            anchor.href = objectUrl;
            anchor.download = 'resource-version-template.zip';
            anchor.click();
            URL.revokeObjectURL(objectUrl);
            showNotification(
                t('license.resourceList.templateDownloaded') || 'Template downloaded. Edit files offline and import them as a new resource version.',
                'success'
            );
        } catch (error) {
            console.error('Failed to download resource version template', error);
            showNotification(
                t('license.resourceList.templateDownloadFailed') || 'Failed to download template file.',
                'error'
            );
        }
    };

    const handleAutoGenerateResourceVersion = async () => {
        if (!productLine?.id) return;
        setResourceAutoGenerating(true);
        try {
            const apiList = await api.getProductLineApiList(productLine.id);
            const nodes = Array.isArray(apiList?.nodes) ? apiList.nodes : [];
            const requests = Array.isArray(apiList?.requests) ? apiList.requests : [];
            const generated = createAutoResourceVersionPayload(
                String(productLine.name || ''),
                nodes,
                requests
            );
            const version = `auto-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;
            const description = `Auto generated from API List (${new Date().toLocaleString()})`;
            const result = await api.importProductLineResourceVersion(productLine.id, {
                version,
                description,
                ...generated
            });
            setResourceReloadToken((v) => v + 1);
            if (result?.id) {
                setSelectedResourceVersionId(String(result.id));
            }
            showNotification(t('license.resourceList.generateSuccess') || 'Product structure generated successfully.', 'success');
        } catch (error) {
            console.error('Failed to auto-generate product structure', error);
            showNotification(t('license.resourceList.generateFailed') || 'Failed to generate product structure.', 'error');
        } finally {
            setResourceAutoGenerating(false);
        }
    };

    const handleSendDeleteVerificationCode = async () => {
        if (!user?.email) {
            throw new Error(t('roadmap.settings.userEmailNotFound'));
        }
        await api.sendLoginCode(user.email, 'ACTION_VERIFICATION', t('roadmap.settings.deleteTitle'));
    };

    const handleVerifyAndDeleteProductLine = async (code: string) => {
        if (!productLine?.id || !user?.email) return;
        setIsDeletingProductLine(true);
        try {
            await api.verifyActionCode(user.email, code);
            await api.deleteProductLine(productLine.id);
            showNotification(t('roadmap.settings.deleteSuccess'), 'success');
            setIsDeleteVerificationOpen(false);
            if (onSave) onSave();
            onBack();
        } catch (error: any) {
            console.error('Failed to delete product line', error);
            const message = error?.response?.data?.error || t('roadmap.settings.deleteOrVerifyFailed') || t('roadmap.settings.deleteError');
            showNotification(message, 'error');
            throw error;
        } finally {
            setIsDeletingProductLine(false);
        }
    };

    const displayGitRepos = normalizeGitRepoRows(productLine?.git_repos, productLine?.git_repo);
    const primaryGitRepo = displayGitRepos[0]?.git_repo || '';

    return (
        <div className="h-full relative">
            <StandardSubPage
                onBack={onBack}
                title={productLine ? (
                    <>
                        {productLine.name}
                        <span className="text-gray-400 font-normal"> / {t('roadmap.productLineDetail.titleSuffix')}</span>
                    </>
                ) : (
                    t('roadmap.settings.addProductLine')
                )}
                headerMeta={productLine ? (
                    <>
                        <div className="flex flex-wrap items-center gap-4 mt-1 text-sm text-gray-500">
                            <div className="flex items-center gap-1.5 shrink-0 min-w-0">
                                {productLine.logo_url ? (
                                    <img
                                        src={productLine.logo_url}
                                        alt=""
                                        className="h-4 w-4 rounded object-contain border border-gray-200"
                                        loading="lazy"
                                        decoding="async"
                                    />
                                ) : (
                                    <Package size={14} className="text-gray-400 shrink-0" />
                                )}
                                <span className="font-medium text-gray-700 truncate max-w-[min(28rem,calc(100vw-8rem))]">{productLine.name}</span>
                            </div>
                            {primaryGitRepo ? (
                                <div className="flex items-center gap-1.5 text-sm text-gray-600 shrink-0 min-w-0">
                                    <LinkIcon size={14} className="text-gray-400 shrink-0" />
                                    <span className="truncate max-w-[min(20rem,calc(100vw-10rem))]">{primaryGitRepo}</span>
                                </div>
                            ) : null}
                            {productLine.website ? (
                                <a
                                    href={productLine.website}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 shrink-0"
                                >
                                    <Globe size={14} className="shrink-0" />
                                    <span>{t('roadmap.productLineDetail.websiteLink')}</span>
                                </a>
                            ) : null}
                        </div>
                    </>
                ) : undefined}
                headerActions={productLine ? (
                    <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
                        {activeListTab === 'RESOURCE_VERSIONS' && !selectedResourceVersionId ? (
                            <>
                                <CardListActionButton
                                    variant="secondary"
                                    onClick={handleAutoGenerateResourceVersion}
                                    icon={resourceAutoGenerating ? <Loader2 size={16} className="animate-spin" /> : <GitBranch size={16} />}
                                    label={t('license.resourceList.autoGenerate') || 'Auto Generate'}
                                    className="justify-center shrink-0"
                                    disabled={resourceAutoGenerating}
                                />
                                <div className="relative shrink-0" ref={resourceImportMenuRef}>
                                    <button
                                        type="button"
                                        onClick={() => setShowResourceImportMenu((prev) => !prev)}
                                        className="flex items-center gap-2 bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors shadow-sm whitespace-nowrap font-medium"
                                    >
                                        <Upload size={18} />
                                        <span className="hidden sm:inline">{t('license.resourceList.importNew')}</span>
                                        <ChevronDown size={14} className="text-gray-400" />
                                    </button>
                                    {showResourceImportMenu ? (
                                        <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-xl border border-gray-100 py-1 z-50 animate-fade-in">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setResourceImportTriggerToken((v) => v + 1);
                                                    setShowResourceImportMenu(false);
                                                }}
                                                className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                                            >
                                                <Upload size={16} className="text-blue-500" />
                                                <span>{t('license.resourceList.importNew')}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    void handleDownloadResourceVersionTemplate();
                                                    setShowResourceImportMenu(false);
                                                }}
                                                className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                                            >
                                                <Download size={16} className="text-green-500" />
                                                <span>{t('license.resourceList.downloadTemplate') || 'Download Template'}</span>
                                            </button>
                                        </div>
                                    ) : null}
                                </div>
                            </>
                        ) : null}
                        {activeListTab === 'RESOURCE_VERSIONS' && selectedResourceVersionId && resourceVersionToolbar
                            ? resourceVersionToolbar
                            : null}
                        {activeListTab === 'DATABASE_META' && databaseMetaToolbar
                            ? databaseMetaToolbar
                            : null}
                        {activeListTab === 'API_LIST' && apiListToolbar
                            ? apiListToolbar
                            : null}
                        {activeListTab === 'OVERVIEW' ? (
                            <CardListActionButton
                                variant="secondary"
                                onClick={() => {
                                    setInfoDrawerTab('BASIC');
                                    setInfoDrawerOpen(true);
                                }}
                                icon={<FileText size={16} className="shrink-0" />}
                                label={<span className="hidden sm:inline">{rawT('common.detail')}</span>}
                                className="shrink-0"
                            />
                        ) : null}
                    </div>
                ) : undefined}
                tabs={productLine ? (
                    <>
                        <button
                            onClick={() => setListTab('OVERVIEW')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeListTab === 'OVERVIEW' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <Info size={16} /> {t('roadmap.tab.overview') || 'Overview'}
                        </button>
                        <button
                            onClick={() => setListTab('RESOURCE_VERSIONS')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeListTab === 'RESOURCE_VERSIONS' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <FileJson size={16} /> {t('roadmap.tab.productStructure') || 'Product Structure'}
                        </button>
                        <button
                            onClick={() => setListTab('DATABASE_META')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeListTab === 'DATABASE_META' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <Database size={16} /> {t('roadmap.tab.databaseMeta')}
                        </button>
                        <button
                            onClick={() => setListTab('API_LIST')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeListTab === 'API_LIST' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <ListTree size={16} /> {t('roadmap.tab.apiList')}
                        </button>
                    </>
                ) : undefined}
                contentClassName="flex-1 min-h-0 overflow-y-auto p-6 bg-gray-50/50"
            >
                <div className="w-full space-y-6">
                    {!productLine ? (
                        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-300">
                            <h3 className="text-lg font-medium text-gray-900">{t('roadmap.settings.createFirst')}</h3>
                            <p className="text-gray-500 mb-6">{t('roadmap.settings.saveDetailsFirst')}</p>
                            <button
                                onClick={() => {
                                    setInfoDrawerTab('BASIC');
                                    setInfoDrawerOpen(true);
                                }}
                                className="px-4 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 font-medium"
                            >
                                {t('roadmap.settings.openDetails')}
                            </button>
                        </div>
                    ) : activeListTab === 'OVERVIEW' ? (
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-6">
                            <div className="flex items-center gap-4">
                                {productLine.logo_url ? (
                                    <img
                                        src={productLine.logo_url}
                                        alt={`${productLine.name || 'Product line'} logo`}
                                        className="h-14 w-14 rounded-lg object-contain border border-gray-200"
                                    />
                                ) : (
                                    <div className="h-14 w-14 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center">
                                        <Package size={24} className="text-gray-400" />
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <h3 className="text-xl font-semibold text-gray-900 truncate">{productLine.name || '-'}</h3>
                                    <p className="text-sm text-gray-500">{t('roadmap.productLineDetail.titleSuffix')}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{t('roadmap.settings.sourceProjectName')}</p>
                                    {displayGitRepos.length > 0 ? (
                                        <div className="mt-2 space-y-2">
                                            {displayGitRepos.map((repo, index) => (
                                                <div key={`overview-git-repo-${index}`} className="rounded border border-gray-200 bg-white px-3 py-2">
                                                    <p className="text-sm text-gray-800 break-all">{repo.git_repo}</p>
                                                    <p className="mt-1 text-xs text-gray-500 break-words">{repo.description || '-'}</p>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="mt-1 text-sm text-gray-800">-</p>
                                    )}
                                </div>
                                <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{t('roadmap.settings.website')}</p>
                                    {productLine.website ? (
                                        <a
                                            href={productLine.website}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="mt-1 inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 break-all"
                                        >
                                            <Globe size={14} />
                                            {productLine.website}
                                        </a>
                                    ) : (
                                        <p className="mt-1 text-sm text-gray-800">-</p>
                                    )}
                                </div>
                            </div>

                            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{t('roadmap.settings.description')}</p>
                                <div
                                    className="mt-2 prose prose-sm max-w-none text-gray-700"
                                    dangerouslySetInnerHTML={{ __html: productLine.description || '<p>-</p>' }}
                                />
                            </div>
                        </div>
                    ) : activeListTab === 'RESOURCE_VERSIONS' ? (
                        selectedResourceVersionId ? (
                            <div className="flex flex-col min-h-[520px] h-full">
                                <ProductStructureDetail
                                    versionId={selectedResourceVersionId}
                                    onClose={() => setSelectedResourceVersionId(null)}
                                    embedInPanel={true}
                                    showBackButton={true}
                                    menuTabQaCatalogLayout={true}
                                    registerToolbar={setResourceVersionToolbar}
                                    onSaved={(record) => {
                                        if (record?.id && record.id !== selectedResourceVersionId) {
                                            setSelectedResourceVersionId(record.id);
                                            setResourceReloadToken((v) => v + 1);
                                        }
                                    }}
                                />
                            </div>
                        ) : (
                        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm flex flex-col min-h-[520px]">
                            <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                                <ProductStructureVersionList
                                    productLineId={productLine?.id}
                                    reloadToken={resourceReloadToken}
                                    importTriggerToken={resourceImportTriggerToken}
                                    onViewDetail={(id) => setSelectedResourceVersionId(id)}
                                />
                            </div>
                        </div>
                        )
                    ) : activeListTab === 'DATABASE_META' ? (
                        <DatabaseMetaTab productLineId={productLine!.id} t={t} registerToolbar={setDatabaseMetaToolbar} />
                    ) : activeListTab === 'API_LIST' ? (
                        <APIListTab productLineId={productLine!.id} t={t} registerToolbar={setApiListToolbar} />
                    ) : (
                        null
                    )}
                </div>
            </StandardSubPage>

            {/* Basic Info Drawer */}
            <StandardDrawer
                isOpen={infoDrawerOpen}
                onClose={() => setInfoDrawerOpen(false)}
                title={infoDrawerTab === 'BASIC' ? t('roadmap.settings.basicInfo') : (t('roadmap.settings.gitRepoTab') || 'Git Repo')}
                headerIcon={<Info size={20} />}
                widthClass="MiddleDrawerWidth"
                contentClassName="flex min-h-0 flex-1 flex-col overflow-y-auto p-6 bg-white"
                headerTabItems={[
                    {
                        id: 'basic',
                        label: t('roadmap.settings.basicInfo'),
                        icon: <FileText size={14} />,
                        isActive: infoDrawerTab === 'BASIC',
                        onClick: () => setInfoDrawerTab('BASIC')
                    },
                    {
                        id: 'git-repo',
                        label: t('roadmap.settings.gitRepoTab') || 'Git Repo',
                        icon: <GitBranch size={14} />,
                        isActive: infoDrawerTab === 'GIT_REPO',
                        onClick: () => setInfoDrawerTab('GIT_REPO')
                    }
                ]}
                footerDeleteAction={{
                    label: 'Delete',
                    icon: <Trash2 size={14} />,
                    onClick: handleRequestDeleteProductLine,
                    disabled: !productLine?.id || isSaving,
                    variant: 'danger'
                }}
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel'),
                        onClick: () => setInfoDrawerOpen(false),
                        variant: 'secondary'
                    },
                    {
                        id: 'save',
                        label: isSaving ? t('roadmap.settings.saving') : t('roadmap.settings.save'),
                        icon: isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />,
                        onClick: infoDrawerTab === 'BASIC' ? handleSaveBasic : handleSaveGitRepos,
                        disabled: isSaving,
                        variant: 'primary'
                    }
                ]}
            >
                <div className="space-y-5">
                    {infoDrawerTab === 'BASIC' ? (
                        <>
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <Info size={14} />
                                    </span>
                                    <span>{t('roadmap.settings.basicInfo')}</span>
                                </h3>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.settings.name')} <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.name || ''}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        placeholder={t('roadmap.settings.namePlaceholder')}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.settings.website')}
                                    </label>
                                    <input
                                        type="url"
                                        value={formData.website || ''}
                                        onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        placeholder={t('roadmap.settings.websitePlaceholder')}
                                    />
                                </div>
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <FileText size={14} />
                                    </span>
                                    <span>{t('roadmap.settings.description')}</span>
                                </h3>
                                <div>
                                    <RichTextEditor
                                        value={formData.description || ''}
                                        onChange={(value) => setFormData({ ...formData, description: value })}
                                        placeholder={t('roadmap.settings.descriptionPlaceholder')}
                                        className="h-[160px]"
                                    />
                                </div>
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <Image size={14} />
                                    </span>
                                    <span>{t('roadmap.settings.logo')}</span>
                                </h3>
                                <div className="border border-dashed border-gray-300 rounded-lg p-4">
                                    {formData.logo_url ? (
                                        <div className="space-y-3">
                                            <img src={formData.logo_url} alt="logo" className="max-h-24 object-contain" />
                                            <button
                                                type="button"
                                                onClick={() => setFormData({ ...formData, logo_url: '' })}
                                                className="text-xs text-red-600 hover:underline"
                                            >
                                                {t('roadmap.settings.removeLogo')}
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="text-xs text-gray-500">{t('roadmap.settings.logoHint')}</div>
                                    )}
                                    <div className="mt-3 flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => fileInputRef.current?.click()}
                                            className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
                                            disabled={isUploadingLogo}
                                        >
                                            {isUploadingLogo ? <Loader2 size={14} className="animate-spin" /> : <Image size={14} />}
                                            {isUploadingLogo ? t('roadmap.settings.uploading') : t('roadmap.settings.uploadLogo')}
                                        </button>
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={handleLogoUpload}
                                        />
                                    </div>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                    <GitBranch size={14} />
                                </span>
                                <span>{t('roadmap.settings.gitRepoTab') || 'Git Repo'}</span>
                            </h3>
                            <div className="flex items-center justify-between">
                                <p className="text-sm text-gray-600">
                                    {t('roadmap.settings.gitRepoTabHint') || 'Add one or more Git repositories in SSH format.'}
                                </p>
                                <CardListActionButton
                                    variant="primary"
                                    onClick={addGitRepoRow}
                                    icon={<Plus size={16} />}
                                    label={t('roadmap.settings.addGitRepo') || 'Add Git Repo'}
                                />
                            </div>
                            {gitRepoRows.length === 0 ? (
                                <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-500">
                                    {t('roadmap.settings.noGitRepos') || 'No Git repositories added yet.'}
                                </div>
                            ) : (
                                gitRepoRows.map((repo, index) => (
                                    <div key={`git-repo-row-${index}`} className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-3">
                                        <div className="flex items-center justify-between gap-3">
                                            <p className="text-sm font-medium text-gray-700">
                                                {(t('roadmap.settings.gitRepoItem') || 'Git Repo #{index}').replace('{index}', String(index + 1))}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => removeGitRepoRow(index)}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-red-600 border border-red-200 rounded-md hover:bg-red-50"
                                            >
                                                <Trash2 size={14} />
                                                {t('common.delete') || 'Delete'}
                                            </button>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                                {t('roadmap.settings.sourceProjectName')}
                                            </label>
                                            <input
                                                type="text"
                                                value={repo.git_repo || ''}
                                                onChange={(e) => updateGitRepoRow(index, { git_repo: e.target.value })}
                                                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                                placeholder={t('roadmap.settings.sourceProjectNamePlaceholder')}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                                {t('roadmap.settings.gitRepoDescription') || 'Description'}
                                            </label>
                                            <textarea
                                                rows={3}
                                                value={repo.description || ''}
                                                onChange={(e) => updateGitRepoRow(index, { description: e.target.value })}
                                                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"
                                                placeholder={t('roadmap.settings.gitRepoDescriptionPlaceholder') || 'Describe what this repository is for'}
                                            />
                                        </div>
                                    </div>
                                ))
                            )}
                            {!productLine?.id ? (
                                <p className="text-xs text-amber-600">
                                    {t('roadmap.settings.saveBasicBeforeGitRepos') || 'Please save basic information first.'}
                                </p>
                            ) : null}
                        </div>
                    )}
                </div>
            </StandardDrawer>

            <EmailVerificationDialog
                isOpen={isDeleteVerificationOpen}
                title={t('roadmap.settings.deleteTitle')}
                message={t('roadmap.settings.deleteConfirm')}
                userEmail={user?.email || ''}
                onConfirm={handleVerifyAndDeleteProductLine}
                onCancel={() => setIsDeleteVerificationOpen(false)}
                onSendCode={handleSendDeleteVerificationCode}
            />

            <StorageQuotaConfirmDialog isOpen={quotaDialogOpen} onClose={closeQuotaDialog} />

        </div>
    );
};

export default ProductLineDetail;
