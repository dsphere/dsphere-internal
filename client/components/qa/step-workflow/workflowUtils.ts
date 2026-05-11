import {
    BrowserWorkflowRecordingDetail,
    QATestCase,
    QATestStepAssertionBundle,
    QATestStepAssertionRule,
    QATestStepWorkflowAssertionOverrideByStep,
    QATestStepWorkflowRouteStepOverride,
    QATestStepWorkflowFilterParamOverride,
    QATestStepWorkflowRecordingRef
} from '../../../types';

export type WorkflowFilterParamKind = 'text_input' | 'select_option' | 'toggle';

export type WorkflowFilterParam = {
    id: string;
    kind: WorkflowFilterParamKind;
    name: string;
    defaultValue?: string;
    defaultBool?: boolean;
    paramIndex: number;
    stepOrder: number;
    stepDescription: string;
};

export type WorkflowStepCardTab = 'overview' | 'network' | 'parameters' | 'description' | 'dom' | 'payload' | 'selector' | 'assertions';

export type WorkflowRecordingSelectOption = {
    id: string;
    taskDescription: string;
    linked: boolean;
    recordedAt?: string;
};

const asObject = (value: unknown): Record<string, unknown> | null =>
    value && typeof value === 'object' ? (value as Record<string, unknown>) : null;

export const toPrettyJson = (value: unknown) => {
    if (value == null) return '';
    try {
        return JSON.stringify(value, null, 2);
    } catch {
        return String(value);
    }
};

export const normalizeStepWorkflowRecordings = (value: unknown): QATestStepWorkflowRecordingRef[] => {
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => {
            const recordingId = String((item as any)?.recordingId || '').trim();
            if (!recordingId) return null;
            return {
                recordingId,
                taskDescription: String((item as any)?.taskDescription || '').trim(),
                recordedAt: String((item as any)?.recordedAt || '').trim(),
                linkedAt: String((item as any)?.linkedAt || '').trim()
            } as QATestStepWorkflowRecordingRef;
        })
        .filter(Boolean) as QATestStepWorkflowRecordingRef[];
};

export const normalizeStepWorkflowFilterParamOverrides = (value: unknown): QATestStepWorkflowFilterParamOverride[] => {
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => {
            const recordingId = String((item as any)?.recordingId || '').trim();
            const paramId = String((item as any)?.paramId || '').trim();
            if (!recordingId || !paramId) return null;
            const rawValue = (item as any)?.value;
            let valueNormalized: string | number | boolean | null = null;
            if (typeof rawValue === 'boolean') valueNormalized = rawValue;
            else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) valueNormalized = rawValue;
            else {
                const str = String(rawValue == null ? '' : rawValue).trim();
                valueNormalized = str ? str : null;
            }
            if (valueNormalized == null) return null;
            return {
                recordingId,
                paramId,
                value: valueNormalized,
                updatedAt: String((item as any)?.updatedAt || '').trim()
            } as QATestStepWorkflowFilterParamOverride;
        })
        .filter(Boolean) as QATestStepWorkflowFilterParamOverride[];
};

