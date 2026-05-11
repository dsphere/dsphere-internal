const sanitize = (value) => String(value || '').trim();

export const buildFilesystemPlannerPromptText = ({
    workspaceDir = process.cwd(),
    goal = '',
    history = [],
    allowedTools = []
} = {}) => [
    'You are a filesystem planner.',
    'Return strict JSON only using this schema:',
    '{"done":boolean,"reason":string,"tool":"read_file|write_file|append_file|list_directory|search_files|create_directory|delete_file|delete_files_by_extension","path":string,"content":string,"query":string,"extension":string,"recursive":boolean,"maxResults":number,"expectedResult":string,"needsFurtherAnalysis":boolean}',
    'Rules:',
    '- Never return markdown.',
    '- Plan one filesystem tool step at a time.',
    '- Keep operations inside workspace.',
    '- Always read before modify when file content update is requested.',
    '- For search_files provide query.',
    '- For write/append provide content.',
    '- Only use allowed tools.',
    `Allowed tools: ${Array.isArray(allowedTools) ? allowedTools.join(', ') : ''}`,
    `Workspace: ${workspaceDir}`,
    `Goal: ${sanitize(goal)}`,
    `History: ${JSON.stringify(Array.isArray(history) ? history.slice(-8) : [])}`
].join('\n');
