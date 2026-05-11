import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
    Boxes,
    ChevronDown,
    ChevronRight,
    FolderPlus,
    LockKeyhole,
    Layers,
    ListTree,
    Loader2,
    MoveDown,
    MoveUp,
    Play,
    Plus,
    Save,
    Settings2,
    Trash2,
    Waypoints
} from 'lucide-react';
import { api } from '../../../services/api';
import {
    ProductLineApiListSnapshot,
    ProductLineApiNode,
    ProductLineApiNodeType,
    ProductLineApiProtocol,
    ProductLineApiRelayJob,
    ProductLineApiRequest
} from '../../../types';
import { useNotification } from '../../../contexts/useNotification';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import UiButton from '../../uicontrols/UiButton';
import PlainTextInput from '../../uicontrols/PlainTextInput';

interface APIListTabProps {
    productLineId: string;
    t: (key: string) => string;
    registerToolbar?: (content: React.ReactNode | null) => void;
}

interface KeyValueRow {
    id: string;
    key: string;
    value: string;
    description: string;
    enabled: boolean;
}

interface UrlListRow {
    id: string;
    value: string;
}

interface FlatSelectOption {
    value: string;
    label: string;
}

interface FlatSelectProps {
    value: string;
    options: FlatSelectOption[];
    onChange: (value: string) => void;
    className?: string;
}

const makeId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return `api_${Date.now()}_${Math.random().toString(16).slice(2)}`;
};

