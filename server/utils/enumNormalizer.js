/**
 * Shared utility functions for normalizing Prisma enum values
 * 
 * Prisma enums use underscores (e.g., "In_Progress") but the frontend
 * sends values with spaces (e.g., "In Progress"). The @map directive
 * in the schema maps enum values to database values, but we need to
 * normalize the input before passing to Prisma.
 */

/** Prisma tickets_status enum: exact member names expected by Prisma. */
export const TICKETS_STATUS_PRISMA = new Set(['Open', 'In_Progress', 'Pending_Customer', 'Paused', 'Resolved', 'Closed']);

/** Map common/lowercase ticket status input to Prisma enum value. */
const TICKETS_STATUS_MAP = {
    open: 'Open',
    'in progress': 'In_Progress',
    in_progress: 'In_Progress',
    'pending customer': 'Pending_Customer',
    pending_customer: 'Pending_Customer',
    pending: 'Pending_Customer',
    paused: 'Paused',
    resolved: 'Resolved',
    closed: 'Closed',
};

/**
 * Normalize status values for Prisma tickets_status enum.
 * Replaces spaces with underscores and maps common/lowercase forms to enum member names.
 * @param {string} status - Status value from frontend or API (e.g. "resolved", "In Progress")
 * @returns {string} - Normalized status for Prisma (e.g. "Resolved", "In_Progress")
 */
export const normalizeStatus = (status) => {
    if (!status || typeof status !== 'string') return status;
    const key = status.trim().toLowerCase().replace(/ /g, '_');
    const mapped = key ? TICKETS_STATUS_MAP[key] : undefined;
    if (mapped) return mapped;
    const withUnderscores = status.replace(/ /g, '_');
    return TICKETS_STATUS_PRISMA.has(withUnderscores) ? withUnderscores : withUnderscores;
};

/**
 * Denormalize status values by replacing underscores with spaces
 * @param {string} status - Status value from Prisma (with underscores)
 * @returns {string} - Denormalized status for frontend (with spaces)
 */
export const denormalizeStatus = (status) => {
    if (!status || typeof status !== 'string') return status;
    return status.replace(/_/g, ' ');
};

/**
 * Normalize job posting type values
 * @param {string} type - Type value from frontend
 * @returns {string} - Normalized type for Prisma
 */
export const normalizeJobType = (type) => {
    if (!type || typeof type !== 'string') return type;
    const typeMap = {
        'Full-time': 'Full_time',
        'Part-time': 'Part_time',
        'Contract': 'Contract',
        'Internship': 'Internship'
    };
    return typeMap[type] || type.replace(/-/g, '_');
};

/**
 * Normalize interview type values
 * @param {string} type - Type value from frontend
 * @returns {string} - Normalized type for Prisma
 */
export const normalizeInterviewType = (type) => {
    if (!type || typeof type !== 'string') return type;
    const typeMap = {
        'Phone': 'Phone',
        'Video': 'Video',
        'On-site': 'On_site'
    };
    return typeMap[type] || type.replace(/-/g, '_');
};

/**
 * Normalize sales channel values
 * @param {string} channel - Channel value from frontend
 * @returns {string} - Normalized channel for Prisma
 */
export const normalizeSalesChannel = (channel) => {
    if (!channel || typeof channel !== 'string') return channel;
    return channel.replace(/ /g, '_');
};

/**
 * Normalize unit category values
 * @param {string} category - Category value from frontend
 * @returns {string} - Normalized category for Prisma
 */
export const normalizeUnitCategory = (category) => {
    if (!category || typeof category !== 'string') return category;
    return category.replace(/ /g, '_');
};
