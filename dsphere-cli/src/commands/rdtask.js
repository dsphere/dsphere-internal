import {
    cmdRdtaskList,
    cmdRdtaskCreate,
    cmdRdtaskClaim,
    cmdRdtaskMove,
    cmdRdtaskDelete,
    cmdRdtaskUpdate,
    cmdRdtaskPrompt,
    cmdRdtaskCursor
} from './commandHandlers.js';

export const rdtaskCommandEntries = [
    { name: 'rdtask:list', aliases: ['rdtask:ls'], group: 'RDTASK', summary: 'List tasks from local queue.', handler: (ctx) => cmdRdtaskList(ctx) },
    { name: 'rdtask:create', aliases: ['rdtask:new'], group: 'RDTASK', summary: 'Create queue task by task id.', handler: (ctx) => cmdRdtaskCreate(ctx) },
    { name: 'rdtask:claim', aliases: ['rdtask:start'], group: 'RDTASK', summary: 'Claim first queued task.', handler: (ctx) => cmdRdtaskClaim(ctx) },
    { name: 'rdtask:move', aliases: [], group: 'RDTASK', summary: 'Move task to target status.', handler: (ctx) => cmdRdtaskMove(ctx) },
    { name: 'rdtask:delete', aliases: ['rdtask:rm'], group: 'RDTASK', summary: 'Delete task from queue.', handler: (ctx) => cmdRdtaskDelete(ctx) },
    { name: 'rdtask:update', aliases: [], group: 'RDTASK', summary: 'Update task fields.', handler: (ctx) => cmdRdtaskUpdate(ctx) },
    { name: 'rdtask:prompt', aliases: [], group: 'RDTASK', summary: 'Generate coding prompt for task.', handler: (ctx) => cmdRdtaskPrompt(ctx) },
    { name: 'rdtask:cursor', aliases: ['rdtask:start:cursor'], group: 'RDTASK', summary: 'Launch cursor from claimed task.', handler: (ctx) => cmdRdtaskCursor(ctx) }
];