export const normalizeStepWorkflowAssertionBundle = (value: unknown): QATestStepAssertionBundle | undefined => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const rawBundle = value as Record<string, unknown>;
    const rawAssertions = Array.isArray(rawBundle.assertions) ? rawBundle.assertions : [];
    const assertions: QATestStepAssertionRule[] = rawAssertions
        .map((raw) => {
            if (!raw || typeof raw !== 'object') return null;
            const item = raw as Record<string, unknown>;
            const id = String(item.id || '').trim().slice(0, 80);
            const typeRaw = String(item.type || '').trim();
            if (!id || !['url', 'title', 'networkFingerprint', 'domText', 'database'].includes(typeRaw)) return null;
            const operatorRaw = String(item.operator || '').trim();
            const operator = ['equals', 'includes', 'regex', 'gte'].includes(operatorRaw)
                ? operatorRaw as QATestStepAssertionRule['operator']
                : undefined;
            const expectedRaw = item.expected;
            let expected: string | number | undefined = undefined;
            if (typeof expectedRaw === 'number' && Number.isFinite(expectedRaw)) expected = expectedRaw;
            else if (expectedRaw != null) {
                const text = String(expectedRaw).trim().slice(0, 500);
                if (text) expected = text;
            }
            const timeoutMs = Number.isFinite(Number(item.timeoutMs))
                ? Math.max(0, Math.min(120000, Math.floor(Number(item.timeoutMs))))
                : undefined;
            const selector = String(item.selector || '').trim().slice(0, 240) || undefined;
            const method = String(item.method || '').trim().toUpperCase().slice(0, 12) || undefined;
            const urlPattern = String(item.urlPattern || '').trim().slice(0, 240) || undefined;
            const statusClassRaw = String(item.statusClass || '').trim().toLowerCase();
            const statusClass = ['1xx', '2xx', '3xx', '4xx', '5xx'].includes(statusClassRaw)
                ? statusClassRaw as QATestStepAssertionRule['statusClass']
                : undefined;
            const minCount = Number.isFinite(Number(item.minCount))
                ? Math.max(1, Math.min(10, Math.floor(Number(item.minCount))))
                : undefined;
            const dbTypeRaw = String(item.dbType || '').trim().toLowerCase();
            const dbType = ['mysql', 'postgres', 'mssql', 'sqlite'].includes(dbTypeRaw)
                ? dbTypeRaw as QATestStepAssertionRule['dbType']
                : undefined;
            const databaseLink = String(item.databaseLink || '').trim().slice(0, 1024) || undefined;
            const dbCredentialRef = String(item.dbCredentialRef || '').trim().slice(0, 200) || undefined;
            const query = String(item.query || '').trim().slice(0, 4000) || undefined;
            const resultModeRaw = String(item.resultMode || '').trim();
            const resultMode = ['rowCount', 'scalar', 'exists'].includes(resultModeRaw)
                ? resultModeRaw as QATestStepAssertionRule['resultMode']
                : undefined;
            const resultPath = String(item.resultPath || '').trim().slice(0, 120) || undefined;
            const dbCredentialRaw = item.dbCredential;
            const dbCredential = dbCredentialRaw && typeof dbCredentialRaw === 'object' && !Array.isArray(dbCredentialRaw)
                ? {
                    username: String((dbCredentialRaw as Record<string, unknown>).username || '').trim().slice(0, 120) || undefined,
                    password: String((dbCredentialRaw as Record<string, unknown>).password || '').trim().slice(0, 240) || undefined
                }
                : undefined;
            return {
                id,
                type: typeRaw as QATestStepAssertionRule['type'],
                ...(operator ? { operator } : {}),
                ...(expected !== undefined ? { expected } : {}),
                ...(typeof item.required === 'boolean' ? { required: item.required } : {}),
                ...(timeoutMs !== undefined ? { timeoutMs } : {}),
                ...(selector ? { selector } : {}),
                ...(method ? { method } : {}),
                ...(urlPattern ? { urlPattern } : {}),
                ...(statusClass ? { statusClass } : {}),
                ...(minCount !== undefined ? { minCount } : {}),
                ...(dbType ? { dbType } : {}),
                ...(databaseLink ? { databaseLink } : {}),
                ...(dbCredentialRef ? { dbCredentialRef } : {}),
                ...(query ? { query } : {}),
                ...(resultMode ? { resultMode } : {}),
                ...(resultPath ? { resultPath } : {}),
                ...(dbCredential && (dbCredential.username || dbCredential.password) ? { dbCredential } : {})
            };
        })
        .filter(Boolean) as QATestStepAssertionRule[];
    if (assertions.length <= 0) return undefined;
    return {
        assertionsVersion: 1,
        assertions: assertions.slice(0, 80)
    };
};

