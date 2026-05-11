const normalizeString = (value) => String(value || '').trim();

export const buildBrowserTargetResolverPromptText = ({ goal = '', planSeed = '' } = {}) => [
    'You are a browser target resolver.',
    'Task: Determine the exact first website URL to open for the goal.',
    'Return STRICT JSON only: {"url":"https://..."}',
    'Rules:',
    '- Output one best target URL only.',
    '- Prefer explicit URLs from goal if present.',
    '- If no clear website can be determined, return {"url":"about:blank"}.',
    `Goal: ${goal}`,
    `Context Plan Seed: ${normalizeString(planSeed).slice(0, 1800)}`
].join('\n');

export const buildBrowserPlannerPrefixPromptText = ({ payload }) => [
    'Plan next browser step and return strict JSON only.',
    'You MUST align actions with currentPlanStepInstruction and explain evidence in action.evidence.',
    'You MUST return planSteps as a formatted JSON list with per-step objects: {"stepNumber":number,"stepInstruction":string}.',
    'Do NOT guess selectors blindly. Prefer ref when confident.',
    'If confidence is low, set needObservation=true and return minimal safe actions.',
    'Use memoryHints as soft priors only; never force stale selectors.',
    JSON.stringify(payload, null, 2)
].join('\n');

export const buildBrowserPlannerJsonConversionPromptText = ({ goal = '', planText = '' } = {}) => [
    'Convert this browser plan into STRICT JSON object only.',
    'Required schema: {"done":boolean,"needObservation":boolean,"summary":string,"planSteps":[{"stepNumber":number,"stepInstruction":string}],"actions":[{"actionType":"navigate|click|type|press|wait|goBack|goForward|reload|search|extract|reflectOnly","intent?":"search_input|search_submit|modal_close|result_item|none","url?":string,"query?":string,"selector?":string,"ref?":string,"text?":string,"key?":string,"ms?":number,"kind?":string,"limit?":number,"provider?":"baidu|google|site","evidence?":string,"expected?":string,"confidence?":number}]}',
    'No markdown, no explanation.',
    `Goal: ${goal}`,
    `Plan Text: ${planText}`
].join('\n');
