import React, { useState } from 'react';
import { Eye, ExternalLink, Loader2, Trash2, Undo2 } from 'lucide-react';
import { BrowserWorkflowRecordingDetail, QATestStepAssertionBundle, QATestStepWorkflowRouteStepOverride } from '../../../types';
import {
    extractWorkflowStepFilterParams,
    normalizeStepWorkflowAssertionBundle,
    resolveWorkflowStepAssertions,
    resolveWorkflowStepCompiledDom,
    resolveWorkflowStepNetworkFingerprints,
    resolveWorkflowStepSelectorData,
    toPrettyJson,
    WorkflowStepCardTab
} from './workflowUtils';

type WorkflowStepTimelineProps = {
    workflowDetailLoading: boolean;
    workflowDetail: BrowserWorkflowRecordingDetail | null;
    workflowStepCardTabByKey: Record<string, WorkflowStepCardTab>;
    setWorkflowStepCardTabByKey: React.Dispatch<React.SetStateAction<Record<string, WorkflowStepCardTab>>>;
    resolveWorkflowStepAssertionOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number
    ) => QATestStepAssertionBundle | undefined;
    upsertWorkflowStepAssertionOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number,
        assertions: QATestStepAssertionBundle | undefined
    ) => void;
    activeWorkflowOverrideMap: Record<string, string | number | boolean>;
    upsertWorkflowFilterParamOverride: (paramId: string, value: string | number | boolean | null) => void;
    resolveWorkflowStepRouteOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number
    ) => QATestStepWorkflowRouteStepOverride | undefined;
    upsertWorkflowStepRouteOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number,
        patch: { description?: string; deleted?: boolean }
    ) => void;
    screenshotSrc: (ossKey?: string | null) => string;
    openImagePreview: (url: string, alt: string) => void;
};

const STEP_CARD_TABS: WorkflowStepCardTab[] = ['overview', 'parameters', 'description', 'network', 'assertions', 'dom', 'payload', 'selector'];

