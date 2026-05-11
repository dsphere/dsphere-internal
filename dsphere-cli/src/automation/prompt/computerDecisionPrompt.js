const sanitize = (value) => String(value || '').trim();

export const buildComputerGoalCompletionPromptText = ({ verificationSpec = {} } = {}) => {
    const targetText = verificationSpec.kind === 'calculator_result'
        ? `Target check: calculator screen should show result "${verificationSpec.expected}" for expression "${verificationSpec.expression}".`
        : `Target check: notepad editor should visibly contain text snippet "${verificationSpec.expected}".`;
    return [
        'You are a strict completion verifier for desktop automation.',
        'Evaluate the screenshot and return STRICT JSON only.',
        targetText,
        'If uncertain, return complete=false.',
        'OUTPUT FORMAT (JSON ONLY):',
        '{"complete":boolean,"confidence":number,"evidence":string}',
        'Example: {"complete":true,"confidence":0.93,"evidence":"Calculator display shows 2."}'
    ].join('\n');
};

export const buildComputerGoalCompletionRepairPromptText = ({
    validationErrors = '',
    plannerOutput = ''
} = {}) => [
    'This is internal planner-output normalization for screenshot goal verification.',
    'Return STRICT JSON only.',
    'Schema:',
    '{"complete":boolean,"confidence":number,"evidence":string}',
    `ValidationErrors: ${sanitize(validationErrors)}`,
    `PlannerOutput: ${sanitize(plannerOutput)}`
].join('\n');

export const buildComputerStepPlanPromptText = ({
    taskText = '',
    automationProfile = null,
    history = []
} = {}) => [
    'You are a local computer automation planner.',
    'This is an internal planner call, NOT DSphere CLI command validation.',
    'Do NOT explain command validity or mention unknown/not-recognized DSphere commands.',
    'Return STRICT JSON only (no prose, no markdown).',
    'You are an AI agent controlling a desktop computer.',
    automationProfile ? `AutomationProfile:${JSON.stringify(automationProfile.workflow || automationProfile)}` : '',
    `Goal:${taskText}`,
    'CURRENT STATE:The following screenshot shows the currently active application window.',
    'INSTRUCTIONS:',
    '1. Analyze the screenshot carefully.',
    '2. Determine the next single action needed to progress toward the goal.',
    '3. Do NOT plan multiple steps.',
    '4. Only output the next step.',
    '5. If the task is complete, return "DONE".',
    'AVAILABLE ACTIONS:\n',
    '- click(x, y)',
    '- double_click(x, y)',
    '- right_click(x, y)',
    '- type(text)',
    '- press(key)',
    '- scroll(direction)',
    '- wait(seconds)',
    'RULES:\n',
    '- Always reference visible UI elements in the screenshot.',
    '- Prefer clicking buttons instead of typing commands.',
    '- Avoid unnecessary actions.',
    '- If the UI is loading, choose wait.',
    '- If interactionMode=text_content, prioritize type(text)/press(key).',
    '- If interactionMode=click_through, prioritize click/scroll interactions.',
    '- If appScope=multi_app, mention app-switch intent in summary when changing windows.',
    'OUTPUT FORMAT (JSON ONLY):',
    '{"done":boolean,"summary":string,"nextGoal":string,"action":{"type":"click|double_click|right_click|type|press|scroll|wait|done","x?":number,"y?":number,"text?":string,"key?":string,"direction?":"up|down","seconds?":number}}',
    'Example: {"done":false,"summary":"Click Search button","nextGoal":"Open results list","action":{"type":"click","x":820,"y":146}}',
    'If complete, return: {"done":true,"summary":"Goal complete","nextGoal":"","action":{"type":"done"}}',
    `History: ${JSON.stringify((Array.isArray(history) ? history : []).slice(-6))}`
].join('\n');
