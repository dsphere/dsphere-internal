import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import {
    FileText,
    Pencil,
    X,
    Loader2,
    Link2,
    Unlink2,
    FolderKanban,
    AlignLeft,
    Rocket,
    CheckCircle2,
    Sparkles,
    ChevronDown,
    Maximize2
} from 'lucide-react';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import ProductRequirementDrawer from './ProductRequirementDrawer';
import IterationPickerDrawer from '../../uicontrols/IterationPickerDrawer';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import StatusBadge from '../../uicontrols/StatusBadge';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';
import { ProductIteration } from '../../../types';
import { normalizeIterationStatus } from '../../../utils/iterationStatus';

type RequirementDetailTab = 'OVERVIEW' | 'DESCRIPTION' | 'LINKS' | 'ITERATIONS' | 'PRODUCT_DESIGN' | 'TECHNICAL_SOLUTION';
type AiArtifactKind = 'PRODUCT_DESIGN' | 'TECHNICAL_SOLUTION';

interface RequirementDetailPanelProps {
    requirementId: string | null;
    isOpen: boolean;
    onClose: () => void;
    onSaved?: () => void;
}

const AIBRIDGE_URL = 'http://127.0.0.1:9960';

async function isAiBridgeAvailable(): Promise<boolean> {
    try {
        const res = await fetch(`${AIBRIDGE_URL}/health`, { signal: AbortSignal.timeout(2000) });
        const data = await res.json();
        return data.status === 'ok';
    } catch {
        return false;
    }
}

async function injectToAiBridge(text: string, autoSubmit = false): Promise<boolean> {
    try {
        const res = await fetch(`${AIBRIDGE_URL}/inject?sync=true`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, submit: autoSubmit }),
        });
        if (!res.ok) return false;
        return true;
    } catch {
        return false;
    }
}

async function copyToClipboard(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        return true;
    } catch {
        return false;
    }
}

function buildCursorPrompt(
    reqDescription: string,
    reqTitle: string,
    customInstruction: string,
    metadata: string,
    requirementId: string,
    cursorBranch: string | null | undefined,
    kind: string,
): string {
    const apiBase = window.location.origin;
    const branchCallbackUrl = `${apiBase}/api/automation/v1/product-requirements/${requirementId}/branch`;
    const prdLinkCallbackUrl = `${apiBase}/api/automation/v1/product-requirements/${requirementId}/link`;
    const kindLabel = kind === 'PRODUCT_DESIGN' ? 'Product Design' : 'Technical Solution';

    const requirementContent = [
        '### 需求描述',
        reqDescription || reqTitle || '（无描述）',
        '',
        customInstruction ? `### 补充说明\n${customInstruction}\n` : '',
        metadata,
    ].filter(Boolean).join('\n');

    if (cursorBranch) {
        return [
            '在切换分支前，先检查当前分支是否有未提交的更改；如有未提交文件，先提交。然后切换到工作分支：',
            '```',
            'git status',
            'git add -A && git commit -m "auto-save: work in progress"',
            `git checkout ${cursorBranch}`,
            '```',
            '',
            '# 继续工作',
            '',
            `请在分支 \`${cursorBranch}\` 上，基于以下需求继续上次的「${kindLabel}」工作。`,
            '',
            '---',
            '',
            '### 1、分支名称回传url：',
            '（本次为继续工作，无需再次回传分支名，可跳过）',
            '',
            '',
            '### 2、飞书文档回传url：',
            '```',
            `curl -X POST "${prdLinkCallbackUrl}" -H "Content-Type: application/json" -H "x-automation-secret: <密钥>" -d '{"url":"<PRD文档的完整URL或路径>"}'`,
            '```',
            '确认返回 `{"success":true}` 后继续。当 #feishu-prd / #feishu-config 触发并生成完成后，执行上述命令回传 PRD 链接。',
            '',
            '',
            '### 3、小球小球 #prd',
            '',
            '',
            '### 4、需求描述',
            '',
            requirementContent,
            '',
            '### 需求元数据',
            '',
            '（见上方需求描述中的标题、优先级、来源等）',
        ].join('\n');
    }

    return [
        '### 1、分支名称回传url：',
        '```',
        `curl -X POST "${branchCallbackUrl}" -H "Content-Type: application/json" -H "x-automation-secret: <密钥>" -d '{"branch":"<你的分支名>"}'`,
        '```',
        '确认返回 `{"success":true}` 后继续。',
        '',
        '',
        '### 2、飞书文档回传url：',
        '```',
        `curl -X POST "${prdLinkCallbackUrl}" -H "Content-Type: application/json" -H "x-automation-secret: <密钥>" -d '{"url":"<PRD文档的完整URL或路径>"}'`,
        '```',
        '确认返回 `{"success":true}` 后继续。',
        '',
        '',
        '### 3、小球小球 #prd',
        '',
        '### 4、需求描述',
        '',
        requirementContent,
        '',
        '### 需求元数据',
        '',
        '（见上方需求描述中的标题、优先级、来源等）',
    ].join('\n');
}