export const extractWorkflowFilterParams = (detail: BrowserWorkflowRecordingDetail | null): WorkflowFilterParam[] => {
    if (!detail || !Array.isArray(detail.steps)) return [];
    const rows: WorkflowFilterParam[] = [];
    const seen = new Set<string>();
    detail.steps.forEach((step, stepIndex) => {
        const payload = step?.payload && typeof step.payload === 'object'
            ? step.payload as Record<string, unknown>
            : null;
        const navigatorReplay = payload?.navigatorReplay && typeof payload.navigatorReplay === 'object'
            ? payload.navigatorReplay as Record<string, unknown>
            : null;
        const routeStep = navigatorReplay?.routeStep && typeof navigatorReplay.routeStep === 'object'
            ? navigatorReplay.routeStep as Record<string, unknown>
            : null;
        const paramsRaw = Array.isArray(routeStep?.filterParams)
            ? routeStep?.filterParams as unknown[]
            : [];
        paramsRaw.forEach((rawParam, paramIndex) => {
            if (!rawParam || typeof rawParam !== 'object') return;
            const item = rawParam as Record<string, unknown>;
            const id = String(item.id || '').trim();
            if (!id || seen.has(id)) return;
            seen.add(id);
            const kindRaw = String(item.kind || '').trim().toLowerCase();
            const kind: WorkflowFilterParamKind =
                kindRaw === 'select_option' || kindRaw === 'toggle' || kindRaw === 'text_input'
                    ? kindRaw
                    : 'text_input';
            const name = String(item.name || '').trim()
                || (kind === 'toggle' ? 'Toggle Value' : kind === 'select_option' ? 'Selected Option' : 'Input Value');
            const defaultValue = String(item.defaultValue || '').trim();
            const defaultBool = typeof item.defaultBool === 'boolean' ? item.defaultBool : undefined;
            rows.push({
                id,
                kind,
                name,
                ...(defaultValue ? { defaultValue } : {}),
                ...(defaultBool !== undefined ? { defaultBool } : {}),
                paramIndex: Number.isFinite(Number(item.paramIndex)) ? Number(item.paramIndex) : paramIndex,
                stepOrder: stepIndex + 1,
                stepDescription: String(step.stepDescription || '').trim()
            });
        });
    });
    return rows;
};

export const buildReplayFilterParamOverridesMap = (
    step: Partial<NonNullable<QATestCase['testSteps']>[number]> | undefined,
    recordingId: string
) => {
    const targetRecordingId = String(recordingId || '').trim();
    if (!targetRecordingId) return {};
    const map: Record<string, string | number | boolean> = {};
    const rows = normalizeStepWorkflowFilterParamOverrides(step?.workflowFilterParamOverrides);
    rows.forEach((entry) => {
        if (String(entry.recordingId || '').trim() !== targetRecordingId) return;
        const key = String(entry.paramId || '').trim();
        if (!key) return;
        const value = entry.value;
        if (typeof value === 'boolean') map[key] = value;
        else if (typeof value === 'number' && Number.isFinite(value)) map[key] = value;
        else {
            const str = String(value == null ? '' : value).trim();
            if (!str) return;
            map[key] = str;
        }
    });
    return map;
};

export const mergeReplayAssertions = (
    recordingDefaults?: QATestStepAssertionBundle,
    stepOverrides?: QATestStepAssertionBundle
): QATestStepAssertionBundle | undefined => {
    const base = normalizeStepWorkflowAssertionBundle(recordingDefaults)?.assertions || [];
    const overrides = normalizeStepWorkflowAssertionBundle(stepOverrides)?.assertions || [];
    if (base.length <= 0 && overrides.length <= 0) return undefined;
    const merged = new Map<string, QATestStepAssertionRule>();
    base.forEach((rule) => merged.set(rule.id, rule));
    overrides.forEach((rule) => merged.set(rule.id, rule));
    return {
        assertionsVersion: 1,
        assertions: Array.from(merged.values())
    };
};

