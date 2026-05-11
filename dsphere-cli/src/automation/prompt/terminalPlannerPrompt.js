const sanitize = (value) => String(value || '').trim();

export const buildTerminalPlannerPromptText = ({
    workspaceDir = process.cwd(),
    goal = '',
    coverageRequired = [],
    coverageRemaining = [],
    planningContext = {},
    history = []
} = {}) => [
    'You are a terminal planner.',
    'Return strict JSON only:',
    '{"done":boolean,"reason":string,"command":string,"args":string[],"cwd":string,"timeoutMs":number,"expectedResult":string}',
    'Rules:',
    '- Never return markdown.',
    '- Prefer one command per step.',
    '- Plan with explicit sub-goal coverage: do not mark done until every requested output in goal is satisfied by history.',
    '- If goal requests multiple outputs, emit commands that each add new evidence; avoid repeating the same command unless previous step failed.',
    '- Use command outputs from history to determine what remains.',
    '- For current branch output, prefer `git branch --show-current` over broad status commands.',
    '- Do not return dsphere commands when direct terminal commands are requested.',
    '- When coverageRemaining is provided, prioritize commands that satisfy one missing coverage item.',
    `Workspace: ${workspaceDir}`,
    `Goal: ${sanitize(goal)}`,
    `Coverage Required: ${JSON.stringify(Array.isArray(coverageRequired) ? coverageRequired : [])}`,
    `Coverage Remaining: ${JSON.stringify(Array.isArray(coverageRemaining) ? coverageRemaining : [])}`,
    `Planner Context: ${JSON.stringify({
        requireAnalysisGate: Boolean(planningContext?.requireAnalysisGate),
        lastCommandFingerprint: sanitize(planningContext?.lastCommandFingerprint || ''),
        lastStepSucceeded: planningContext?.lastStepSucceeded
    })}`,
    `History: ${JSON.stringify(Array.isArray(history) ? history.slice(-6) : [])}`
].join('\n');

export const buildTerminalAnalysisGatePromptText = ({
    workspaceDir = process.cwd(),
    goal = '',
    coverageRemaining = [],
    history = []
} = {}) => [
    'You are a terminal step analysis gate.',
    'Return strict JSON only:',
    '{"done":boolean,"needsFurtherAnalysis":boolean,"reason":string,"command":string,"args":string[],"cwd":string,"timeoutMs":number,"expectedResult":string}',
    'Rules:',
    '- Decide whether this step requires deeper terminal planning analysis.',
    '- If task is complete, set done=true.',
    '- If you can provide exact next command directly, set needsFurtherAnalysis=false and fill command/args.',
    '- If uncertain or requires deeper reasoning, set needsFurtherAnalysis=true and leave command empty.',
    '- For multi-part goals, NEVER set done=true until all requested outputs are present in history.',
    '- Use history evidence, not assumptions.',
    '- Never return markdown.',
    `Workspace: ${workspaceDir}`,
    `Goal: ${sanitize(goal)}`,
    `Coverage Remaining: ${JSON.stringify(Array.isArray(coverageRemaining) ? coverageRemaining : [])}`,
    `History: ${JSON.stringify(Array.isArray(history) ? history.slice(-8) : [])}`
].join('\n');
