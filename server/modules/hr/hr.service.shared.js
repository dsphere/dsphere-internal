import { encryptSync, decryptSync } from '../../encryption.js';

export const toNumber = (value, fallback = 0) => {
    if (value == null || value === '') return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

export const toDateOnly = (value) => {
    if (value == null || value === '') return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    const raw = String(value).trim();
    if (!raw) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(raw)) return raw.slice(0, 10);
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
        const year = parsed.getFullYear();
        const month = String(parsed.getMonth() + 1).padStart(2, '0');
        const day = String(parsed.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    return raw;
};

export const encryptNumber = (value) => encryptSync(String(toNumber(value, 0)));

export const decryptNumber = (value, fallback = 0) => {
    if (value == null || value === '') return fallback;
    try {
        const decrypted = decryptSync(value);
        const parsed = Number(decrypted);
        return Number.isFinite(parsed) ? parsed : fallback;
    } catch {
        return fallback;
    }
};

export const toPagedResult = (result, mapper) => ({
    data: result.rows.map(mapper),
    pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
    }
});
