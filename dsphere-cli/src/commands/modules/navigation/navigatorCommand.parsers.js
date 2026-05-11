export const parseFilterParamOverridesFromFlags = (flags = {}) => {
    const rawB64 = String(flags?.['filter-param-overrides-b64'] || '').trim();
    const rawJson = String(flags?.['filter-param-overrides'] || '').trim();
    if (!rawB64 && !rawJson) return {};
    let parsed = null;
    try {
        if (rawB64) {
            const decoded = Buffer.from(rawB64, 'base64').toString('utf8');
            parsed = JSON.parse(decoded);
        } else {
            parsed = JSON.parse(rawJson);
        }
    } catch {
        throw new Error('Invalid --filter-param-overrides payload');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid --filter-param-overrides payload');
    }
    const out = {};
    for (const [rawKey, rawValue] of Object.entries(parsed)) {
        const key = String(rawKey || '').trim().slice(0, 128);
        if (!key) continue;
        if (typeof rawValue === 'boolean') {
            out[key] = rawValue;
            continue;
        }
        if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
            out[key] = rawValue;
            continue;
        }
        const str = String(rawValue == null ? '' : rawValue).trim();
        if (!str) continue;
        out[key] = str.slice(0, 500);
    }
    return out;
};

export const parseReplayAssertionsFromFlags = (flags = {}) => {
    const rawB64 = String(flags?.['assertions-b64'] || '').trim();
    const rawJson = String(flags?.assertions || '').trim();
    if (!rawB64 && !rawJson) return undefined;
    let parsed = null;
    try {
        if (rawB64) {
            const decoded = Buffer.from(rawB64, 'base64').toString('utf8');
            parsed = JSON.parse(decoded);
        } else {
            parsed = JSON.parse(rawJson);
        }
    } catch {
        throw new Error('Invalid --assertions payload');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid --assertions payload');
    }
    return parsed;
};

export const parseReplayStepOverridesFromFlags = (flags = {}) => {
    const rawB64 = String(flags?.['replay-step-overrides-b64'] || '').trim();
    const rawJson = String(flags?.['replay-step-overrides'] || '').trim();
    if (!rawB64 && !rawJson) return [];
    let parsed = null;
    try {
        if (rawB64) {
            const decoded = Buffer.from(rawB64, 'base64').toString('utf8');
            parsed = JSON.parse(decoded);
        } else {
            parsed = JSON.parse(rawJson);
        }
    } catch {
        throw new Error('Invalid --replay-step-overrides payload');
    }
    if (!Array.isArray(parsed)) {
        throw new Error('Invalid --replay-step-overrides payload');
    }
    return parsed
        .map((entry) => {
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
            const row = entry;
            const stepId = String(row.stepId || '').trim().slice(0, 128);
            const stepOrder = Number.isFinite(Number(row.stepOrder))
                ? Math.max(1, Math.floor(Number(row.stepOrder)))
                : undefined;
            const description = String(row.description || '').trim().slice(0, 500);
            const deleted = row.deleted === true;
            if (!stepId && stepOrder == null) return null;
            if (!description && !deleted) return null;
            return {
                ...(stepId ? { stepId } : {}),
                ...(stepOrder != null ? { stepOrder } : {}),
                ...(description ? { description } : {}),
                ...(deleted ? { deleted: true } : {})
            };
        })
        .filter(Boolean)
        .slice(0, 200);
};

export const parseReplayBaseUrlOverrideFromFlags = (flags = {}) => {
    const raw = String(flags?.['base-url-override'] || '').trim();
    if (!raw) return '';
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        throw new Error('Invalid --base-url-override value');
    }
    const protocol = String(parsed.protocol || '').toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') {
        throw new Error('Invalid --base-url-override value');
    }
    if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash || parsed.username || parsed.password) {
        throw new Error('Invalid --base-url-override value');
    }
    return `${parsed.protocol}//${parsed.host}`;
};