const getSourceLocaleKey = (source: string) => {
    const normalized = String(source || '').trim();
    if (!normalized) return 'requirement.source.internal';
    if (normalized === 'Sales Project') return 'requirement.source.salesproject';
    if (normalized === 'Customer Request') return 'requirement.source.customerrequest';
    if (normalized === 'Ticket') return 'requirement.source.ticket';
    if (normalized === 'RDProject' || normalized.toUpperCase().startsWith('RDPROJECT-')) return 'requirement.source.rdproject';
    return `requirement.source.${normalized.toLowerCase().replace(/\s+/g, '')}`;
};

const RequirementDetailPanel: React.FC<RequirementDetailPanelProps> = ({
    requirementId,
    isOpen,
    onClose,
    onSaved
}) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { showNotification } = useNotification();
    const modelSelectorRef = useRef<HTMLDivElement>(null);

    const [requirement, setRequirement] = useState<any | null>(null);
    const [loading, setLoading] = useState(false);
    const [detailTab, setDetailTab] = useState<RequirementDetailTab>('OVERVIEW');
    const [isDetailEditMode, setIsDetailEditMode] = useState(false);
    const [linkedIterations, setLinkedIterations] = useState<ProductIteration[]>([]);
    const [loadingLinkedIterations, setLoadingLinkedIterations] = useState(false);
    const [isIterationPickerOpen, setIsIterationPickerOpen] = useState(false);
    const [iterationPickerIterations, setIterationPickerIterations] = useState<ProductIteration[]>([]);
    const [loadingIterationPicker, setLoadingIterationPicker] = useState(false);
    const [savingIterationLinks, setSavingIterationLinks] = useState(false);
    const [requirementAiArtifacts, setRequirementAiArtifacts] = useState<Record<string, { productDesign?: string; technicalSolution?: string }>>({});
    const [showAiCreateModal, setShowAiCreateModal] = useState(false);
    const [aiArtifactKind, setAiArtifactKind] = useState<AiArtifactKind>('PRODUCT_DESIGN');
    const [aiPromptInput, setAiPromptInput] = useState('');
    const [aiGeneratedHtml, setAiGeneratedHtml] = useState('');
    const [isAiGenerating, setIsAiGenerating] = useState(false);
    const [isApplyingAiResult, setIsApplyingAiResult] = useState(false);
    const [aiError, setAiError] = useState('');
    const [activeModel, setActiveModel] = useState<{ provider: string; modelName: string } | null>(null);
    const [availableModels, setAvailableModels] = useState<any[]>([]);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);

    const currentIframeUrl = useMemo(() => {
        if (!requirement) return '';
        if (detailTab === 'PRODUCT_DESIGN') return requirement.prd_link || '';
        return '';
    }, [requirement, detailTab]);

    const selectedRequirementIterationIds = useMemo(
        () => (Array.isArray(requirement?.iterationIds) ? requirement.iterationIds : []).map((id: string) => String(id)),
        [requirement]
    );
    const iterationCatalogProductLines = useMemo(
        () => (requirement?.productLines || []).map((line: any) => ({ id: String(line.id), name: line.name || String(line.id) })),
        [requirement]
    );
    const currentAiArtifacts = requirement ? (requirementAiArtifacts[requirement.id] || {}) : {};
    const productDesignContent = currentAiArtifacts.productDesign || requirement?.productDesign || '';
    const technicalSolutionContent = currentAiArtifacts.technicalSolution || requirement?.technicalSolution || '';

    useEffect(() => {
        if (!isOpen || !requirementId) {
            setRequirement(null);
            setDetailTab('OVERVIEW');
            setIsDetailEditMode(false);
            return;
        }
        let mounted = true;
        setLoading(true);
        api.getProductRequirement(requirementId)
            .then((data) => {
                if (mounted) setRequirement(data || null);
            })
            .catch((e) => {
                console.error('Failed to load requirement', e);
                if (mounted) showNotification(t('requirement.error.load'), 'error');
            })
            .finally(() => { if (mounted) setLoading(false); });
        return () => { mounted = false; };
    }, [isOpen, requirementId, t, showNotification]);

    const loadLinkedIterations = async (iterationIds: string[]) => {
        if (iterationIds.length === 0) {
            setLinkedIterations([]);
            return;
        }
        try {
            setLoadingLinkedIterations(true);
            const rows = await Promise.all(
                iterationIds.map((id) => api.getIterationById(id).catch(() => null))
            );
            setLinkedIterations(rows.filter((item): item is ProductIteration => Boolean(item)));
        } finally {
            setLoadingLinkedIterations(false);
        }
    };

    const loadIterationPickerData = async () => {
        if (loadingIterationPicker || !requirement) return;
        try {
            setLoadingIterationPicker(true);
            const raw = await api.getAllIterations().catch(() => []);
            const rawIterations = (Array.isArray(raw) ? raw : []) as ProductIteration[];
            const requirementLineIds = new Set((requirement.productLineIds || []).map((id: string) => String(id)));
            const scopedIterations = requirementLineIds.size === 0
                ? rawIterations
                : rawIterations.filter((iter: ProductIteration) => {
                    const lineIds = Array.isArray(iter.productLineIds) ? iter.productLineIds.map((id) => String(id)) : [];
                    return lineIds.some((lineId) => requirementLineIds.has(lineId));
                });
            setIterationPickerIterations(scopedIterations);
        } catch (error) {
            console.error('Failed to load iterations for picker:', error);
            showNotification(t('requirement.error.load'), 'error');
        } finally {
            setLoadingIterationPicker(false);
        }
    };

    const updateRequirementIterationLinks = async (iterationIds: string[]) => {
        if (!requirement?.id) return;
        try {
            setSavingIterationLinks(true);
            await api.updateProductRequirement(requirement.id, { iterationIds });
            setRequirement((prev: any) => prev ? { ...prev, iterationIds } : null);
            await loadLinkedIterations(iterationIds);
            showNotification(t('requirement.update.success'), 'success');
            setIsIterationPickerOpen(false);
            onSaved?.();
        } catch (error) {
            console.error('Failed to update requirement iteration links:', error);
            showNotification(t('requirement.error.save'), 'error');
        } finally {
            setSavingIterationLinks(false);
        }
    };

    const unlinkIteration = async (iterationId: string) => {
        const next = selectedRequirementIterationIds.filter((id) => String(id) !== String(iterationId));
        await updateRequirementIterationLinks(next);
    };

    useEffect(() => {
        if (!requirement || detailTab !== 'ITERATIONS') return;
        void loadLinkedIterations(selectedRequirementIterationIds);
    }, [requirement, detailTab, selectedRequirementIterationIds.join(',')]);

    useEffect(() => {
        if (!showAiCreateModal) return;
        const loadModels = async () => {
            try {
                const [active, allConfigs] = await Promise.all([
                    api.getActiveAiModel().catch(() => null),
                    api.getAiConfigs().catch(() => [])
                ]);
                if (active) setActiveModel(active);
                if (Array.isArray(allConfigs)) setAvailableModels(allConfigs.filter((m: any) => m?.hasKey));
            } catch (_) {}
        };
        loadModels();
    }, [showAiCreateModal]);

    const stripHtmlTags = (html?: string | null): string => {
        const h = String(html || '').trim();
        if (!h) return '';
        const tmp = document.createElement('div');
        tmp.innerHTML = h;
        return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
    };
    const buildRequirementMetadata = (req: any) => {
        const dueDate = req.expectedDeliveryDate || req.expected_delivery_date || '';
        return [
            `ID: ${req.id}`,
            `Title: ${req.title || ''}`,
            `Status: ${req.status || ''}`,
            `Priority: ${req.priority || ''}`,
            `Source: ${req.source || ''}`,
            `Manager: ${req.productManagerName || ''}`,
            `Product Lines: ${(req.productLineNames || []).join(', ')}`,
            `Customers: ${(req.customerNames || []).join(', ')}`,
            `Due Date: ${dueDate}`,
            `Description: ${stripHtmlTags(req.description || '')}`
        ].join('\n');
    };
    const ensureHtml = (content: string) => {
        if (!content) return '';
        const trimmed = content.trim();
        if (/<[a-z][\s\S]*>/i.test(trimmed)) return trimmed;
        return trimmed.split('\n').map((line) => (line.trim().length > 0 ? `<p>${line}</p>` : '<p></p>')).join('');
    };

    const generateAiArtifact = async () => {
        if (!requirement || !activeModel?.provider) {
            setAiError(t('ticket.ai.error.noModel'));
            return;
        }
        setIsAiGenerating(true);
        setAiError('');
        setAiGeneratedHtml('');
        const metadata = buildRequirementMetadata(requirement);
        const customInstruction = stripHtmlTags(aiPromptInput || '').trim();
        try {
            const productLineIds = Array.isArray(requirement?.productLineIds) ? requirement.productLineIds : [];
            const productLineNames = Array.isArray(requirement?.productLineNames) ? requirement.productLineNames : [];
            let productManualContext = '';
            if (productLineIds.length > 0 || productLineNames.length > 0) {
                try {
                    const latestManual = await api.getLatestApprovedProductManual({
                        productLineId: productLineIds[0],
                        productLineName: productLineNames[0]
                    });
                    const markdown = String(latestManual?.manualMarkdown || '').trim();
                    const contextJson = latestManual?.manualContextJson ? JSON.stringify(latestManual.manualContextJson, null, 2) : '';
                    productManualContext = [markdown, contextJson].filter(Boolean).join('\n\n').slice(0, 12000);
                } catch {
                    productManualContext = '';
                }
            }
            const messages = [
                {
                    role: 'system',
                    content: `You are an experienced product and engineering architect. Generate a high-quality document in Simplified Chinese based on requirement metadata. Respond in JSON only: { "title": "string", "content_html": "<html content>" }. Rules: content_html must be valid HTML; use concise sections and lists.`
                },
                {
                    role: 'user',
                    content: `Requirement metadata:\n${metadata}\n\nProduct manual context:\n${productManualContext || 'None'}\n\nAdditional instructions:\n${customInstruction || 'None'}`
                }
            ];
            const result = await api.sendAiChat(activeModel.provider, messages);
            const responseContent = result?.content || '';
            const jsonMatch = responseContent.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                setAiGeneratedHtml(ensureHtml(responseContent));
                return;
            }
            const parsed = JSON.parse(jsonMatch[0]);
            setAiGeneratedHtml(ensureHtml(String(parsed?.content_html || parsed?.content || '')));
        } catch (error: any) {
            setAiError(error?.message || t('ticket.ai.error.processFailed'));
        } finally {
            setIsAiGenerating(false);
        }
    };

    const openCursor = async () => {
        try {
            const req = requirement;
            if (!req?.id) return;

            const description = stripHtmlTags(req?.description || '').trim();
            const customInstruction = stripHtmlTags(aiPromptInput || '').trim();
            const dueDate = req?.expectedDeliveryDate || req?.expected_delivery_date || '';
            const cursorBranch = req?.cursorBranch || req?.cursor_branch || null;

            const metadata = [
                '### 需求元数据',
                `**标题**：${req?.title || ''}`,
                `**优先级**：${req?.priority || ''}`,
                `**来源**：${req?.source || ''}`,
                `**产品经理**：${req?.productManagerName || ''}`,
                `**产品线**：${(req?.productLineNames || []).join(', ')}`,
                `**客户**：${(req?.customerNames || []).join(', ')}`,
                `**期望交付**：${dueDate}`,
            ].join('\n');

            const fullPrompt = buildCursorPrompt(
                description, req?.title || '', customInstruction, metadata,
                req.id, cursorBranch, aiArtifactKind,
            );

            showNotification('正在检测 Cursor Bridge...', 'info');

            const bridgeOk = await isAiBridgeAvailable();

            if (bridgeOk) {
                const injected = await injectToAiBridge(fullPrompt);
                if (injected) {
                    await api.updatePrdStatus(req.id, 'generating');
                    showNotification('已通过 Bridge 发送到 Cursor', 'success');
                    setShowAiCreateModal(false);
                    onClose();
                    navigate('/product');
                    return;
                }
            }

            // Bridge 不可用 → 降级到剪贴板
            const copied = await copyToClipboard(fullPrompt);
            if (copied) {
                await api.updatePrdStatus(req.id, 'generating');
                showNotification('Bridge 未连接，已复制到剪贴板。请在 dsphere-flow 的 Cursor 中 Cmd+L → Cmd+V 粘贴', 'info');
            } else {
                showNotification('复制失败，请手动复制 prompt', 'error');
            }
            setShowAiCreateModal(false);
            onClose();
            navigate('/product');
        } catch (error: any) {
            showNotification(error?.message || 'Failed to open Cursor', 'error');
        }
    };

    const applyAiArtifact = () => {
        if (!requirement || !aiGeneratedHtml) return;
        const fieldKey = aiArtifactKind === 'PRODUCT_DESIGN' ? 'productDesign' : 'technicalSolution';
        setRequirementAiArtifacts((prev) => ({
            ...prev,
            [requirement.id]: { ...(prev[requirement.id] || {}), [fieldKey]: aiGeneratedHtml }
        }));
        setDetailTab(aiArtifactKind);
        setShowAiCreateModal(false);
        setAiPromptInput('');
        setAiGeneratedHtml('');
        setAiError('');
        setIsApplyingAiResult(false);
        showNotification(t('ticket.ai.createSuccess') || 'Generated content saved.', 'success');
    };

    const formatDate = (dateString?: string) => {
        const formatted = formatDateForDisplay(dateString, '-');
        return /^\d{4}-\d{2}-\d{2}$/.test(formatted) ? formatted : '-';
    };
    const getRequirementStatusBadge = (status?: string) => {
        const value = status || 'Pending';
        const styleMap: Record<string, string> = {
            Pending: 'bg-yellow-100 text-yellow-700 border-yellow-200',
            'In Progress': 'bg-blue-100 text-blue-700 border-blue-200',
            Completed: 'bg-green-100 text-green-700 border-green-200',
            Cancelled: 'bg-gray-100 text-gray-600 border-gray-200'
        };
        const keyMap: Record<string, string> = {
            Pending: 'requirement.status.pending',
            'In Progress': 'requirement.status.inprogress',
            Completed: 'requirement.status.completed',
            Cancelled: 'requirement.status.cancelled'
        };
        const label = keyMap[value] ? t(keyMap[value]) : value;
        return (
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-medium ${styleMap[value] || styleMap.Pending}`}>
                {label}
            </span>
        );
    };
    const getPriorityBadge = (priority: string) => {
        const styles: Record<string, string> = {
            Critical: 'bg-red-100 text-red-700 border border-red-300',
            High: 'bg-orange-100 text-orange-700',
            Medium: 'bg-blue-100 text-blue-700',
            Low: 'bg-gray-100 text-gray-700'
        };
        return (
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${styles[priority] || styles.Low}`}>
                {t(`requirement.priority.${(priority || '').toLowerCase()}`) || priority}
            </span>
        );
    };
    const getSourceBadge = (source?: string, projectName?: string, projectId?: string) => {
        const sourceValue = source || 'Internal';
        const styles: Record<string, string> = {
            Internal: 'bg-slate-100 text-slate-700 border border-slate-200',
            'Sales Project': 'bg-indigo-100 text-indigo-700 border border-indigo-200',
            Ticket: 'bg-cyan-100 text-cyan-700 border border-cyan-200',
            RDProject: 'bg-violet-100 text-violet-700 border border-violet-200',
            'Customer Request': 'bg-emerald-100 text-emerald-700 border border-emerald-200'
        };
        const sourceLabel = t(getSourceLocaleKey(sourceValue)) || sourceValue;
        if (sourceValue === 'Sales Project' && projectName) {
            return (
                <div className="flex flex-col gap-1 max-w-[180px]">
                    <span className={`inline-flex w-fit max-w-full items-center px-2 py-0.5 rounded text-xs font-medium ${styles[sourceValue]}`}>
                        {sourceLabel}
                    </span>
                    {projectId ? (
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); navigate(`/salesprojects/${projectId}`); }}
                            className="inline-flex w-fit max-w-full items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200 hover:bg-gray-200 text-left overflow-hidden"
                        >
                            <span className="truncate max-w-[150px]">{projectName}</span>
                        </button>
                    ) : (
                        <span className="inline-flex w-fit max-w-full items-center px-2 py-0.5 rounded text-xs font-medium bg-rose-100 text-rose-700 border border-rose-200 overflow-hidden truncate max-w-[150px]">
                            {t('project.link.missingSalesProject')}
                        </span>
                    )}
                </div>
            );
        }
        return (
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${styles[sourceValue] || styles.Internal}`}>
                {sourceLabel}
            </span>
        );
    };

    if (!isOpen) return null;

    return (
        <>
            <div className="fixed inset-0 z-50 flex justify-end">
                <div
                    className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40 transition-opacity"
                    onClick={onClose}
                    aria-hidden
                />
                <div className="fixed top-0 bottom-0 right-0 h-screen WideDrawerWidth bg-white shadow-2xl z-50 flex flex-col transform transition-transform animate-slide-in">
                    <div className="flex-shrink-0">
                        <div className={`px-6 bg-gradient-to-r from-blue-600 to-blue-700 text-white ${!isDetailEditMode ? 'py-4 border-b border-gray-100' : 'pt-4 pb-0'}`}>
                            <div className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="bg-white/20 p-2 rounded-lg text-white flex-shrink-0">
                                        <FolderKanban size={22} />
                                    </div>
                                    <div className="min-w-0">
                                        {loading ? (
                                            <div className="flex items-center gap-2 text-white">
                                                <Loader2 size={20} className="animate-spin" />
                                                {t('common.loading')}
                                            </div>
                                        ) : (
                                            <>
                                                <h2 className="text-xl font-bold truncate">{requirement?.title || '-'}</h2>
                                                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                                    {requirement && getRequirementStatusBadge(requirement.status)}
                                                    {requirement && getPriorityBadge(requirement.priority)}
                                                    {requirement && getSourceBadge(requirement.source, requirement.projectName, requirement.projectId)}
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                    {!loading && requirement && (
                                        <>
                                            {detailTab === 'PRODUCT_DESIGN' && (
                                                <button
                                                    type="button"
                                                    onClick={() => { setAiArtifactKind('PRODUCT_DESIGN'); setShowAiCreateModal(true); }}
                                                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 font-medium text-sm"
                                                >
                                                    <Sparkles size={14} />
                                                    {t('requirement.detail.aiCreateProductDesign') || 'AI Create'}
                                                </button>
                                            )}
                                            {detailTab === 'TECHNICAL_SOLUTION' && (
                                                <button
                                                    type="button"
                                                    onClick={() => { setAiArtifactKind('TECHNICAL_SOLUTION'); setShowAiCreateModal(true); }}
                                                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 font-medium text-sm"
                                                >
                                                    <Sparkles size={14} />
                                                    {t('requirement.detail.aiCreateTechnicalSolution') || 'AI Create'}
                                                </button>
                                            )}
                                            {detailTab === 'ITERATIONS' && (
                                                <button
                                                    type="button"
                                                    onClick={() => { setIsIterationPickerOpen(true); void loadIterationPickerData(); }}
                                                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 font-medium text-sm"
                                                >
                                                    {loadingIterationPicker ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
                                                    {t('requirement.iterations.linkIteration') || 'Link Iteration'}
                                                </button>
                                            )}
                                            {currentIframeUrl && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsFullscreen(true)}
                                                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 font-medium text-sm"
                                                >
                                                    <Maximize2 size={14} />
                                                    {t('common.fullscreen') || 'Fullscreen'}
                                                </button>
                                            )}
                                            {!isDetailEditMode ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsDetailEditMode(true)}
                                                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 font-medium text-sm"
                                                >
                                                    <Pencil size={14} />
                                                    {t('common.edit') || 'Edit'}
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsDetailEditMode(false)}
                                                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 font-medium text-sm"
                                                >
                                                    <CheckCircle2 size={14} />
                                                    {t('requirement.done') || t('common.done') || 'Done'}
                                                </button>
                                            )}
                                            <button type="button" onClick={onClose} className="p-2 hover:bg-white/20 rounded-lg transition-colors" aria-label={t('common.close')}>
                                                <X size={24} />
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                            {!isDetailEditMode && !loading && requirement && (
                                <div className="flex gap-6 text-sm font-medium overflow-x-auto mt-4">
                                    {[
                                        { id: 'OVERVIEW' as const, label: t('project.drawer.tab.overview') || 'Overview', icon: <FileText size={16} /> },
                                        { id: 'DESCRIPTION' as const, label: t('requirement.form.description') || 'Description', icon: <AlignLeft size={16} /> },
                                        { id: 'LINKS' as const, label: t('requirement.detail.coveredLinks') || 'Links', icon: <Link2 size={16} /> },
                                        { id: 'ITERATIONS' as const, label: `${t('requirement.drawer.tab.iterations') || 'Iterations'} (${selectedRequirementIterationIds.length})`, icon: <Rocket size={16} /> },
                                        { id: 'PRODUCT_DESIGN' as const, label: t('requirement.detail.productDesign') || 'Product Design', icon: <FileText size={16} /> },
                                        { id: 'TECHNICAL_SOLUTION' as const, label: t('requirement.detail.technicalSolution') || 'Technical Solution', icon: <FileText size={16} /> }
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setDetailTab(tab.id)}
                                            className={`pb-2 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${detailTab === tab.id ? 'border-white text-white' : 'border-transparent text-blue-100 hover:text-white'}`}
                                        >
                                            {tab.icon}
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto bg-gray-50/50 flex flex-col min-h-0">
                        {loading ? (
                            <div className="flex-1 flex items-center justify-center p-8">
                                <Loader2 size={32} className="animate-spin text-indigo-600" />
                            </div>
                        ) : isDetailEditMode && requirement ? (
                            <ProductRequirementDrawer
                                isOpen={true}
                                embedInPanel={true}
                                requirementId={requirement.id}
                                readOnly={false}
                                onClose={() => {}}
                                onSaved={() => { onSaved?.(); setIsDetailEditMode(false); setDetailTab('OVERVIEW'); }}
                                onCancelEdit={() => setIsDetailEditMode(false)}
                            />
                        ) : requirement ? (
                            <>
                            {detailTab === 'PRODUCT_DESIGN' ? (
                                <iframe
                                    src={requirement.prd_link || ''}
                                    className="w-full flex-1"
                                    style={{ border: 'none' }}
                                    allow="clipboard-read; clipboard-write"
                                    title="Product Design"
                                />
                            ) : (
                            <div className="p-6 space-y-6">
                                {detailTab === 'OVERVIEW' && (
                                    <div className="space-y-6">
                                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">{t('project.drawer.tab.overview') || 'Overview'}</h3>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div>
                                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('requirement.table.manager')}</div>
                                                    <div className="text-sm text-gray-900 mt-1">{requirement.productManagerName || '-'}</div>
                                                </div>
                                                <div>
                                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('requirement.form.expectedDeliveryDate')}</div>
                                                    <div className="text-sm text-gray-900 mt-1">{formatDate(requirement.expectedDeliveryDate || requirement.expected_delivery_date)}</div>
                                                </div>
                                                <div className="md:col-span-2">
                                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('requirement.form.productLines')}</div>
                                                    <div className="text-sm text-gray-900 mt-1">{(requirement.productLineNames || []).join(', ') || '-'}</div>
                                                </div>
                                                <div className="md:col-span-2">
                                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('requirement.form.involvedFeatures')}</div>
                                                    <div className="text-sm text-gray-900 mt-1">
                                                        {(requirement.featureNames && requirement.featureNames.length > 0)
                                                            ? requirement.featureNames.join(', ')
                                                            : (Array.isArray(requirement.featureIds) && requirement.featureIds.length > 0
                                                                ? (t('requirement.form.involvedFeatures.selectedCount') || '已选 {count} 项').replace('{count}', String(requirement.featureIds.length))
                                                                : '-')}
                                                    </div>
                                                </div>
                                                <div className="md:col-span-2">
                                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('requirement.form.relatedCustomers')}</div>
                                                    <div className="text-sm text-gray-900 mt-1">{(requirement.customerNames || []).join(', ') || '-'}</div>
                                                </div>
                                                <div className="md:col-span-2">
                                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('requirement.createdBy')}</div>
                                                    <div className="mt-1">
                                                        <UserNameAvatar name={requirement.createdByName || requirement.createdBy || '-'} avatarSize={22} />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                                {detailTab === 'DESCRIPTION' && (
                                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">{t('requirement.form.description') || 'Description'}</h3>
                                        <div className="prose prose-sm max-w-none text-gray-800">
                                            {requirement.description
                                                ? <div dangerouslySetInnerHTML={{ __html: requirement.description }} />
                                                : <div className="text-sm text-gray-500 italic">{requirement.title}</div>}
                                        </div>
                                    </div>
                                )}
                                {detailTab === 'LINKS' && (
                                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">{t('requirement.detail.coveredLinks') || 'Covered Links'}</h3>
                                        <div className="text-sm text-gray-800 space-y-2">
                                            <div><span className="font-medium">{t('requirement.source.salesProject') || 'Sales Project'}: </span>{requirement.projectName || '-'}</div>
                                            <div><span className="font-medium">{t('requirement.form.prd') || 'PRD'}: </span>{requirement.prdName || '-'}</div>
                                            <div><span className="font-medium">{t('requirement.ticket') || 'Ticket'}: </span>{(requirement.ticketIds || []).length > 0 ? requirement.ticketIds?.join(', ') : '-'}</div>
                                        </div>
                                    </div>
                                )}
                                {detailTab === 'ITERATIONS' && (
                                    <div className="space-y-4">
                                        {loadingLinkedIterations ? (
                                            <div className="py-10 flex items-center justify-center"><Loader2 size={22} className="animate-spin text-indigo-600" /></div>
                                        ) : linkedIterations.length === 0 ? (
                                            <div className="text-sm text-gray-500 py-8 text-center">{t('requirement.iterations.noneLinked') || 'No linked iterations yet.'}</div>
                                        ) : (
                                            <div className="border border-gray-200 rounded-lg overflow-hidden">
                                                <table className="w-full text-left border-collapse table-fixed">
                                                    <thead>
                                                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                                                            <th className="px-4 py-3 font-medium w-[40%]">{t('requirement.iterations.name') || 'Iteration'}</th>
                                                            <th className="px-4 py-3 font-medium">{t('requirement.iterations.status') || 'Status'}</th>
                                                            <th className="px-4 py-3 font-medium">{t('requirement.iterations.priority') || 'Priority'}</th>
                                                            <th className="px-4 py-3 font-medium">{t('requirement.iterations.date') || 'Date'}</th>
                                                            <th className="px-4 py-3 font-medium text-right">{t('common.action') || 'Action'}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-gray-100">
                                                        {linkedIterations.map((iteration) => (
                                                            <tr key={iteration.id} className="hover:bg-indigo-50/30">
                                                                <td className="px-4 py-3 text-sm text-gray-800">
                                                                    <div className="font-medium truncate" title={iteration.name}>{iteration.name}</div>
                                                                    <div className="text-xs text-gray-500">{iteration.id}</div>
                                                                </td>
                                                                <td className="px-4 py-3 text-sm text-gray-700">{iteration.status ? <StatusBadge status={normalizeIterationStatus(iteration.status)} size="xs" /> : '-'}</td>
                                                                <td className="px-4 py-3 text-sm text-gray-700">{iteration.priority || '-'}</td>
                                                                <td className="px-4 py-3 text-sm text-gray-700">
                                                                    {iteration.startDate && iteration.endDate ? `${formatDate(iteration.startDate)} - ${formatDate(iteration.endDate)}` : '-'}
                                                                </td>
                                                                <td className="px-4 py-3 text-right">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => void unlinkIteration(iteration.id)}
                                                                        disabled={savingIterationLinks}
                                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                                                    >
                                                                        {savingIterationLinks ? <Loader2 size={12} className="animate-spin" /> : <Unlink2 size={12} />}
                                                                        {t('roadmap.common.unlink') || 'Unlink'}
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                )}
                                {detailTab === 'TECHNICAL_SOLUTION' && (
                                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">{t('requirement.detail.technicalSolution') || 'Technical Solution'}</h3>
                                        <div className="prose prose-sm max-w-none text-gray-800">
                                            {technicalSolutionContent ? <div dangerouslySetInnerHTML={{ __html: technicalSolutionContent }} /> : <div className="text-sm text-gray-500">{t('requirement.detail.emptyTechnicalSolution') || 'No technical solution content yet.'}</div>}
                                        </div>
                                    </div>
                                )}
                            </div>
                            )}
                            </>
                        ) : null}
                    </div>
                </div>
            </div>

            <IterationPickerDrawer
                isOpen={isIterationPickerOpen}
                onClose={() => { if (!savingIterationLinks) setIsIterationPickerOpen(false); }}
                catalogProductLines={iterationCatalogProductLines}
                iterations={iterationPickerIterations}
                selectedIterationIds={selectedRequirementIterationIds}
                onApply={(selectedIds) => void updateRequirementIterationLinks(selectedIds)}
                title={t('requirement.iterations.linkIteration') || 'Link Iteration'}
            />

            {showAiCreateModal && createPortal(
                <>
                    <div className="fixed inset-0 bg-black/50 z-[60]" onClick={() => !isAiGenerating && !isApplyingAiResult && setShowAiCreateModal(false)} />
                    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
                            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-indigo-50">
                                <div className="relative" ref={modelSelectorRef}>
                                    <button type="button" onClick={() => setShowModelSelector((v) => !v)} className="text-left -ml-2 px-2 py-1 rounded-lg hover:bg-white/50">
                                        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                                            {t('requirement.detail.aiCreateTitle') || 'AI Content Generator'}
                                            <ChevronDown size={14} className={`transition-transform ${showModelSelector ? 'rotate-180' : ''}`} />
                                        </h2>
                                        <p className="text-xs text-gray-600 mt-0.5">{(t('ticket.ai.poweredBy') || 'Powered by')} {activeModel?.modelName || '-'}</p>
                                    </button>
                                    {showModelSelector && (
                                        <div className="absolute top-full left-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-50">
                                            {availableModels.map((model: any) => (
                                                <button key={model.provider} type="button" onClick={() => { setActiveModel(model); setShowModelSelector(false); }} className="w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50">
                                                    <div className="font-semibold capitalize">{model.provider}</div>
                                                    <div className="text-xs text-gray-500">{model.modelName}</div>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <button type="button" onClick={() => !isAiGenerating && !isApplyingAiResult && setShowAiCreateModal(false)} className="p-2 rounded-full hover:bg-gray-100">
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="flex-1 overflow-y-auto p-6 space-y-5">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">{t('requirement.detail.aiAdditionalInstructions') || 'Additional Instructions (Optional)'}</label>
                                    <RichTextEditor value={aiPromptInput} onChange={setAiPromptInput} placeholder="" className="min-h-[140px]" readOnly={isAiGenerating} />
                                </div>
                                {aiError && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{aiError}</div>}
                                {aiGeneratedHtml && (
                                    <div className="border border-gray-200 rounded-lg bg-white">
                                        <div className="px-4 py-2 border-b border-gray-100 text-xs font-semibold text-gray-500 uppercase">{t('requirement.detail.aiPreview') || 'Generated Preview'}</div>
                                        <div className="p-4 prose prose-sm max-w-none text-gray-800" dangerouslySetInnerHTML={{ __html: aiGeneratedHtml }} />
                                    </div>
                                )}
                            </div>
                            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
                                <button type="button" onClick={() => !isAiGenerating && !isApplyingAiResult && setShowAiCreateModal(false)} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100">
                                    {t('common.cancel')}
                                </button>
                                <button type="button" onClick={generateAiArtifact} disabled={isAiGenerating || !activeModel?.provider} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
                                    {isAiGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                                    {isAiGenerating ? t('common.loading') : (t('requirement.detail.aiGenerate') || 'Generate')}
                                </button>
                                <button type="button" onClick={applyAiArtifact} disabled={!aiGeneratedHtml || isAiGenerating || isApplyingAiResult} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
                                    <CheckCircle2 size={14} />{t('requirement.detail.aiApply') || 'Apply to Tab'}
                                </button>
                                <button type="button" onClick={openCursor} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 text-white hover:bg-violet-700">
                                    <Rocket size={14} />
                                    {t('requirement.detail.openCursor') || 'Generate PRD'}
                                </button>
                            </div>
                        </div>
                    </div>
                </>,
                document.body
            )}

            {isFullscreen && currentIframeUrl && createPortal(
                <div className="fixed inset-0 z-[80] bg-black flex flex-col">
                    <div className="flex items-center justify-between px-4 py-2 bg-gray-900 text-white flex-shrink-0">
                        <span className="text-sm font-medium truncate">{requirement?.title || ''}</span>
                        <button
                            type="button"
                            onClick={() => setIsFullscreen(false)}
                            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                            aria-label={t('common.close')}
                        >
                            <X size={20} />
                        </button>
                    </div>
                    <iframe
                        src={currentIframeUrl}
                        className="flex-1 w-full"
                        style={{ border: 'none' }}
                        allow="clipboard-read; clipboard-write"
                        title="Fullscreen Preview"
                    />
                </div>,
                document.body
            )}
        </>
    );
};

export default RequirementDetailPanel;
