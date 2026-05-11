import React from 'react';
import { ChevronDown, ChevronRight, Edit, Loader2, Minus, Plus, Radio, RefreshCcw } from 'lucide-react';
import UiButton from '../../uicontrols/UiButton';
import { BrowserWorkflowRecordingDetail, QATestCase } from '../../../types';

type StepRelayStatusValue = 'queued' | 'running' | 'completed' | 'failed';

type StepRelayState = {
    status: StepRelayStatusValue;
    updatedAt?: string | null;
    message?: string;
};

type QATestStep = NonNullable<QATestCase['testSteps']>[number];
type RecordedStep = NonNullable<BrowserWorkflowRecordingDetail['steps']>[number];
type WorkflowActionType = 'click' | 'type' | 'select' | 'other';

type TestCaseWorkflowFlowProps = {
    steps: QATestStep[];
    stepRelayByIndex: Record<number, StepRelayState>;
    recordingDetailsById: Record<string, BrowserWorkflowRecordingDetail>;
    loadingRecordingIds: string[];
    resolveStepRecordingId: (step: QATestStep) => string;
    resolveStepLinkedRecordingIds: (step: QATestStep) => string[];
    formatRelayStatusLabel: (status: StepRelayStatusValue) => string;
    t: (key: string) => string;
};

const toPlainText = (value?: string) => {
    if (!value) return '';
    return value
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const relayStatusBadgeClass = (status: StepRelayStatusValue) => {
    if (status === 'failed') return 'bg-red-50 text-red-700 border-red-200';
    if (status === 'completed') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    return 'bg-blue-50 text-blue-700 border-blue-200';
};

const shortRecordingId = (value: string) => {
    const normalized = String(value || '').trim();
    if (!normalized) return '-';
    return normalized.length > 14 ? `${normalized.slice(0, 6)}...${normalized.slice(-6)}` : normalized;
};

const asObject = (value: unknown): Record<string, unknown> | null =>
    value && typeof value === 'object' ? (value as Record<string, unknown>) : null;

const resolveRecordedStepActionType = (recordedStep: RecordedStep): WorkflowActionType => {
    const payload = asObject(recordedStep?.payload);
    const navigatorReplay = asObject(payload?.navigatorReplay);
    const routeStep = asObject(navigatorReplay?.routeStep);
    const action = asObject(routeStep?.action);
    const rawType = String(
        action?.type
        || routeStep?.category
        || payload?.type
        || payload?.actionType
        || ''
    ).trim().toLowerCase();
    if (!rawType) return 'other';
    if (rawType.includes('click') || rawType.includes('tap') || rawType.includes('press')) return 'click';
    if (rawType.includes('type') || rawType.includes('input') || rawType.includes('fill')) return 'type';
    if (rawType.includes('select') || rawType.includes('dropdown') || rawType.includes('choose')) return 'select';
    return 'other';
};

const actionTypeTheme = (actionType: WorkflowActionType) => {
    if (actionType === 'click') {
        return {
            label: 'Click',
            headerClass: 'bg-blue-50 border-blue-200 text-blue-700',
            Icon: Radio
        };
    }
    if (actionType === 'type') {
        return {
            label: 'Type',
            headerClass: 'bg-amber-50 border-amber-200 text-amber-700',
            Icon: Edit
        };
    }
    if (actionType === 'select') {
        return {
            label: 'Select',
            headerClass: 'bg-emerald-50 border-emerald-200 text-emerald-700',
            Icon: ChevronDown
        };
    }
    return {
        label: 'Action',
        headerClass: 'bg-gray-50 border-gray-200 text-gray-700',
        Icon: ChevronRight
    };
};

const NODE_WIDTH = 260;
const NODE_HEIGHT = 150;
const NODE_GAP_X = 44;
const NODE_GAP_Y = 120;
const CANVAS_MIN_WIDTH = 1400;
const CANVAS_MIN_HEIGHT = 760;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2;

type CanvasNode = {
    nodeId: string;
    stepNumber: number;
    stepIndex: number;
    testStepTitle: string;
    recordingId: string;
    isActiveRecording: boolean;
    recordedStep: RecordedStep;
    recordedStepIndex: number;
};

type Point = { x: number; y: number };
type InteractionState =
    | { mode: 'pan'; pointerStart: Point; viewportStart: Point }
    | { mode: 'drag-node'; pointerStart: Point; nodeId: string; nodeStart: Point };

const clampZoom = (value: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value));

