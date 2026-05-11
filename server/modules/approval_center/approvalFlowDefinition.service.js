/**
 * BPM flow-definition facade for runtime approval step resolution.
 */
import { getSupervisorChain } from '../leave/leave.supervisorChain.js';
import {
    getActiveVersionByFlowKey
} from './bpm/bpmDefinitionService.js';
import { convertBpmToLegacySteps } from './bpm/bpmLegacyMigration.js';
import { BPM_DEFAULTS } from './bpm/bpmTypes.js';
import { requireTenantId } from '../../utils/tenantScope.js';

/**
 * @param {unknown} stepsJson
 * @param {number} applicantUserId
 * @returns {Promise<Array<{ approver_id: number|null, approver_role: string|null }>>}
 */
export async function expandStepsJsonToApproverSteps(stepsJson, applicantUserId) {
    const raw =
        typeof stepsJson === 'string'
            ? JSON.parse(stepsJson)
            : Array.isArray(stepsJson)
              ? stepsJson
              : [];
    if (!Array.isArray(raw)) {
        const err = new Error('Invalid flow definition: steps must be a JSON array');
        err.statusCode = 400;
        throw err;
    }

    const out = [];
    const uid = Number(applicantUserId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Invalid applicant user id');
        err.statusCode = 400;
        throw err;
    }

    for (const step of raw) {
        if (!step || typeof step !== 'object') continue;

        if (step.kind === 'supervisor_chain') {
            const maxDepth =
                step.maxDepth != null ? Number(step.maxDepth) : BPM_DEFAULTS.maxSupervisorChainDepth;
            const chain = await getSupervisorChain(uid, maxDepth);
            if (!chain.length) {
                const err = new Error(
                    'Cannot submit: no supervisor chain found. Ensure manager_id is set in your user profile.'
                );
                err.statusCode = 400;
                throw err;
            }
            for (const mid of chain) {
                out.push({ approver_id: Number(mid), approver_role: null });
            }
        } else if (step.kind === 'role') {
            const roleKey = step.roleKey != null ? String(step.roleKey).trim() : '';
            if (roleKey) {
                out.push({ approver_id: null, approver_role: roleKey });
            }
        } else if (step.approver_id != null || step.approver_role) {
            out.push({
                approver_id: step.approver_id != null ? Number(step.approver_id) : null,
                approver_role: step.approver_role != null ? String(step.approver_role) : null
            });
        }
    }

    if (out.length === 0) {
        const err = new Error('Invalid flow definition: no approval steps after expansion');
        err.statusCode = 400;
        throw err;
    }

    return out;
}

export async function getActiveApprovalFlowDefinition(flowKey, tenantId = null) {
    const key = String(flowKey || '').trim();
    if (!key) return null;
    const tid = requireTenantId(tenantId, `getActiveApprovalFlowDefinition(${key})`);
    const activeBpmVersion = await getActiveVersionByFlowKey(key, tid);
    if (!activeBpmVersion?.graph_json) return null;
    const { steps } = convertBpmToLegacySteps(activeBpmVersion.graph_json);
    if (!Array.isArray(steps) || steps.length === 0) return null;
    return {
        id: `bpm:${activeBpmVersion.id}`,
        flow_key: key,
        version: Number(activeBpmVersion.version) || 1,
        steps,
        is_active: true,
        created_at: activeBpmVersion.created_at || null,
        updated_at: activeBpmVersion.updated_at || null,
        published_by_user_id: activeBpmVersion.published_by_user_id || null,
        published_by_name: null
    };
}

/**
 * Load active definition for flowKey and expand to concrete approver steps for the applicant.
 * @param {string} flowKey e.g. leave, sick_leave
 * @param {number} applicantUserId
 */
export async function resolveApprovalStepsFromStore(flowKey, applicantUserId, tenantId = null) {
    const key = String(flowKey || '').trim();
    const def = await getActiveApprovalFlowDefinition(key, tenantId);
    if (!def) {
        const err = new Error(`No active approval flow definition for "${key}"`);
        err.statusCode = 400;
        throw err;
    }
    return expandStepsJsonToApproverSteps(def.steps, applicantUserId);
}
