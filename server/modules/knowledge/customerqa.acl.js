/**
 * Knowledge Base Access Control Layer
 *
 * Authorization uses merged `pageAccess` (`API_KNOWLEDGE_*`) — no role-name bypass.
 */

import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';

const pa = (ctx) => ctx.pageAccess || [];

const hasKnowledgeRead = (ctx) => evaluatePermissionFromPageAccess(pa(ctx), 'KNOWLEDGE', 'READ');
const hasKnowledgeEdit = (ctx) => evaluatePermissionFromPageAccess(pa(ctx), 'KNOWLEDGE', 'EDIT');

/**
 * Check if user has knowledge page access
 */
const hasKnowledgeAccess = (ctx) => hasKnowledgeRead(ctx);

/**
 * Check if user can create knowledge entries
 */
export const canCreateEntry = (ctx) => hasKnowledgeEdit(ctx) || hasKnowledgeRead(ctx);

/**
 * Check if user can edit a knowledge entry
 */
export const canEditEntry = (ctx, entry) => {
    if (hasKnowledgeEdit(ctx)) return true;
    if (entry && Number(entry.author_id) === Number(ctx.id) && hasKnowledgeRead(ctx)) return true;
    return false;
};

/**
 * Check if user can delete a knowledge entry
 */
export const canDeleteEntry = (ctx) => evaluatePermissionFromPageAccess(pa(ctx), 'KNOWLEDGE', 'DELETE');

/**
 * Check if user can manage categories
 */
export const canManageCategories = (ctx) => {
    if (hasKnowledgeEdit(ctx)) return true;
    return evaluatePermissionFromPageAccess(pa(ctx), 'KNOWLEDGE', 'DELETE');
};

/**
 * Check if user can create tags
 */
export const canCreateTags = (ctx) => hasKnowledgeEdit(ctx) || hasKnowledgeRead(ctx);

/**
 * Ensure user can create entries
 */
export const ensureCreateAccess = (ctx) => {
    if (!canCreateEntry(ctx)) {
        const error = new Error('Forbidden: You do not have permission to create knowledge entries');
        error.statusCode = 403;
        throw error;
    }
};

/**
 * Ensure user can edit an entry
 */
export const ensureEditAccess = (ctx, entry) => {
    if (!canEditEntry(ctx, entry)) {
        const error = new Error('Forbidden: You do not have permission to edit this knowledge entry');
        error.statusCode = 403;
        throw error;
    }
};

/**
 * Ensure user can delete entries
 */
export const ensureDeleteAccess = (ctx) => {
    if (!canDeleteEntry(ctx)) {
        const error = new Error('Forbidden: You do not have permission to delete knowledge entries');
        error.statusCode = 403;
        throw error;
    }
};

/**
 * Ensure user can manage categories
 */
export const ensureCategoryManageAccess = (ctx) => {
    if (!canManageCategories(ctx)) {
        const error = new Error('Forbidden: You do not have permission to manage categories');
        error.statusCode = 403;
        throw error;
    }
};

/**
 * Ensure user can create tags
 */
export const ensureTagCreateAccess = (ctx) => {
    if (!canCreateTags(ctx)) {
        const error = new Error('Forbidden: You do not have permission to create tags');
        error.statusCode = 403;
        throw error;
    }
};

/**
 * Check if user can manage tags
 */
export const canManageTags = (ctx) => {
    if (hasKnowledgeAccess(ctx)) return true;
    if (evaluatePermissionFromPageAccess(pa(ctx), 'KNOWLEDGE', 'EDIT')) return true;
    return evaluatePermissionFromPageAccess(pa(ctx), 'KNOWLEDGE', 'DELETE');
};

/**
 * Ensure user can manage tags
 */
export const ensureTagManageAccess = (ctx) => {
    if (!canManageTags(ctx)) {
        const error = new Error('Forbidden: You do not have permission to manage tags');
        error.statusCode = 403;
        throw error;
    }
};