const STEP_ANNOTATION_THEMES = [
    'bg-blue-50 text-blue-700 border-blue-200',
    'bg-violet-50 text-violet-700 border-violet-200',
    'bg-emerald-50 text-emerald-700 border-emerald-200',
    'bg-amber-50 text-amber-700 border-amber-200',
    'bg-rose-50 text-rose-700 border-rose-200',
    'bg-cyan-50 text-cyan-700 border-cyan-200'
];

const resolveStepAnnotationTheme = (stepIndex: number) =>
    STEP_ANNOTATION_THEMES[Math.abs(stepIndex) % STEP_ANNOTATION_THEMES.length];

const TestCaseWorkflowFlow: React.FC<TestCaseWorkflowFlowProps> = ({
    steps,
    stepRelayByIndex,
    recordingDetailsById,
    loadingRecordingIds,
    resolveStepRecordingId,
    resolveStepLinkedRecordingIds,
    formatRelayStatusLabel,
    t
}) => {
    const [zoom, setZoom] = React.useState(1);
    const [viewport, setViewport] = React.useState<Point>({ x: 50, y: 70 });
    const [nodePositions, setNodePositions] = React.useState<Record<string, Point>>({});
    const [interaction, setInteraction] = React.useState<InteractionState | null>(null);

    if (!steps.length) {
        return (
            <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-6">
                {t('qa.case.empty')}
            </div>
        );
    }

    const flattenedNodes = React.useMemo<CanvasNode[]>(() => {
        const rows: CanvasNode[] = [];
        steps.forEach((step, stepIndex) => {
            const activeRecordingId = resolveStepRecordingId(step);
            const linkedRecordingIds = resolveStepLinkedRecordingIds(step);
            linkedRecordingIds.forEach((recordingId) => {
                const detail = recordingDetailsById[recordingId] || null;
                const recordingSteps = Array.isArray(detail?.steps) ? detail.steps : [];
                recordingSteps.forEach((recordedStep, recordedStepIndex) => {
                    rows.push({
                        nodeId: `${stepIndex}:${recordingId}:${recordedStep.id || recordedStepIndex}`,
                        stepNumber: Number(step.stepNumber || stepIndex + 1),
                        stepIndex,
                        testStepTitle: toPlainText(step.stepDescription) || `Test Step ${Number(step.stepNumber || stepIndex + 1)}`,
                        recordingId,
                        isActiveRecording: recordingId === activeRecordingId,
                        recordedStep,
                        recordedStepIndex
                    });
                });
            });
        });
        return rows;
    }, [steps, resolveStepRecordingId, resolveStepLinkedRecordingIds, recordingDetailsById]);

    React.useEffect(() => {
        setNodePositions((prev) => {
            const next: Record<string, Point> = {};
            flattenedNodes.forEach((node, index) => {
                const existing = prev[node.nodeId];
                if (existing) {
                    next[node.nodeId] = existing;
                    return;
                }
                const row = Math.floor(index / 6);
                const col = index % 6;
                next[node.nodeId] = {
                    x: col * (NODE_WIDTH + NODE_GAP_X),
                    y: row * (NODE_HEIGHT + NODE_GAP_Y)
                };
            });
            return next;
        });
    }, [flattenedNodes]);

    React.useEffect(() => {
        if (!interaction) return undefined;

        const handlePointerMove = (event: PointerEvent) => {
            const dx = event.clientX - interaction.pointerStart.x;
            const dy = event.clientY - interaction.pointerStart.y;

            if (interaction.mode === 'pan') {
                setViewport({
                    x: interaction.viewportStart.x + dx,
                    y: interaction.viewportStart.y + dy
                });
                return;
            }

            setNodePositions((prev) => ({
                ...prev,
                [interaction.nodeId]: {
                    x: interaction.nodeStart.x + dx / zoom,
                    y: interaction.nodeStart.y + dy / zoom
                }
            }));
        };

        const handlePointerUp = () => {
            setInteraction(null);
        };

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);
        return () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
        };
    }, [interaction, zoom]);

    const zoomIn = () => setZoom((prev) => clampZoom(prev + 0.1));
    const zoomOut = () => setZoom((prev) => clampZoom(prev - 0.1));
    const resetViewport = () => {
        setZoom(1);
        setViewport({ x: 50, y: 70 });
    };

    const canvasSize = React.useMemo(() => {
        let maxX = 0;
        let maxY = 0;
        Object.values(nodePositions).forEach((point) => {
            maxX = Math.max(maxX, point.x + NODE_WIDTH + 80);
            maxY = Math.max(maxY, point.y + NODE_HEIGHT + 80);
        });
        return {
            width: Math.max(CANVAS_MIN_WIDTH, maxX || CANVAS_MIN_WIDTH),
            height: Math.max(CANVAS_MIN_HEIGHT, maxY || CANVAS_MIN_HEIGHT)
        };
    }, [nodePositions]);

    const stepSummaries = React.useMemo(() => {
        return steps.map((step, index) => {
            const linkedRecordingIds = resolveStepLinkedRecordingIds(step);
            const relayState = stepRelayByIndex[index];
            const nodeCount = flattenedNodes.filter((node) => node.stepIndex === index).length;
            const isLoadingLinkedSteps = linkedRecordingIds.some((recordingId) => loadingRecordingIds.includes(recordingId));
            return {
                step,
                index,
                relayState,
                nodeCount,
                isLoadingLinkedSteps
            };
        });
    }, [steps, resolveStepLinkedRecordingIds, stepRelayByIndex, flattenedNodes, loadingRecordingIds]);

    const hasLoadingNodes = stepSummaries.some((summary) => summary.isLoadingLinkedSteps);
    const hasNodes = flattenedNodes.length > 0;

    return (
        <div className="rounded-xl border border-gray-200 bg-white p-4 md:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-gray-500">
                    {flattenedNodes.length} workflow node{flattenedNodes.length === 1 ? '' : 's'} on shared canvas
                </div>
                <div className="flex items-center gap-1.5">
                    <UiButton
                        onClick={zoomOut}
                        className="px-2 py-1 rounded-md border border-gray-200 text-gray-700 bg-white hover:bg-gray-50"
                    >
                        <Minus size={14} />
                    </UiButton>
                    <div className="px-2 py-1 rounded-md border border-gray-200 text-xs text-gray-700 min-w-[64px] text-center">
                        {Math.round(zoom * 100)}%
                    </div>
                    <UiButton
                        onClick={zoomIn}
                        className="px-2 py-1 rounded-md border border-gray-200 text-gray-700 bg-white hover:bg-gray-50"
                    >
                        <Plus size={14} />
                    </UiButton>
                    <UiButton
                        onClick={resetViewport}
                        className="px-2.5 py-1 rounded-md border border-gray-200 text-xs text-gray-700 bg-white hover:bg-gray-50 inline-flex items-center gap-1"
                    >
                        <RefreshCcw size={12} />
                        Reset
                    </UiButton>
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                {stepSummaries.map(({ step, index, relayState, nodeCount, isLoadingLinkedSteps }) => (
                    <div
                        key={`summary-${step.stepNumber || index + 1}-${index}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs text-gray-700"
                    >
                        <span className="font-semibold">{t('qa.field.testSteps')} {step.stepNumber || index + 1}</span>
                        <span>{nodeCount}</span>
                        {relayState ? (
                            <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium border ${relayStatusBadgeClass(relayState.status)}`}>
                                {formatRelayStatusLabel(relayState.status)}
                            </span>
                        ) : null}
                        {isLoadingLinkedSteps ? <Loader2 size={11} className="animate-spin text-gray-500" /> : null}
                    </div>
                ))}
            </div>

            {hasLoadingNodes ? (
                <div className="text-xs text-gray-500 flex items-center gap-1.5">
                    <Loader2 size={12} className="animate-spin" />
                    Loading linked workflow steps...
                </div>
            ) : null}

            {!hasNodes ? (
                <div className="text-xs text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                    No linked workflow recording steps.
                </div>
            ) : (
                <div
                    className={`relative h-[640px] rounded-xl border border-gray-200 bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:16px_16px] overflow-hidden select-none ${interaction?.mode === 'pan' ? 'cursor-grabbing' : 'cursor-grab'}`}
                    onWheel={(event) => {
                        if (!event.ctrlKey && !event.metaKey) return;
                        event.preventDefault();
                        const nextZoom = clampZoom(zoom * Math.exp(-event.deltaY * 0.002));
                        if (nextZoom === zoom) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        const pointerX = event.clientX - rect.left;
                        const pointerY = event.clientY - rect.top;
                        const worldX = (pointerX - viewport.x) / zoom;
                        const worldY = (pointerY - viewport.y) / zoom;
                        setZoom(nextZoom);
                        setViewport({
                            x: pointerX - (worldX * nextZoom),
                            y: pointerY - (worldY * nextZoom)
                        });
                    }}
                    onPointerDown={(event) => {
                        if (event.button !== 0) return;
                        setInteraction({
                            mode: 'pan',
                            pointerStart: { x: event.clientX, y: event.clientY },
                            viewportStart: viewport
                        });
                    }}
                >
                    <div
                        className="absolute left-0 top-0 origin-top-left"
                        // eslint-disable-next-line no-restricted-syntax
                        style={{
                            width: canvasSize.width,
                            height: canvasSize.height,
                            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${zoom})`
                        }}
                    >
                        <svg
                            width={canvasSize.width}
                            height={canvasSize.height}
                            className="absolute left-0 top-0 pointer-events-none"
                        >
                            <defs>
                                <marker
                                    id="qa-workflow-arrow"
                                    markerWidth="7"
                                    markerHeight="7"
                                    refX="6"
                                    refY="3.5"
                                    orient="auto"
                                >
                                    <polygon points="0 0, 7 3.5, 0 7" fill="#9ca3af" />
                                </marker>
                            </defs>
                            {flattenedNodes.map((node, index) => {
                                if (index === flattenedNodes.length - 1) return null;
                                const nextNode = flattenedNodes[index + 1];
                                const start = nodePositions[node.nodeId];
                                const end = nodePositions[nextNode.nodeId];
                                if (!start || !end) return null;
                                const startX = start.x + NODE_WIDTH;
                                const startY = start.y + NODE_HEIGHT / 2;
                                const endX = end.x;
                                const endY = end.y + NODE_HEIGHT / 2;
                                const controlOffset = Math.max(40, Math.abs(endX - startX) / 2);
                                return (
                                    <path
                                        key={`edge-${node.nodeId}-${nextNode.nodeId}`}
                                        d={`M ${startX} ${startY} C ${startX + controlOffset} ${startY}, ${endX - controlOffset} ${endY}, ${endX} ${endY}`}
                                        stroke="#9ca3af"
                                        strokeWidth="1.5"
                                        fill="none"
                                        markerEnd="url(#qa-workflow-arrow)"
                                    />
                                );
                            })}
                        </svg>
                        {flattenedNodes.map((node) => {
                            const position = nodePositions[node.nodeId] || { x: 0, y: 0 };
                            const actionType = resolveRecordedStepActionType(node.recordedStep);
                            const theme = actionTypeTheme(actionType);
                            const stepTheme = resolveStepAnnotationTheme(node.stepIndex);
                            const HeaderIcon = theme.Icon;
                            return (
                                <div
                                    key={node.nodeId}
                                    className="absolute rounded-xl border border-gray-300 bg-white shadow-sm px-3 py-2.5"
                                    // eslint-disable-next-line no-restricted-syntax
                                    style={{
                                        width: NODE_WIDTH,
                                        minHeight: NODE_HEIGHT,
                                        transform: `translate(${position.x}px, ${position.y}px)`
                                    }}
                                    onPointerDown={(event) => {
                                        if (event.button !== 0) return;
                                        event.stopPropagation();
                                        setInteraction({
                                            mode: 'drag-node',
                                            pointerStart: { x: event.clientX, y: event.clientY },
                                            nodeId: node.nodeId,
                                            nodeStart: position
                                        });
                                    }}
                                >
                                    <div className="absolute -left-1.5 top-1/2 -translate-y-1/2 h-3 w-3 rounded-full border border-gray-300 bg-white" />
                                    <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 rounded-full border border-gray-300 bg-white" />
                                    <div className={`-mx-2 -mt-1.5 mb-1 px-2 py-1 rounded-t-md border-b text-[10px] font-semibold uppercase tracking-wide flex items-center gap-1 ${theme.headerClass}`}>
                                        <HeaderIcon size={11} />
                                        <span>{theme.label}</span>
                                        <span className="ml-auto">Step {node.recordedStep.stepOrder || node.recordedStepIndex + 1}</span>
                                    </div>
                                    <div className="mb-1.5 space-y-1">
                                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${stepTheme}`}>
                                            Test Case Step {node.stepNumber}
                                        </span>
                                        <div className="text-[10px] text-gray-600 break-words line-clamp-2">
                                            {node.testStepTitle}
                                        </div>
                                    </div>
                                    <div className="text-[10px] text-gray-500 mb-1">
                                        Case Step {node.stepNumber} · {shortRecordingId(node.recordingId)} {node.isActiveRecording ? '• Active' : ''}
                                    </div>
                                    <div className="text-xs text-gray-700 break-words whitespace-pre-wrap line-clamp-4">
                                        {toPlainText(node.recordedStep.stepDescription) || '-'}
                                    </div>
                                    {node.recordedStep.pageUrl ? (
                                        <div className="text-[10px] text-gray-500 break-all mt-1 line-clamp-2">
                                            {node.recordedStep.pageUrl}
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
            <div className="text-[11px] text-gray-500">
                Tip: Pinch on touchpad to zoom the canvas, drag blank area to pan, and drag nodes to re-layout.
            </div>
        </div>
    );
};

export default TestCaseWorkflowFlow;