export const normalizeStepWorkflowAssertionOverridesByStep = (
    value: unknown
): QATestStepWorkflowAssertionOverrideByStep[] => {
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const row = item as Record<string, unknown>;
            const recordingId = String(row.recordingId || '').trim();
            if (!recordingId) return null;
            const stepId = String(row.stepId || '').trim() || undefined;
            const stepOrderRaw = row.stepOrder;
            const stepOrder = Number.isFinite(Number(stepOrderRaw))
                ? Math.max(1, Math.floor(Number(stepOrderRaw)))
                : undefined;
            const assertions = normalizeStepWorkflowAssertionBundle(row.assertions);
            if (!assertions) return null;
            return {
                recordingId,
                ...(stepId ? { stepId } : {}),
                ...(stepOrder != null ? { stepOrder } : {}),
                assertions,
                updatedAt: String(row.updatedAt || '').trim() || undefined
            } as QATestStepWorkflowAssertionOverrideByStep;
        })
        .filter(Boolean) as QATestStepWorkflowAssertionOverrideByStep[];
};

export const normalizeStepWorkflowRouteStepOverrides = (
    value: unknown
): QATestStepWorkflowRouteStepOverride[] => {
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const row = item as Record<string, unknown>;
            const recordingId = String(row.recordingId || '').trim();
            if (!recordingId) return null;
            const stepId = String(row.stepId || '').trim() || undefined;
            const stepOrder = Number.isFinite(Number(row.stepOrder))
                ? Math.max(1, Math.floor(Number(row.stepOrder)))
                : undefined;
            const description = String(row.description || '').trim().slice(0, 500) || undefined;
            const deleted = row.deleted === true;
            if (!description && !deleted) return null;
            return {
                recordingId,
                ...(stepId ? { stepId } : {}),
                ...(stepOrder != null ? { stepOrder } : {}),
                ...(description ? { description } : {}),
                ...(deleted ? { deleted: true } : {}),
                updatedAt: String(row.updatedAt || '').trim() || undefined
            } as QATestStepWorkflowRouteStepOverride;
        })
        .filter(Boolean) as QATestStepWorkflowRouteStepOverride[];
};

export const resolveWorkflowStepAssertions = (
    step: BrowserWorkflowRecordingDetail['steps'][number]
): QATestStepAssertionBundle | undefined => {
    const payload = asObject(step?.payload);
    const navigatorReplay = asObject(payload?.navigatorReplay);
    const routeStep = asObject(navigatorReplay?.routeStep);
    return normalizeStepWorkflowAssertionBundle({
        assertionsVersion: 1,
        assertions: Array.isArray(routeStep?.assertions)
            ? routeStep.assertions
            : (Array.isArray(payload?.assertions) ? payload.assertions : [])
    });
};

