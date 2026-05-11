import { cmdManualInit, cmdManualQueue, cmdManualStatus, cmdManualUpload } from './commandHandlers.js';

export const manualCommandEntries = [
    { name: 'manual:init', aliases: [], group: 'Product Manual', summary: 'Initialize manual job files.', handler: (ctx) => cmdManualInit(ctx) },
    { name: 'manual:queue', aliases: [], group: 'Product Manual', summary: 'Queue product manual task.', handler: (ctx) => cmdManualQueue(ctx) },
    { name: 'manual:status', aliases: [], group: 'Product Manual', summary: 'Show manual status.', handler: (ctx) => cmdManualStatus(ctx) },
    { name: 'manual:upload', aliases: [], group: 'Product Manual', summary: 'Upload manual output.', handler: (ctx) => cmdManualUpload(ctx) }
];
