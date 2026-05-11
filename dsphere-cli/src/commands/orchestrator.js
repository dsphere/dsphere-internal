/**
 * orchestrator — command entries for the Task 8 SP2 CLI surface.
 *
 * `dsphere new|finish|export|knowledge|ui` live under the "Orchestrator"
 * group so the help catalog groups them together. Registered via
 * commandRegistry.js alongside the daemon / rdtask / manual entries.
 */

import { newCommandDescriptor } from './modules/orchestrator/newCommand.js';
import { finishCommandDescriptor } from './modules/orchestrator/finishCommand.js';
import { exportCommandDescriptor } from './modules/orchestrator/exportCommand.js';
import { knowledgeCommandDescriptor } from './modules/orchestrator/knowledgeCommand.js';
import { uiCommandDescriptor } from './modules/orchestrator/uiCommand.js';

export const orchestratorCommandEntries = [
    newCommandDescriptor,
    finishCommandDescriptor,
    exportCommandDescriptor,
    knowledgeCommandDescriptor,
    uiCommandDescriptor
];