export const extractWorkflowStepFilterParams = (
    step: BrowserWorkflowRecordingDetail['steps'][number]
): WorkflowFilterParam[] => {
    const payload = step?.payload && typeof step.payload === 'object'
        ? step.payload as Record<string, unknown>
        : null;
    const navigatorReplay = payload?.navigatorReplay && typeof payload.navigatorReplay === 'object'
        ? payload.navigatorReplay as Record<string, unknown>
        : null;
    const routeStep = navigatorReplay?.routeStep && typeof navigatorReplay.routeStep === 'object'
        ? navigatorReplay.routeStep as Record<string, unknown>
        : null;
    const paramsRaw = Array.isArray(routeStep?.filterParams)
        ? routeStep?.filterParams as unknown[]
        : [];
    return paramsRaw
        .map((rawParam, paramIndex) => {
            if (!rawParam || typeof rawParam !== 'object') return null;
            const item = rawParam as Record<string, unknown>;
            const id = String(item.id || '').trim();
            if (!id) return null;
            const kindRaw = String(item.kind || '').trim().toLowerCase();
            const kind: WorkflowFilterParamKind =
                kindRaw === 'select_option' || kindRaw === 'toggle' || kindRaw === 'text_input'
                    ? kindRaw
                    : 'text_input';
            const name = String(item.name || '').trim()
                || (kind === 'toggle' ? 'Toggle Value' : kind === 'select_option' ? 'Selected Option' : 'Input Value');
            const defaultValue = String(item.defaultValue || '').trim();
            const defaultBool = typeof item.defaultBool === 'boolean' ? item.defaultBool : undefined;
            return {
                id,
                kind,
                name,
                ...(defaultValue ? { defaultValue } : {}),
                ...(defaultBool !== undefined ? { defaultBool } : {}),
                paramIndex: Number.isFinite(Number(item.paramIndex)) ? Number(item.paramIndex) : paramIndex,
                stepOrder: Number.isFinite(Number(step?.stepOrder)) ? Number(step?.stepOrder) : 0,
                stepDescription: String(step?.stepDescription || '').trim()
            } as WorkflowFilterParam;
        })
        .filter(Boolean) as WorkflowFilterParam[];
};

export const buildReplayAssertionOverridesForStep = (
    step: Partial<NonNullable<QATestCase['testSteps']>[number]>,
    recordingIdRaw: string
): QATestStepAssertionBundle | undefined => {
    const recordingId = String(recordingIdRaw || '').trim();
    const merged = new Map<string, QATestStepAssertionRule>();

    const globalAssertions = normalizeStepWorkflowAssertionBundle(step?.workflowAssertionOverrides)?.assertions || [];
    globalAssertions.forEach((rule) => merged.set(rule.id, rule));

    const byStep = normalizeStepWorkflowAssertionOverridesByStep(step?.workflowAssertionOverridesByStep)
        .filter((entry) => !recordingId || String(entry.recordingId || '').trim() === recordingId);
    byStep.forEach((entry) => {
        const rules = normalizeStepWorkflowAssertionBundle(entry.assertions)?.assertions || [];
        rules.forEach((rule) => merged.set(rule.id, rule));
    });

    if (merged.size <= 0) return undefined;
    return {
        assertionsVersion: 1,
        assertions: Array.from(merged.values())
    };
};

export const buildReplayRouteStepOverridesForStep = (
    step: Partial<NonNullable<QATestCase['testSteps']>[number]>,
    recordingIdRaw: string
) => {
    const recordingId = String(recordingIdRaw || '').trim();
    if (!recordingId) return [];
    return normalizeStepWorkflowRouteStepOverrides(step?.workflowRouteStepOverrides)
        .filter((entry) => String(entry.recordingId || '').trim() === recordingId)
        .map((entry) => ({
            ...(entry.stepId ? { stepId: entry.stepId } : {}),
            ...(entry.stepOrder != null ? { stepOrder: entry.stepOrder } : {}),
            ...(entry.description ? { description: entry.description } : {}),
            ...(entry.deleted ? { deleted: true } : {})
        }))
        .filter((entry) => Boolean(entry.stepId || entry.stepOrder != null));
};

export const resolveActiveWorkflowRecordingId = (step?: Partial<NonNullable<QATestCase['testSteps']>[number]> | null) => {
    const workflowRecordings = normalizeStepWorkflowRecordings(step?.workflowRecordings);
    const activeWorkflowRecordingId = String(step?.activeWorkflowRecordingId || '').trim();
    if (activeWorkflowRecordingId && workflowRecordings.some((item) => item.recordingId === activeWorkflowRecordingId)) {
        return activeWorkflowRecordingId;
    }
    return String(workflowRecordings[0]?.recordingId || '');
};

