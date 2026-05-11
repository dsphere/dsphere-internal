
import { tools as customerTools, handlers as customerHandlers } from './ai_tools/customerTools.js';
import { tools as salesTools, handlers as salesHandlers } from './ai_tools/salesTools.js';
import { tools as ticketTools, handlers as ticketHandlers } from './ai_tools/ticketTools.js';
import { tools as auditTools, handlers as auditHandlers } from './ai_tools/auditTools.js';
import { tools as rdProjectTools, handlers as rdProjectHandlers } from './ai_tools/rdProjectTools.js';
import { tools as recruitmentTools, handlers as recruitmentHandlers } from '../modules/recruitment/recruitment.ai.js';

// Aggregate all tools
export const tools = [
    ...customerTools,
    ...salesTools,
    ...ticketTools,
    ...auditTools,
    ...rdProjectTools,
    ...recruitmentTools
];

// Aggregate all handlers
export const toolHandlers = {
    ...customerHandlers,
    ...salesHandlers,
    ...ticketHandlers,
    ...auditHandlers,
    ...rdProjectHandlers,
    ...recruitmentHandlers
};
