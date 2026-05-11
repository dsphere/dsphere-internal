/**
 * Supervisor chain lookup (org hierarchy) — shared by approval flow expansion and leave helpers.
 */
import knex from '../../utils/db.js';

/**
 * Walk user -> manager_id -> ... up to maxDepth (cycle-safe).
 * @param {number} userId
 * @param {number} [maxDepth=10]
 * @returns {Promise<number[]>} Manager user ids from direct manager upward
 */
export async function getSupervisorChain(userId, maxDepth = 10) {
    const chain = [];
    let currentUserId = userId;
    const limit = Math.min(Math.max(Number(maxDepth) || 10, 1), 50);
    for (let i = 0; i < limit; i++) {
        const user = await knex('users').select('id', 'manager_id').where('id', currentUserId).first();
        if (!user || !user.manager_id) break;
        if (chain.includes(user.manager_id)) break;
        chain.push(user.manager_id);
        currentUserId = user.manager_id;
    }
    return chain;
}