const FlatSelect: React.FC<FlatSelectProps> = ({ value, options, onChange, className = '' }) => {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const selected = options.find((opt) => opt.value === value) || options[0] || null;

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node;
            if (rootRef.current?.contains(target)) return;
            setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => document.removeEventListener('pointerdown', onPointerDown, true);
    }, [open]);

    return (
        <div ref={rootRef} className={`relative ${className}`}>
            <UiButton
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className="w-full h-9 px-3 border border-gray-300 rounded-sm bg-white text-sm text-gray-700 inline-flex items-center justify-between"
            >
                <span className="truncate">{selected?.label || ''}</span>
                <ChevronDown size={14} className={`text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} />
            </UiButton>
            {open ? (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-gray-200 rounded-sm shadow-sm overflow-hidden">
                    {options.map((opt) => (
                        <UiButton
                            key={opt.value}
                            type="button"
                            onClick={() => {
                                onChange(opt.value);
                                setOpen(false);
                            }}
                            className={`w-full px-3 h-9 text-left text-sm hover:bg-gray-50 ${value === opt.value ? 'text-blue-600 bg-blue-50/40' : 'text-gray-700'}`}
                        >
                            {opt.label}
                        </UiButton>
                    ))}
                </div>
            ) : null}
        </div>
    );
};

const ensureUrlRows = (rows: UrlListRow[]) => (rows.length > 0 ? rows : [{ id: makeId(), value: '' }]);
const toUrlRows = (payload: unknown): UrlListRow[] => {
    if (!Array.isArray(payload)) return [];
    return payload.map((item) => ({ id: makeId(), value: String(item || '') }));
};
const fromUrlRows = (rows: UrlListRow[]) => rows.map((row) => row.value.trim()).filter((row) => row.length > 0);

const toKeyValueRows = (payload: unknown): KeyValueRow[] => {
    if (Array.isArray(payload)) {
        return payload.map((row) => {
            const rowObj = typeof row === 'object' && row !== null ? row as Record<string, unknown> : {};
            return ({
            id: makeId(),
            key: String(rowObj.key || ''),
            value: String(rowObj.value || ''),
            description: String(rowObj.description || ''),
            enabled: rowObj.enabled !== false
        });
        });
    }
    if (payload && typeof payload === 'object') {
        return Object.entries(payload as Record<string, unknown>).map(([key, value]) => ({
            id: makeId(),
            key,
            value: String(value ?? ''),
            description: '',
            enabled: true
        }));
    }
    return [];
};

const fromKeyValueRows = (rows: KeyValueRow[]) =>
    rows
        .map((row) => ({
            key: row.key.trim(),
            value: row.value,
            description: row.description.trim() || undefined,
            enabled: row.enabled
        }))
        .filter((row) => row.key.length > 0 || String(row.value || '').length > 0);

const getRawHttpBodyText = (httpBody: unknown): string => {
    if (!httpBody || typeof httpBody !== 'object') return '';
    const bodyObj = httpBody as Record<string, unknown>;
    return String(bodyObj.raw || '');
};

const getRawBodyFormat = (httpBody: unknown): string => {
    if (!httpBody || typeof httpBody !== 'object') return 'json';
    const bodyObj = httpBody as Record<string, unknown>;
    return String(bodyObj.format || 'json').toLowerCase();
};

const formatMarkupLikeBody = (raw: string): string => {
    const compact = raw.replace(/>\s+</g, '><').trim();
    if (!compact) return '';
    const segments = compact.split(/(?=<)|(?<=>)/g).map((segment) => segment.trim()).filter(Boolean);
    const lines: string[] = [];
    let indent = 0;
    segments.forEach((segment) => {
        const isClosingTag = /^<\//.test(segment);
        const isOpeningTag = /^<[^!?/][^>]*>$/.test(segment) && !/\/>$/.test(segment);
        if (isClosingTag) indent = Math.max(indent - 1, 0);
        lines.push(`${'  '.repeat(indent)}${segment}`);
        if (isOpeningTag) indent += 1;
    });
    return lines.join('\n');
};

const formatJavascriptBody = (raw: string): string => {
    const lines = raw
        .replace(/([{};])/g, '$1\n')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    if (lines.length === 0) return raw;

    let indent = 0;
    const pretty: string[] = [];
    lines.forEach((line) => {
        if (/^[}\])]/.test(line)) indent = Math.max(indent - 1, 0);
        pretty.push(`${'  '.repeat(indent)}${line}`);
        if (/[{\[(]$/.test(line)) indent += 1;
    });
    return pretty.join('\n');
};

const formatBodyByLanguage = (raw: string, format: string): { language: string; formatted: string } => {
    const normalizedFormat = format.toLowerCase();
    if (normalizedFormat === 'json') {
        const trimmedRaw = raw.trim();
        if (!trimmedRaw) {
            return { language: 'json', formatted: '' };
        }
        try {
            return {
                language: 'json',
                formatted: JSON.stringify(JSON.parse(trimmedRaw), null, 2)
            };
        } catch {
            return { language: 'json', formatted: raw };
        }
    }
    if (normalizedFormat === 'xml') {
        return { language: 'xml', formatted: formatMarkupLikeBody(raw) };
    }
    if (normalizedFormat === 'html') {
        return { language: 'html', formatted: formatMarkupLikeBody(raw) };
    }
    if (normalizedFormat === 'javascript' || normalizedFormat === 'js') {
        return { language: 'javascript', formatted: formatJavascriptBody(raw) };
    }
    return { language: 'text', formatted: raw };
};

const parseCapturedRequestsFromRelayOutput = (outputText: string): Array<{
    protocol: 'http' | 'websocket';
    httpMethod?: string;
    requestUrl: string;
    sourcePageUrls?: string[];
    queryParams?: unknown;
    headers?: unknown;
    httpBody?: unknown;
}> => {
    const raw = String(outputText || '').trim();
    if (!raw) return [];
    const tryParse = (text: string) => {
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) return parsed;
            if (parsed && typeof parsed === 'object') {
                const parsedObj = parsed as Record<string, unknown>;
                if (Array.isArray(parsedObj.capturedRequests)) {
                    return parsedObj.capturedRequests;
                }
            }
            return [];
        } catch {
            return [];
        }
    };
    const direct = tryParse(raw);
    if (direct.length > 0) return direct;

    const fencedMatch = raw.match(/```json\s*([\s\S]*?)```/i);
    if (fencedMatch?.[1]) {
        const parsedFenced = tryParse(fencedMatch[1].trim());
        if (parsedFenced.length > 0) return parsedFenced;
    }

    const markerMatch = raw.match(/CAPTURED_APIS_JSON:\s*([\s\S]*)$/i);
    if (markerMatch?.[1]) {
        const parsedMarker = tryParse(markerMatch[1].trim());
        if (parsedMarker.length > 0) return parsedMarker;
    }
    return [];
};

const normalizeProtocolValue = (value: unknown): ProductLineApiProtocol => {
    return String(value || '').trim().toLowerCase() === 'websocket' ? 'websocket' : 'http';
};

const toProtocolComboValue = (value: unknown): string => {
    return normalizeProtocolValue(value) === 'websocket' ? 'WebSocket' : 'HTTP';
};

const normalizeHttpMethodValue = (value: unknown): string => {
    const normalized = String(value || '').trim().toUpperCase();
    return HTTP_METHOD_OPTIONS.includes(normalized) ? normalized : 'GET';
};

const formatRequestNodeNameFromUrl = (requestUrl: unknown): string => {
    const raw = String(requestUrl || '').trim();
    if (!raw) return '';
    try {
        const url = new URL(raw);
        return String(url.pathname || '/').trim() || '/';
    } catch {
        const withoutMethod = raw.replace(/^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s+/i, '').trim();
        const withoutHost = withoutMethod.replace(/^https?:\/\/[^/]+/i, '').trim();
        if (!withoutHost) return '/';
        const pathOnly = withoutHost.split('?')[0].trim();
        return pathOnly || '/';
    }
};

const sanitizeRequestNodeNames = (
    inputNodes: ProductLineApiNode[],
    inputRequests: ProductLineApiRequest[]
): ProductLineApiNode[] => {
    const requestByNodeId = new Map(inputRequests.map((request) => [request.nodeId, request]));
    return inputNodes.map((node) => {
        if (node.nodeType !== 'request') return node;
        const request = requestByNodeId.get(node.id);
        const sanitizedName = formatRequestNodeNameFromUrl(request?.requestUrl);
        if (!sanitizedName) return node;
        return { ...node, name: sanitizedName };
    });
};

const TREE_LEVEL_PADDING_CLASS = ['pl-2', 'pl-6', 'pl-10', 'pl-14', 'pl-[72px]', 'pl-[88px]', 'pl-[104px]'];
const getTreeLevelPaddingClass = (level: number) => TREE_LEVEL_PADDING_CLASS[Math.min(level, TREE_LEVEL_PADDING_CLASS.length - 1)];

const API_DETAIL_TABS: Array<{ id: 'basic' | 'urlList' }> = [
    { id: 'basic' },
    { id: 'urlList' }
];
const REQUEST_DETAIL_TABS: Array<{ id: 'docs' | 'params' | 'authorization' | 'headers' | 'body' | 'scripts' | 'settings'; label: string }> = [
    { id: 'docs', label: 'Docs' },
    { id: 'params', label: 'Params' },
    { id: 'authorization', label: 'Authorization' },
    { id: 'headers', label: 'Headers' },
    { id: 'body', label: 'Body' },
    { id: 'scripts', label: 'Scripts' },
    { id: 'settings', label: 'Settings' }
];
const BODY_MODE_OPTIONS: Array<'none' | 'form-data' | 'x-www-form-urlencoded' | 'raw' | 'binary' | 'graphql'> = ['none', 'form-data', 'x-www-form-urlencoded', 'raw', 'binary', 'graphql'];
const RAW_BODY_FORMAT_OPTIONS = ['JSON', 'Text', 'XML', 'HTML', 'JavaScript'];
const HTTP_METHOD_OPTIONS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const PROTOCOL_COMBO_OPTIONS: FlatSelectOption[] = [
    { value: 'HTTP', label: 'HTTP' },
    { value: 'WebSocket', label: 'WebSocket' }
];
const HTTP_METHOD_COMBO_OPTIONS: FlatSelectOption[] = HTTP_METHOD_OPTIONS.map((item) => ({
    value: item,
    label: item
}));

const APIListTab: React.FC<APIListTabProps> = ({ productLineId, t, registerToolbar }) => {
    const { showNotification } = useNotification();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [nodes, setNodes] = useState<ProductLineApiNode[]>([]);
    const [requests, setRequests] = useState<ProductLineApiRequest[]>([]);
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
    const [expandedNodeIds, setExpandedNodeIds] = useState<Set<string>>(new Set());
    const [activeApiDetailTab, setActiveApiDetailTab] = useState<'basic' | 'urlList'>('basic');
    const [activeRequestDetailTab, setActiveRequestDetailTab] = useState<'docs' | 'params' | 'authorization' | 'headers' | 'body' | 'scripts' | 'settings'>('params');
    const [activeBodyMode, setActiveBodyMode] = useState<'none' | 'form-data' | 'x-www-form-urlencoded' | 'raw' | 'binary' | 'graphql'>('raw');
    const [activeRawBodyFormat, setActiveRawBodyFormat] = useState('JSON');
    const [updatedAt, setUpdatedAt] = useState<string | null>(null);
    const [dispatchingRecord, setDispatchingRecord] = useState(false);
    const [recordClientRequestId, setRecordClientRequestId] = useState<string | null>(null);
    const [recordRelayJob, setRecordRelayJob] = useState<ProductLineApiRelayJob | null>(null);
    const [deletingNode, setDeletingNode] = useState(false);
    const mergedRecordClientRequestIdsRef = useRef<Set<string>>(new Set());

    const ensureRows = (rows: KeyValueRow[]) => (rows.length > 0 ? rows : [{ id: makeId(), key: '', value: '', description: '', enabled: true }]);

    const loadApiList = async () => {
        if (!productLineId) return;
        setLoading(true);
        try {
            const payload = await api.getProductLineApiList(productLineId);
            const payloadRequests = payload?.requests || [];
            const normalizedNodes = sanitizeRequestNodeNames(payload?.nodes || [], payloadRequests);
            setNodes(normalizedNodes);
            setRequests(payloadRequests);
            setUpdatedAt(payload?.updatedAt || null);
            const rootIds = normalizedNodes.filter((node) => !node.parentId).map((node) => node.id);
            setExpandedNodeIds(new Set(rootIds));
            setSelectedNodeId((prev) => prev && normalizedNodes.some((node) => node.id === prev) ? prev : (normalizedNodes[0]?.id || null));
        } catch (error: any) {
            showNotification(error?.message || t('roadmap.apiList.loadError'), 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadApiList();
    }, [productLineId]);

    const nodeById = useMemo(
        () => new Map(nodes.map((node) => [node.id, node])),
        [nodes]
    );

    const childrenByParent = useMemo(() => {
        const map = new Map<string | null, ProductLineApiNode[]>();
        nodes.forEach((node) => {
            const parentId = node.parentId || null;
            const list = map.get(parentId) || [];
            list.push(node);
            map.set(parentId, list);
        });
        map.forEach((list) => list.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)));
        return map;
    }, [nodes]);

    const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) || null : null;
    const selectedRequest = selectedNode && selectedNode.nodeType === 'request'
        ? requests.find((request) => request.nodeId === selectedNode.id) || null
        : null;
    const isRecordJobRunning = ['queued', 'running'].includes(String(recordRelayJob?.status || '').toLowerCase());
    const recordLogText = String(
        recordRelayJob?.runningLog
        || recordRelayJob?.resultStdout
        || recordRelayJob?.resultStderr
        || recordRelayJob?.errorMessage
        || ''
    );

    useEffect(() => {
        if (!selectedNode || selectedNode.nodeType !== 'request') return;
        setActiveApiDetailTab('basic');
    }, [selectedNode?.id, selectedNode?.nodeType]);

    useEffect(() => {
        const currentFormat = getRawBodyFormat(selectedRequest?.httpBody);
        const nextFormat = RAW_BODY_FORMAT_OPTIONS.find((item) => item.toLowerCase() === currentFormat);
        if (nextFormat) {
            setActiveRawBodyFormat(nextFormat);
        }
    }, [selectedRequest?.nodeId, selectedRequest?.httpBody]);

    const handleStartRecord = useCallback(async () => {
        if (!productLineId) return;
        setDispatchingRecord(true);
        try {
            const sourceIdentity = `product-line-api:${productLineId}`;
            const result = await api.dispatchProductLineApiRecordStart(productLineId, { sourceIdentity });
            setRecordClientRequestId(result?.relayJob?.clientRequestId || null);
            setRecordRelayJob(result?.relayJob || null);
            showNotification(t('roadmap.apiList.recordDispatched'), 'success');
        } catch (error: any) {
            showNotification(error?.message || t('roadmap.apiList.recordDispatchError'), 'error');
        } finally {
            setDispatchingRecord(false);
        }
    }, [productLineId, showNotification, t]);

    useEffect(() => {
        if (!productLineId || !recordClientRequestId || !isRecordJobRunning) return;
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const status = await api.getProductLineApiRecordStatus(productLineId, recordClientRequestId);
                if (cancelled) return;
                const relayJob = status?.relayJob || null;
                setRecordRelayJob(relayJob);
                const terminalStatus = String(relayJob?.status || '').toLowerCase();
                if (terminalStatus === 'completed' || terminalStatus === 'failed' || terminalStatus === 'cancelled') {
                    if (terminalStatus === 'completed') {
                        const mergeCacheKey = relayJob?.clientRequestId || recordClientRequestId;
                        if (!mergedRecordClientRequestIdsRef.current.has(mergeCacheKey)) {
                            const mergedCandidate = parseCapturedRequestsFromRelayOutput(String(relayJob?.resultStdout || ''));
                            if (mergedCandidate.length > 0) {
                                const snapshot = await api.mergeProductLineCapturedApiRequests(productLineId, mergedCandidate, {
                                    clientRequestId: recordClientRequestId,
                                    sourceIdentity: `product-line-api:${productLineId}`
                                });
                                if (cancelled) return;
                                const nextRequests = snapshot?.requests || [];
                                setNodes(sanitizeRequestNodeNames(snapshot?.nodes || [], nextRequests));
                                setRequests(nextRequests);
                                setUpdatedAt(snapshot?.updatedAt || null);
                                showNotification(t('roadmap.apiList.recordMergeSuccess'), 'success');
                            }
                            mergedRecordClientRequestIdsRef.current.add(mergeCacheKey);
                        }
                        showNotification(t('roadmap.apiList.recordCompleted'), 'success');
                    } else if (terminalStatus === 'failed') {
                        showNotification(relayJob?.errorMessage || t('roadmap.apiList.recordFailed'), 'error');
                    }
                }
            } catch (error: any) {
                if (!cancelled) {
                    showNotification(error?.message || t('roadmap.apiList.recordStatusError'), 'error');
                }
            }
        }, 2500);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [isRecordJobRunning, productLineId, recordClientRequestId, showNotification, t]);

    const upsertRequest = (nodeId: string, updater: (current: ProductLineApiRequest) => ProductLineApiRequest) => {
        setRequests((prev) => {
            const idx = prev.findIndex((request) => request.nodeId === nodeId);
            const current: ProductLineApiRequest = idx >= 0
                ? prev[idx]
                : {
                    nodeId,
                    protocol: 'http',
                    httpMethod: 'GET',
                    requestUrl: '',
                    sourcePageUrls: [],
                    queryParams: [],
                    headers: [],
                    httpBody: { raw: '' },
                    wsConnectPayload: '',
                    wsMessageTemplate: ''
                };
            const next = updater(current);
            if (idx >= 0) {
                const cloned = [...prev];
                cloned[idx] = next;
                return cloned;
            }
            return [...prev, next];
        });
    };

    const toggleExpand = (nodeId: string) => {
        setExpandedNodeIds((prev) => {
            const next = new Set(prev);
            if (next.has(nodeId)) next.delete(nodeId);
            else next.add(nodeId);
            return next;
        });
    };

    const computeNextSortOrder = (parentId: string | null) => {
        const siblings = childrenByParent.get(parentId) || [];
        if (siblings.length === 0) return 0;
        return Math.max(...siblings.map((node) => Number(node.sortOrder || 0))) + 1;
    };

    const addNode = (nodeType: ProductLineApiNodeType) => {
        const selected = selectedNodeId ? nodeById.get(selectedNodeId) : null;
        const parentId = nodeType === 'collection'
            ? null
            : selected?.nodeType === 'request'
                ? selected.parentId || null
                : selected?.id || null;
        const parentNode = parentId ? nodeById.get(parentId) : null;
        if (nodeType !== 'collection' && parentNode && parentNode.nodeType === 'request') {
            showNotification(t('roadmap.apiList.invalidParent'), 'error');
            return;
        }
        const newNode: ProductLineApiNode = {
            id: makeId(),
            parentId,
            nodeType,
            name: nodeType === 'collection'
                ? t('roadmap.apiList.defaultCollectionName')
                : nodeType === 'folder'
                    ? t('roadmap.apiList.defaultFolderName')
                    : t('roadmap.apiList.defaultRequestName'),
            sortOrder: computeNextSortOrder(parentId)
        };
        setNodes((prev) => [...prev, newNode]);
        setSelectedNodeId(newNode.id);
        if (parentId) {
            setExpandedNodeIds((prev) => new Set(prev).add(parentId));
        }
        if (nodeType === 'request') {
            upsertRequest(newNode.id, (current) => current);
        }
    };

    const collectDescendants = (rootId: string): Set<string> => {
        const result = new Set<string>([rootId]);
        const stack = [rootId];
        while (stack.length > 0) {
            const current = stack.pop()!;
            const children = childrenByParent.get(current) || [];
            children.forEach((child) => {
                if (!result.has(child.id)) {
                    result.add(child.id);
                    stack.push(child.id);
                }
            });
        }
        return result;
    };

    const handleDeleteSelectedNode = async () => {
        if (!selectedNodeId || !productLineId) return;
        setDeletingNode(true);
        const deletingIds = collectDescendants(selectedNodeId);
        const nextNodes = nodes.filter((node) => !deletingIds.has(node.id));
        const nextRequests = requests.filter((request) => !deletingIds.has(request.nodeId));
        const preferredSelectedNodeId = nextNodes.find((node) => !deletingIds.has(node.id))?.id || null;
        try {
            const payload = await api.updateProductLineApiList(productLineId, {
                nodes: nextNodes.map((node, idx) => ({
                    ...node,
                    sortOrder: Number.isFinite(Number(node.sortOrder)) ? Number(node.sortOrder) : idx
                })),
                requests: nextRequests
            });
            const payloadRequests = payload?.requests || [];
            const payloadNodes = sanitizeRequestNodeNames(payload?.nodes || [], payloadRequests);
            setNodes(payloadNodes);
            setRequests(payloadRequests);
            setUpdatedAt(payload?.updatedAt || null);
            setExpandedNodeIds((prev) => {
                const next = new Set(prev);
                deletingIds.forEach((id) => next.delete(id));
                return next;
            });
            setSelectedNodeId(
                preferredSelectedNodeId && payloadNodes.some((node) => node.id === preferredSelectedNodeId)
                    ? preferredSelectedNodeId
                    : (payloadNodes[0]?.id || null)
            );
            showNotification(t('roadmap.apiList.saveSuccess'), 'success');
        } catch (error: any) {
            showNotification(error?.message || t('roadmap.apiList.saveError'), 'error');
        } finally {
            setDeletingNode(false);
        }
    };

    const moveSelectedNode = (direction: 'up' | 'down') => {
        if (!selectedNode) return;
        const parentId = selectedNode.parentId || null;
        const siblings = [...(childrenByParent.get(parentId) || [])];
        const index = siblings.findIndex((node) => node.id === selectedNode.id);
        if (index < 0) return;
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= siblings.length) return;
        const [moving] = siblings.splice(index, 1);
        siblings.splice(targetIndex, 0, moving);
        const nextOrder = new Map<string, number>();
        siblings.forEach((node, idx) => nextOrder.set(node.id, idx));
        setNodes((prev) => prev.map((node) => nextOrder.has(node.id) ? { ...node, sortOrder: nextOrder.get(node.id)! } : node));
    };

    const handleSave = useCallback(async () => {
        if (!productLineId) return;
        setSaving(true);
        try {
            const payload = await api.updateProductLineApiList(productLineId, {
                nodes: nodes.map((node, idx) => ({
                    ...node,
                    sortOrder: Number.isFinite(Number(node.sortOrder)) ? Number(node.sortOrder) : idx
                })),
                requests
            });
            const nextRequests = payload.requests || [];
            setNodes(sanitizeRequestNodeNames(payload.nodes || [], nextRequests));
            setRequests(nextRequests);
            setUpdatedAt(payload.updatedAt || null);
            showNotification(t('roadmap.apiList.saveSuccess'), 'success');
        } catch (error: any) {
            showNotification(error?.message || t('roadmap.apiList.saveError'), 'error');
        } finally {
            setSaving(false);
        }
    }, [nodes, productLineId, requests, showNotification, t]);

    const toolbarButtons = useMemo(
        () => (
            <>
                <CardListActionButton
                    onClick={() => void handleStartRecord()}
                    disabled={dispatchingRecord || isRecordJobRunning}
                    icon={dispatchingRecord || isRecordJobRunning ? <Loader2 size={15} className="animate-spin shrink-0" /> : <Play size={15} className="shrink-0" />}
                    label={dispatchingRecord || isRecordJobRunning
                        ? t('roadmap.apiList.recording')
                        : t('roadmap.apiList.record')}
                    variant="purple"
                />
                <CardListActionButton
                    onClick={() => void handleSave()}
                    disabled={saving}
                    icon={saving ? <Loader2 size={15} className="animate-spin shrink-0" /> : <Save size={15} className="shrink-0" />}
                    label={t('common.save')}
                    variant="primary"
                />
            </>
        ),
        [dispatchingRecord, handleSave, handleStartRecord, isRecordJobRunning, saving, t]
    );

    useLayoutEffect(() => {
        if (!registerToolbar) return;
        registerToolbar(toolbarButtons);
        return () => registerToolbar(null);
    }, [registerToolbar, toolbarButtons]);

    const renderRequestTabPlaceholder = (label: string) => (
        <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-500">
            {t('roadmap.apiList.placeholderNotImplemented').replace('{tab}', label)}
        </div>
    );

    const renderKeyValueRows = (
        rows: KeyValueRow[],
        onChange: (rows: KeyValueRow[]) => void
    ) => (
        <div className="border border-gray-200 rounded-lg overflow-hidden">
            <div className="grid grid-cols-[40px_1fr_1fr_1fr_44px] bg-gray-50 border-b border-gray-200">
                <div className="h-9 inline-flex items-center justify-center text-xs text-gray-500">#</div>
                <div className="h-9 inline-flex items-center px-2 text-xs font-semibold text-gray-600">{t('roadmap.apiList.key')}</div>
                <div className="h-9 inline-flex items-center px-2 text-xs font-semibold text-gray-600">{t('roadmap.apiList.value')}</div>
                <div className="h-9 inline-flex items-center px-2 text-xs font-semibold text-gray-600">{t('roadmap.apiList.description')}</div>
                <div className="h-9" />
            </div>
            {ensureRows(rows).map((row, index) => (
                <div key={row.id} className="grid grid-cols-[40px_1fr_1fr_1fr_44px] border-b border-gray-100 last:border-b-0">
                    <UiButton
                        type="button"
                        onClick={() => onChange(ensureRows(rows).map((item) => item.id === row.id ? { ...item, enabled: !item.enabled } : item))}
                        className="h-10 inline-flex items-center justify-center"
                    >
                        <span className={`w-3 h-3 rounded-sm border ${row.enabled ? 'bg-blue-600 border-blue-600' : 'bg-white border-gray-300'}`} />
                    </UiButton>
                    <PlainTextInput
                        value={row.key}
                        onChange={(event) => onChange(ensureRows(rows).map((item) => item.id === row.id ? { ...item, key: event.target.value } : item))}
                        placeholder={index === 0 ? t('roadmap.apiList.key') : ''}
                        className="h-10 w-full px-2 border-0 border-r border-gray-100 rounded-none text-xs"
                    />
                    <PlainTextInput
                        value={row.value}
                        onChange={(event) => onChange(ensureRows(rows).map((item) => item.id === row.id ? { ...item, value: event.target.value } : item))}
                        placeholder={index === 0 ? t('roadmap.apiList.value') : ''}
                        className="h-10 w-full px-2 border-0 border-r border-gray-100 rounded-none text-xs"
                    />
                    <PlainTextInput
                        value={row.description}
                        onChange={(event) => onChange(ensureRows(rows).map((item) => item.id === row.id ? { ...item, description: event.target.value } : item))}
                        placeholder={index === 0 ? t('roadmap.apiList.description') : ''}
                        className="h-10 w-full px-2 border-0 border-r border-gray-100 rounded-none text-xs"
                    />
                    <UiButton
                        type="button"
                        onClick={() => onChange(ensureRows(rows).filter((item) => item.id !== row.id))}
                        className="inline-flex items-center justify-center h-10 text-gray-400 hover:text-red-600"
                    >
                        <Trash2 size={13} />
                    </UiButton>
                </div>
            ))}
            <div className="px-2 py-2 bg-white">
                <UiButton
                    type="button"
                    onClick={() => onChange([...rows, { id: makeId(), key: '', value: '', description: '', enabled: true }])}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-700 border border-blue-200 rounded-md hover:bg-blue-50"
                >
                    <Plus size={12} />
                    {t('roadmap.apiList.addRow')}
                </UiButton>
            </div>
        </div>
    );

    const renderUrlListRows = (
        rows: UrlListRow[],
        onChange: (rows: UrlListRow[]) => void
    ) => (
        <div className="border border-gray-200 rounded-lg overflow-hidden bg-white">
            <div className="grid grid-cols-[1fr_44px] bg-gray-50 border-b border-gray-200">
                <div className="h-9 inline-flex items-center px-2 text-xs font-semibold text-gray-600">
                    {t('roadmap.apiList.sourcePageUrl')}
                </div>
                <div className="h-9" />
            </div>
            {ensureUrlRows(rows).map((row, index) => (
                <div key={row.id} className="grid grid-cols-[1fr_44px] border-b border-gray-100 last:border-b-0">
                    <PlainTextInput
                        value={row.value}
                        onChange={(event) => onChange(ensureUrlRows(rows).map((item) => item.id === row.id ? { ...item, value: event.target.value } : item))}
                        placeholder={index === 0 ? 'https://portal.example.com/page' : ''}
                        className="h-10 w-full px-2 border-0 border-r border-gray-100 rounded-none text-xs"
                    />
                    <UiButton
                        type="button"
                        onClick={() => onChange(ensureUrlRows(rows).filter((item) => item.id !== row.id))}
                        className="inline-flex items-center justify-center h-10 text-gray-400 hover:text-red-600"
                    >
                        <Trash2 size={13} />
                    </UiButton>
                </div>
            ))}
            <div className="px-2 py-2 bg-white">
                <UiButton
                    type="button"
                    onClick={() => onChange([...rows, { id: makeId(), value: '' }])}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-700 border border-blue-200 rounded-md hover:bg-blue-50"
                >
                    <Plus size={12} />
                    {t('roadmap.apiList.addUrl')}
                </UiButton>
            </div>
        </div>
    );

    const renderTree = (parentId: string | null, level: number): React.ReactNode => {
        const children = childrenByParent.get(parentId) || [];
        return children.map((node) => {
            const hasChildren = (childrenByParent.get(node.id) || []).length > 0;
            const isExpanded = expandedNodeIds.has(node.id);
            const isSelected = node.id === selectedNodeId;
            return (
                <div key={node.id}>
                    <div
                        className={`flex items-center gap-1 pr-2 py-1 rounded-md cursor-pointer ${getTreeLevelPaddingClass(level)} ${isSelected ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'}`}
                    >
                        {hasChildren ? (
                            <UiButton
                                onClick={() => toggleExpand(node.id)}
                                className="w-5 h-5 inline-flex items-center justify-center rounded hover:bg-gray-100"
                            >
                                {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            </UiButton>
                        ) : (
                            <span className="inline-block w-5" />
                        )}
                        <UiButton
                            onClick={() => setSelectedNodeId(node.id)}
                            className="flex-1 text-left text-sm truncate"
                        >
                            {node.nodeType === 'collection' ? <Boxes size={14} className="inline-block mr-1.5" />
                                : node.nodeType === 'folder' ? <FolderPlus size={14} className="inline-block mr-1.5" />
                                    : <Waypoints size={14} className="inline-block mr-1.5" />}
                            {node.name}
                        </UiButton>
                    </div>
                    {hasChildren && isExpanded ? renderTree(node.id, level + 1) : null}
                </div>
            );
        });
    };

    if (loading) {
        return (
            <div className="bg-white rounded-xl border border-gray-200 min-h-[520px] flex items-center justify-center">
                <div className="inline-flex items-center gap-2 text-sm text-gray-600">
                    <Loader2 size={16} className="animate-spin" />
                    {t('roadmap.apiList.loading')}
                </div>
            </div>
        );
    }

    return (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm min-h-[560px] flex flex-col">
            <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 flex items-center justify-between gap-3">
                <div>
                    <div className="text-sm font-semibold text-gray-800">{t('roadmap.apiList.title')}</div>
                    <div className="text-xs text-gray-500">
                        {updatedAt
                            ? `${t('roadmap.apiList.updatedAt')}: ${new Date(updatedAt).toLocaleString()}`
                            : t('roadmap.apiList.updatedAtEmpty')}
                    </div>
                </div>
                {!registerToolbar ? toolbarButtons : null}
            </div>

            <div className="flex-1 min-h-0 flex">
                <div className="w-[360px] border-r border-gray-200 min-h-0 flex flex-col">
                    <div className="px-3 py-2 border-b border-gray-100 flex flex-wrap items-center gap-2">
                        <UiButton
                            onClick={() => addNode('collection')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
                        >
                            <Layers size={12} />
                            {t('roadmap.apiList.addCollection')}
                        </UiButton>
                        <UiButton
                            onClick={() => addNode('folder')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
                        >
                            <FolderPlus size={12} />
                            {t('roadmap.apiList.addFolder')}
                        </UiButton>
                        <UiButton
                            onClick={() => addNode('request')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
                        >
                            <ListTree size={12} />
                            {t('roadmap.apiList.addRequest')}
                        </UiButton>
                    </div>
                    <div className="px-3 py-2 border-b border-gray-100 flex items-center gap-2">
                        <UiButton
                            onClick={() => moveSelectedNode('up')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            disabled={!selectedNode}
                        >
                            <MoveUp size={12} />
                            {t('roadmap.apiList.moveUp')}
                        </UiButton>
                        <UiButton
                            onClick={() => moveSelectedNode('down')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            disabled={!selectedNode}
                        >
                            <MoveDown size={12} />
                            {t('roadmap.apiList.moveDown')}
                        </UiButton>
                        <UiButton
                            onClick={() => void handleDeleteSelectedNode()}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                            disabled={!selectedNode || deletingNode || saving}
                        >
                            <Trash2 size={12} />
                            {t('roadmap.apiList.delete')}
                        </UiButton>
                    </div>
                    <div className="flex-1 min-h-0 overflow-auto p-2">
                        {(childrenByParent.get(null) || []).length === 0 ? (
                            <div className="text-xs text-gray-500 px-2 py-3">{t('roadmap.apiList.empty')}</div>
                        ) : renderTree(null, 0)}
                    </div>
                </div>

                <div className="flex-1 min-w-0 min-h-0 p-4 overflow-auto">
                    {recordRelayJob ? (
                        <div className="mb-4 border border-gray-200 rounded-lg bg-white overflow-hidden">
                            <div className="px-3 py-2 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
                                <div className="text-xs font-semibold text-gray-700">{t('roadmap.apiList.recordRelayTitle')}</div>
                                <div className="text-xs text-gray-500">
                                    {t('roadmap.apiList.recordStatus')}: {String(recordRelayJob.status || '-').toUpperCase()}
                                </div>
                            </div>
                            <div className="p-3">
                                <pre className="max-h-[200px] overflow-auto bg-gray-50 border border-gray-200 rounded p-2 text-xs text-gray-700 whitespace-pre-wrap break-words">{recordLogText || t('roadmap.apiList.recordLogEmpty')}</pre>
                            </div>
                        </div>
                    ) : null}
                    {!selectedNode ? (
                        <div className="text-sm text-gray-500">{t('roadmap.apiList.selectNode')}</div>
                    ) : (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs text-gray-500 mb-1">{t('roadmap.apiList.nodeName')}</label>
                                    <PlainTextInput
                                        value={selectedNode.name}
                                        onChange={(event) => setNodes((prev) => prev.map((node) => node.id === selectedNode.id ? { ...node, name: event.target.value } : node))}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-gray-500 mb-1">{t('roadmap.apiList.nodeType')}</label>
                                    <div className="px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-sm text-gray-700">
                                        {selectedNode.nodeType}
                                    </div>
                                </div>
                            </div>

                            {selectedNode.nodeType === 'request' ? (
                                <div className="space-y-3">
                                    <div className="px-1 border-b border-gray-200">
                                        <div className="flex items-center gap-0">
                                            {API_DETAIL_TABS.map((tab) => (
                                                <UiButton
                                                    key={tab.id}
                                                    type="button"
                                                    onClick={() => setActiveApiDetailTab(tab.id)}
                                                    className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${activeApiDetailTab === tab.id
                                                        ? 'border-blue-500 text-blue-600'
                                                        : 'border-transparent text-gray-500 hover:text-gray-700'
                                                        }`}
                                                >
                                                    {t(tab.id === 'basic' ? 'roadmap.apiList.apiBasicTab' : 'roadmap.apiList.urlListTab')}
                                                </UiButton>
                                            ))}
                                        </div>
                                    </div>

                                    {activeApiDetailTab === 'urlList' ? (
                                        <div className="space-y-2">
                                            <label className="block text-xs text-gray-500">{t('roadmap.apiList.sourcePageUrls')}</label>
                                            {renderUrlListRows(
                                                toUrlRows(selectedRequest?.sourcePageUrls),
                                                (rows) => upsertRequest(selectedNode.id, (current) => ({
                                                    ...current,
                                                    sourcePageUrls: fromUrlRows(rows)
                                                }))
                                            )}
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            {normalizeProtocolValue(selectedRequest?.protocol) === 'http' ? (
                                                <div className="space-y-3 bg-white">
                                                    <div className="px-3 py-3 border-b border-gray-200 bg-gray-50/60">
                                                        <div className="flex items-center gap-2">
                                                            <FlatSelect
                                                                value={toProtocolComboValue(selectedRequest?.protocol)}
                                                                onChange={(value) => {
                                                                    upsertRequest(selectedNode.id, (current) => ({
                                                                        ...current,
                                                                        protocol: normalizeProtocolValue(value)
                                                                    }));
                                                                }}
                                                                options={PROTOCOL_COMBO_OPTIONS}
                                                                className="w-[120px]"
                                                            />
                                                            <FlatSelect
                                                                value={normalizeHttpMethodValue(selectedRequest?.httpMethod)}
                                                                onChange={(value) => {
                                                                    upsertRequest(selectedNode.id, (current) => ({
                                                                        ...current,
                                                                        httpMethod: normalizeHttpMethodValue(value)
                                                                    }));
                                                                }}
                                                                options={HTTP_METHOD_COMBO_OPTIONS}
                                                                className="w-[120px]"
                                                            />
                                                            <PlainTextInput
                                                                value={selectedRequest?.requestUrl || ''}
                                                                onChange={(event) => {
                                                                    const nextRequestUrl = event.target.value;
                                                                    upsertRequest(selectedNode.id, (current) => ({
                                                                        ...current,
                                                                        requestUrl: nextRequestUrl
                                                                    }));
                                                                    const nextNodeName = formatRequestNodeNameFromUrl(nextRequestUrl);
                                                                    if (nextNodeName) {
                                                                        setNodes((prev) => prev.map((node) => node.id === selectedNode.id ? { ...node, name: nextNodeName } : node));
                                                                    }
                                                                }}
                                                                className="flex-1 h-9 px-3 border border-gray-300 rounded-sm text-sm"
                                                                placeholder="https://api.example.com/v1/resource"
                                                            />
                                                        </div>
                                                    </div>

                                                    <div className="px-3 border-b border-gray-200 bg-white">
                                                        <div className="flex items-center gap-0 overflow-x-auto">
                                                            {REQUEST_DETAIL_TABS.map((tab) => (
                                                                <UiButton
                                                                    key={tab.id}
                                                                    type="button"
                                                                    onClick={() => setActiveRequestDetailTab(tab.id)}
                                                                    className={`px-2 py-2.5 text-[12px] font-medium border-b-2 transition-colors whitespace-nowrap ${activeRequestDetailTab === tab.id
                                                                        ? 'border-blue-500 text-blue-600'
                                                                        : 'border-transparent text-gray-500 hover:text-gray-700'
                                                                        }`}
                                                                >
                                                                    {tab.label}
                                                                </UiButton>
                                                            ))}
                                                        </div>
                                                    </div>

                                                    <div className="p-3 bg-white">
                                                        {activeRequestDetailTab === 'params' ? (
                                                            renderKeyValueRows(
                                                                toKeyValueRows(selectedRequest?.queryParams),
                                                                (rows) => upsertRequest(selectedNode.id, (current) => ({
                                                                    ...current,
                                                                    queryParams: fromKeyValueRows(rows)
                                                                }))
                                                            )
                                                        ) : activeRequestDetailTab === 'headers' ? (
                                                            renderKeyValueRows(
                                                                toKeyValueRows(selectedRequest?.headers),
                                                                (rows) => upsertRequest(selectedNode.id, (current) => ({
                                                                    ...current,
                                                                    headers: fromKeyValueRows(rows)
                                                                }))
                                                            )
                                                        ) : activeRequestDetailTab === 'body' ? (
                                                            <div className="space-y-3">
                                                                <div className="inline-flex items-center gap-1 p-1 bg-gray-50 rounded-md border border-gray-200 overflow-x-auto max-w-full">
                                                                    {BODY_MODE_OPTIONS.map((mode) => (
                                                                        <UiButton
                                                                            key={mode}
                                                                            type="button"
                                                                            onClick={() => setActiveBodyMode(mode)}
                                                                            className={`px-2 py-1 rounded text-xs whitespace-nowrap ${activeBodyMode === mode
                                                                                ? 'bg-white border border-gray-300 text-gray-800'
                                                                                : 'text-gray-600 hover:text-gray-800'
                                                                                }`}
                                                                        >
                                                                            {mode}
                                                                        </UiButton>
                                                                    ))}
                                                                </div>
                                                                {activeBodyMode === 'raw' ? (
                                                                    <div className="space-y-2">
                                                                        <div className="inline-flex items-center gap-1 p-1 bg-gray-50 rounded-md border border-gray-200">
                                                                            {RAW_BODY_FORMAT_OPTIONS.map((format) => (
                                                                                <UiButton
                                                                                    key={format}
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        setActiveRawBodyFormat(format);
                                                                                        const nextFormat = format.toLowerCase();
                                                                                        upsertRequest(selectedNode.id, (current) => ({
                                                                                            ...current,
                                                                                            httpBody: {
                                                                                                raw: formatBodyByLanguage(
                                                                                                    getRawHttpBodyText(current.httpBody),
                                                                                                    nextFormat
                                                                                                ).formatted,
                                                                                                format: nextFormat
                                                                                            }
                                                                                        }));
                                                                                    }}
                                                                                    className={`px-2 py-1 rounded text-xs ${activeRawBodyFormat === format
                                                                                        ? 'bg-white border border-gray-300 text-gray-800'
                                                                                        : 'text-gray-600 hover:text-gray-800'
                                                                                        }`}
                                                                                >
                                                                                    {format}
                                                                                </UiButton>
                                                                            ))}
                                                                        </div>
                                                                        <textarea
                                                                            value={getRawHttpBodyText(selectedRequest?.httpBody)}
                                                                            onChange={(event) => {
                                                                                upsertRequest(selectedNode.id, (current) => ({
                                                                                    ...current,
                                                                                    httpBody: {
                                                                                        raw: event.target.value,
                                                                                        format: activeRawBodyFormat.toLowerCase()
                                                                                    }
                                                                                }));
                                                                            }}
                                                                            onBlur={() => {
                                                                                const currentRaw = getRawHttpBodyText(selectedRequest?.httpBody);
                                                                                const currentFormat = getRawBodyFormat(selectedRequest?.httpBody) || activeRawBodyFormat.toLowerCase();
                                                                                const formattedRaw = formatBodyByLanguage(currentRaw, currentFormat).formatted;
                                                                                if (formattedRaw !== currentRaw) {
                                                                                    upsertRequest(selectedNode.id, (current) => ({
                                                                                        ...current,
                                                                                        httpBody: {
                                                                                            raw: formattedRaw,
                                                                                            format: currentFormat
                                                                                        }
                                                                                    }));
                                                                                }
                                                                            }}
                                                                            className="w-full min-h-[180px] border border-gray-300 rounded-lg p-2 font-mono text-xs"
                                                                            placeholder='{"example": true}'
                                                                        />
                                                                    </div>
                                                                ) : (
                                                                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-500">
                                                                        {t('roadmap.apiList.bodyModeHint').replace('{mode}', activeBodyMode)}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : activeRequestDetailTab === 'authorization' ? (
                                                            <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600 inline-flex items-center gap-2">
                                                                <LockKeyhole size={14} className="text-gray-400" />
                                                                {t('roadmap.apiList.authorizationHint')}
                                                            </div>
                                                        ) : activeRequestDetailTab === 'settings' ? (
                                                            <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600 inline-flex items-center gap-2">
                                                                <Settings2 size={14} className="text-gray-400" />
                                                                {t('roadmap.apiList.settingsHint')}
                                                            </div>
                                                        ) : (
                                                            renderRequestTabPlaceholder(REQUEST_DETAIL_TABS.find((item) => item.id === activeRequestDetailTab)?.label || activeRequestDetailTab)
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="space-y-3">
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <FlatSelect
                                                                value={toProtocolComboValue(selectedRequest?.protocol)}
                                                                onChange={(value) => {
                                                                    upsertRequest(selectedNode.id, (current) => ({
                                                                        ...current,
                                                                        protocol: normalizeProtocolValue(value)
                                                                    }));
                                                                }}
                                                                options={PROTOCOL_COMBO_OPTIONS}
                                                                className="w-[120px]"
                                                            />
                                                            <PlainTextInput
                                                                value={selectedRequest?.requestUrl || ''}
                                                                onChange={(event) => {
                                                                    const nextRequestUrl = event.target.value;
                                                                    upsertRequest(selectedNode.id, (current) => ({
                                                                        ...current,
                                                                        requestUrl: nextRequestUrl
                                                                    }));
                                                                    const nextNodeName = formatRequestNodeNameFromUrl(nextRequestUrl);
                                                                    if (nextNodeName) {
                                                                        setNodes((prev) => prev.map((node) => node.id === selectedNode.id ? { ...node, name: nextNodeName } : node));
                                                                    }
                                                                }}
                                                                className="flex-1 h-9 px-3 border border-gray-300 rounded-sm text-sm"
                                                                placeholder="wss://api.example.com/socket"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs text-gray-500 mb-1">{t('roadmap.apiList.headers')}</label>
                                                        {renderKeyValueRows(
                                                            toKeyValueRows(selectedRequest?.headers),
                                                            (rows) => upsertRequest(selectedNode.id, (current) => ({
                                                                ...current,
                                                                headers: fromKeyValueRows(rows)
                                                            }))
                                                        )}
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs text-gray-500 mb-1">{t('roadmap.apiList.wsConnectPayload')}</label>
                                                        <textarea
                                                            value={selectedRequest?.wsConnectPayload || ''}
                                                            onChange={(event) => {
                                                                upsertRequest(selectedNode.id, (current) => ({
                                                                    ...current,
                                                                    wsConnectPayload: event.target.value
                                                                }));
                                                            }}
                                                            className="w-full min-h-[120px] border border-gray-300 rounded-lg p-2 font-mono text-xs"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs text-gray-500 mb-1">{t('roadmap.apiList.wsMessageTemplate')}</label>
                                                        <textarea
                                                            value={selectedRequest?.wsMessageTemplate || ''}
                                                            onChange={(event) => {
                                                                upsertRequest(selectedNode.id, (current) => ({
                                                                    ...current,
                                                                    wsMessageTemplate: event.target.value
                                                                }));
                                                            }}
                                                            className="w-full min-h-[120px] border border-gray-300 rounded-lg p-2 font-mono text-xs"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="text-sm text-gray-500">
                                    {t('roadmap.apiList.nonRequestHint')}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default APIListTab;