export const buildQaStepSourceIdentity = (testCaseId: string | undefined, stepNumber: number) => {
    const caseId = String(testCaseId || '').trim();
    const stepNo = Number.isFinite(Number(stepNumber)) ? Math.floor(Number(stepNumber)) : 0;
    if (!caseId || caseId.toLowerCase() === 'new' || stepNo <= 0) return '';
    return `qa-step:${caseId.slice(0, 48)}:${stepNo}`;
};

export const resolveWorkflowStepNetworkFingerprints = (
    step: BrowserWorkflowRecordingDetail['steps'][number]
): Array<Record<string, unknown>> => {
    const payload = asObject(step?.payload);
    const navigatorReplay = asObject(payload?.navigatorReplay);
    const routeStep = asObject(navigatorReplay?.routeStep);
    const rawFingerprints = Array.isArray(routeStep?.networkFingerprints)
        ? routeStep?.networkFingerprints as unknown[]
        : Array.isArray(payload?.networkFingerprints)
            ? payload?.networkFingerprints as unknown[]
            : [];
    return rawFingerprints
        .map((entry) => {
            if (entry && typeof entry === 'object') return entry as Record<string, unknown>;
            const text = String(entry == null ? '' : entry).trim();
            return text ? { value: text } : null;
        })
        .filter(Boolean) as Array<Record<string, unknown>>;
};

export const resolveWorkflowStepCompiledDom = (
    step: BrowserWorkflowRecordingDetail['steps'][number]
) => {
    const payload = asObject(step?.payload);
    const navigatorReplay = asObject(payload?.navigatorReplay);
    const routeStep = asObject(navigatorReplay?.routeStep);
    const pageContext = asObject(payload?.pageContext);
    const pageSnapshot = asObject(payload?.pageSnapshot);
    const candidates = [
        payload?.compiledMarkdown,
        payload?.navCompiledMarkdown,
        payload?.domCompiledMarkdown,
        payload?.compiledDom,
        payload?.markdown,
        routeStep?.compiledMarkdown,
        routeStep?.navCompiledMarkdown,
        routeStep?.domCompiledMarkdown,
        pageContext?.compiledMarkdown,
        pageContext?.navCompiledMarkdown,
        pageSnapshot?.compiledMarkdown
    ];
    for (const value of candidates) {
        const text = String(value == null ? '' : value).trim();
        if (text) return text;
    }
    return '';
};

export const resolveWorkflowStepSelectorData = (
    step: BrowserWorkflowRecordingDetail['steps'][number]
) => {
    const payload = asObject(step?.payload);
    const navigatorReplay = asObject(payload?.navigatorReplay);
    const routeStep = asObject(navigatorReplay?.routeStep);
    const action = asObject(routeStep?.action);
    const actionLocator = asObject(action?.locator);
    const payloadLocator = asObject(payload?.locator);

    const primarySelector = String(
        action?.selector
        || routeStep?.selector
        || payload?.selector
        || ''
    ).trim();
    const actionType = String(
        action?.type
        || routeStep?.category
        || payload?.type
        || ''
    ).trim();

    const selectorHints = Array.from(
        new Set(
            [
                ...(Array.isArray(actionLocator?.selectorHints) ? actionLocator.selectorHints : []),
                ...(Array.isArray(payloadLocator?.selectorHints) ? payloadLocator.selectorHints : [])
            ].map((item) => String(item || '').trim()).filter(Boolean)
        )
    );

    const selectorFragments = Array.from(
        new Set(
            [
                ...(Array.isArray(actionLocator?.selectorFragments) ? actionLocator.selectorFragments : []),
                ...(Array.isArray(payloadLocator?.selectorFragments) ? payloadLocator.selectorFragments : [])
            ].map((item) => String(item || '').trim()).filter(Boolean)
        )
    );

    return {
        actionType,
        primarySelector,
        locator: actionLocator || payloadLocator || null,
        selectorHints,
        selectorFragments
    };
};