const WorkflowStepTimeline: React.FC<WorkflowStepTimelineProps> = ({
    workflowDetailLoading,
    workflowDetail,
    workflowStepCardTabByKey,
    setWorkflowStepCardTabByKey,
    resolveWorkflowStepAssertionOverride,
    upsertWorkflowStepAssertionOverride,
    activeWorkflowOverrideMap,
    upsertWorkflowFilterParamOverride,
    resolveWorkflowStepRouteOverride,
    upsertWorkflowStepRouteOverride,
    screenshotSrc,
    openImagePreview
}) => {
    const [assertionInputByStepCardKey, setAssertionInputByStepCardKey] = useState<Record<string, string>>({});
    const [assertionInputErrorByStepCardKey, setAssertionInputErrorByStepCardKey] = useState<Record<string, string>>({});
    const [descriptionInputByStepCardKey, setDescriptionInputByStepCardKey] = useState<Record<string, string>>({});

    const applyStepAssertionInput = (
        stepCardKey: string,
        step: BrowserWorkflowRecordingDetail['steps'][number],
        index: number,
        rawText: string
    ) => {
        const text = String(rawText || '').trim();
        if (!text) {
            setAssertionInputErrorByStepCardKey((prev) => ({ ...prev, [stepCardKey]: '' }));
            upsertWorkflowStepAssertionOverride(step, index, undefined);
            return;
        }
        try {
            const parsed = JSON.parse(text);
            const normalized = normalizeStepWorkflowAssertionBundle(parsed);
            if (!normalized) {
                setAssertionInputErrorByStepCardKey((prev) => ({
                    ...prev,
                    [stepCardKey]: 'Assertion JSON must include a valid assertions array.'
                }));
                return;
            }
            const recordedDefaults = resolveWorkflowStepAssertions(step);
            if (toPrettyJson(normalized) === toPrettyJson(recordedDefaults)) {
                setAssertionInputErrorByStepCardKey((prev) => ({ ...prev, [stepCardKey]: '' }));
                upsertWorkflowStepAssertionOverride(step, index, undefined);
                return;
            }
            setAssertionInputErrorByStepCardKey((prev) => ({ ...prev, [stepCardKey]: '' }));
            upsertWorkflowStepAssertionOverride(step, index, normalized);
        } catch {
            setAssertionInputErrorByStepCardKey((prev) => ({
                ...prev,
                [stepCardKey]: 'Invalid JSON.'
            }));
        }
    };

    if (workflowDetailLoading) {
        return (
            <div className="text-sm text-gray-500 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin" />
                Loading workflow detail...
            </div>
        );
    }

    if (!workflowDetail) {
        return (
            <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                Select a linked recording to preview recorded steps.
            </div>
        );
    }

    return (
        <div className="space-y-0">
            {(workflowDetail.steps || []).map((step, index) => {
                const src = screenshotSrc(step.screenshotOssKey);
                const isLast = index === workflowDetail.steps.length - 1;
                const stepCardKey = `${step.id || 'step'}-${index}`;
                const activeStepCardTab = workflowStepCardTabByKey[stepCardKey] || 'overview';
                const networkFingerprints = resolveWorkflowStepNetworkFingerprints(step);
                const compiledDom = resolveWorkflowStepCompiledDom(step);
                const payloadPreview = toPrettyJson(step.payload);
                const selectorData = resolveWorkflowStepSelectorData(step);
                const stepParams = extractWorkflowStepFilterParams(step);
                const stepDefaultAssertions = resolveWorkflowStepAssertions(step);
                const stepOverrideAssertions = resolveWorkflowStepAssertionOverride(step, index);
                const stepAssertionsForEditor = stepOverrideAssertions || stepDefaultAssertions;
                const assertionInputValue = assertionInputByStepCardKey[stepCardKey]
                    ?? toPrettyJson(stepAssertionsForEditor || { assertionsVersion: 1, assertions: [] });
                const assertionError = assertionInputErrorByStepCardKey[stepCardKey] || '';
                const routeStepOverride = resolveWorkflowStepRouteOverride(step, index);
                const isDeleted = routeStepOverride?.deleted === true;
                const descriptionInput = descriptionInputByStepCardKey[stepCardKey]
                    ?? String(routeStepOverride?.description || step.stepDescription || '');
                return (
                    <div key={`${step.id}-${index}`} className="flex gap-3 pb-6 last:pb-0">
                        <div className="flex flex-col items-center w-8 shrink-0">
                            <div className="w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-semibold flex items-center justify-center mt-0.5">
                                {index + 1}
                            </div>
                            {!isLast ? <div className="w-px flex-1 bg-gray-200 mt-1.5" /> : null}
                        </div>
                        <div className="flex-1 min-w-0 bg-white border border-gray-200 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between gap-3">
                                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-gray-100">
                                    {STEP_CARD_TABS.map((tab) => (
                                        <button
                                            key={tab}
                                            type="button"
                                            onClick={() => setWorkflowStepCardTabByKey((prev) => ({ ...prev, [stepCardKey]: tab }))}
                                            className={`px-2 py-1 text-xs rounded-md capitalize transition-colors ${activeStepCardTab === tab ? 'bg-white text-blue-700 border border-blue-200' : 'text-gray-600 hover:text-gray-800'}`}
                                        >
                                            {tab}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {activeStepCardTab === 'overview' ? (
                                <div className="space-y-2">
                                    {isDeleted ? (
                                        <div className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-700">
                                            Excluded From Replay
                                        </div>
                                    ) : null}
                                    <div className="text-sm text-gray-800 whitespace-pre-wrap break-words">{step.stepDescription || '-'}</div>
                                    <a href={step.pageUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 break-all">
                                        <ExternalLink size={12} />
                                        {step.pageUrl}
                                    </a>
                                    {src ? (
                                        <div className="pt-1">
                                            <button
                                                type="button"
                                                onClick={() => openImagePreview(src, `Workflow Screenshot ${index + 1}`)}
                                                className="group relative block w-full rounded-lg border border-gray-200 overflow-hidden bg-gray-50 text-left"
                                            >
                                                <img src={src} alt={`Workflow Screenshot ${index + 1}`} className="w-full max-h-48 object-cover" loading="lazy" />
                                                <span className="absolute inset-0 hidden group-hover:flex items-center justify-center bg-black/35">
                                                    <span className="inline-flex items-center gap-1 bg-white text-gray-800 text-xs px-2 py-1 rounded-full">
                                                        <Eye size={12} />
                                                        Preview
                                                    </span>
                                                </span>
                                            </button>
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                            {activeStepCardTab === 'network' ? (
                                networkFingerprints.length > 0 ? (
                                    <div className="space-y-2">
                                        {networkFingerprints.map((item, fingerprintIndex) => (
                                            <pre key={`${stepCardKey}-network-${fingerprintIndex}`} className="text-[11px] leading-relaxed bg-gray-50 border border-gray-200 rounded-lg p-2.5 overflow-auto max-h-52 whitespace-pre-wrap break-words">{toPrettyJson(item)}</pre>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                        No network fingerprint captured for this step.
                                    </div>
                                )
                            ) : null}
                            {activeStepCardTab === 'parameters' ? (
                                stepParams.length > 0 ? (
                                    <div className="space-y-2">
                                        {stepParams.map((param) => {
                                            const overrideValue = activeWorkflowOverrideMap[param.id];
                                            const hasOverride = overrideValue !== undefined && overrideValue !== null && String(overrideValue).trim() !== '';
                                            return (
                                                <div key={`${stepCardKey}-param-${param.id}`} className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 space-y-2">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="text-xs font-semibold text-gray-700 truncate">{param.name || param.id}</div>
                                                        {hasOverride ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => upsertWorkflowFilterParamOverride(param.id, null)}
                                                                className="text-[10px] px-2 py-0.5 rounded border border-gray-300 text-gray-600 hover:bg-white"
                                                            >
                                                                Clear
                                                            </button>
                                                        ) : null}
                                                    </div>
                                                    {param.kind === 'toggle' ? (
                                                        <select
                                                            value={overrideValue === true ? 'true' : overrideValue === false ? 'false' : ''}
                                                            onChange={(e) => {
                                                                const v = String(e.target.value || '').trim();
                                                                if (!v) {
                                                                    upsertWorkflowFilterParamOverride(param.id, null);
                                                                    return;
                                                                }
                                                                upsertWorkflowFilterParamOverride(param.id, v === 'true');
                                                            }}
                                                            className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                        >
                                                            <option value="">Use Recorded Default</option>
                                                            <option value="true">True</option>
                                                            <option value="false">False</option>
                                                        </select>
                                                    ) : (
                                                        <input
                                                            type="text"
                                                            value={overrideValue == null ? '' : String(overrideValue)}
                                                            onChange={(e) => upsertWorkflowFilterParamOverride(param.id, e.target.value)}
                                                            placeholder={String(param.defaultValue || '') || 'Enter replacement value'}
                                                            className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                        />
                                                    )}
                                                    <div className="text-[10px] text-gray-500">
                                                        Default: {param.kind === 'toggle'
                                                            ? (param.defaultBool == null ? '-' : String(param.defaultBool))
                                                            : (param.defaultValue || '-')}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                        No filter parameters detected for this step.
                                    </div>
                                )
                            ) : null}
                            {activeStepCardTab === 'description' ? (
                                <div className="space-y-2">
                                    <textarea
                                        value={descriptionInput}
                                        onChange={(e) => {
                                            const next = e.target.value;
                                            setDescriptionInputByStepCardKey((prev) => ({ ...prev, [stepCardKey]: next }));
                                        }}
                                        onBlur={(e) => {
                                            upsertWorkflowStepRouteOverride(step, index, {
                                                description: String(e.target.value || '').trim(),
                                                deleted: isDeleted
                                            });
                                        }}
                                        className="w-full min-h-[130px] px-2.5 py-2 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        placeholder="Set custom description for this recorded step."
                                    />
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="text-xs text-gray-500">
                                            This description is used for replay expectation text.
                                        </div>
                                        {isDeleted ? (
                                            <button
                                                type="button"
                                                onClick={() => upsertWorkflowStepRouteOverride(step, index, { description: descriptionInput, deleted: false })}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs"
                                            >
                                                <Undo2 size={12} />
                                                Restore Step
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => upsertWorkflowStepRouteOverride(step, index, { description: descriptionInput, deleted: true })}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 text-xs"
                                            >
                                                <Trash2 size={12} />
                                                Delete Step
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ) : null}
                            {activeStepCardTab === 'dom' ? (
                                compiledDom ? (
                                    <pre className="text-[11px] leading-relaxed bg-gray-50 border border-gray-200 rounded-lg p-2.5 overflow-auto max-h-64 whitespace-pre-wrap break-words">{compiledDom}</pre>
                                ) : (
                                    <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                        No compiled markdown dom captured for this step.
                                    </div>
                                )
                            ) : null}
                            {activeStepCardTab === 'assertions' ? (
                                <div className="space-y-2">
                                    <textarea
                                        value={assertionInputValue}
                                        onChange={(e) => {
                                            const next = e.target.value;
                                            setAssertionInputByStepCardKey((prev) => ({ ...prev, [stepCardKey]: next }));
                                        }}
                                        onBlur={(e) => applyStepAssertionInput(stepCardKey, step, index, e.target.value)}
                                        className="w-full min-h-[170px] px-2.5 py-2 text-xs font-mono border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        placeholder='{"assertionsVersion":1,"assertions":[{"id":"url-target","type":"url","operator":"includes","expected":"/customers","required":true}]}'
                                    />
                                    {assertionError ? (
                                        <div className="text-xs text-red-600">{assertionError}</div>
                                    ) : (
                                        <div className="text-xs text-gray-500">
                                            Edit assertion JSON for this workflow step only. Leave empty to use recorded defaults.
                                        </div>
                                    )}
                                </div>
                            ) : null}
                            {activeStepCardTab === 'payload' ? (
                                payloadPreview ? (
                                    <pre className="text-[11px] leading-relaxed bg-gray-50 border border-gray-200 rounded-lg p-2.5 overflow-auto max-h-64 whitespace-pre-wrap break-words">{payloadPreview}</pre>
                                ) : (
                                    <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                        No payload captured for this step.
                                    </div>
                                )
                            ) : null}
                            {activeStepCardTab === 'selector' ? (
                                (selectorData.primarySelector || selectorData.locator || selectorData.selectorHints.length > 0 || selectorData.selectorFragments.length > 0) ? (
                                    <div className="space-y-2">
                                        {selectorData.actionType ? (
                                            <div className="text-xs text-gray-600">
                                                Action: <span className="font-semibold text-gray-800">{selectorData.actionType}</span>
                                            </div>
                                        ) : null}
                                        {selectorData.primarySelector ? (
                                            <div className="space-y-1">
                                                <div className="text-xs font-semibold text-gray-500 uppercase">Primary Selector</div>
                                                <pre className="text-[11px] leading-relaxed bg-gray-50 border border-gray-200 rounded-lg p-2.5 overflow-auto max-h-40 whitespace-pre-wrap break-words">{selectorData.primarySelector}</pre>
                                            </div>
                                        ) : null}
                                        {selectorData.selectorHints.length > 0 ? (
                                            <div className="space-y-1">
                                                <div className="text-xs font-semibold text-gray-500 uppercase">Selector Hints</div>
                                                <pre className="text-[11px] leading-relaxed bg-gray-50 border border-gray-200 rounded-lg p-2.5 overflow-auto max-h-40 whitespace-pre-wrap break-words">{toPrettyJson(selectorData.selectorHints)}</pre>
                                            </div>
                                        ) : null}
                                        {selectorData.selectorFragments.length > 0 ? (
                                            <div className="space-y-1">
                                                <div className="text-xs font-semibold text-gray-500 uppercase">Selector Fragments</div>
                                                <pre className="text-[11px] leading-relaxed bg-gray-50 border border-gray-200 rounded-lg p-2.5 overflow-auto max-h-40 whitespace-pre-wrap break-words">{toPrettyJson(selectorData.selectorFragments)}</pre>
                                            </div>
                                        ) : null}
                                        {selectorData.locator ? (
                                            <div className="space-y-1">
                                                <div className="text-xs font-semibold text-gray-500 uppercase">Locator</div>
                                                <pre className="text-[11px] leading-relaxed bg-gray-50 border border-gray-200 rounded-lg p-2.5 overflow-auto max-h-52 whitespace-pre-wrap break-words">{toPrettyJson(selectorData.locator)}</pre>
                                            </div>
                                        ) : null}
                                    </div>
                                ) : (
                                    <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                        No selector metadata captured for this step.
                                    </div>
                                )
                            ) : null}
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default WorkflowStepTimeline;

