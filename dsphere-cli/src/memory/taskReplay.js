import fs from 'node:fs';

const normalize = (value) => String(value || '').trim();

export const readTaskReplayManifest = (manifestPath = '') => {
    const file = normalize(manifestPath);
    if (!file) throw new Error('manifestPath is required');
    const body = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(body || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
};

export const buildReplayPlanFromManifest = (manifest = {}) => {
    const events = Array.isArray(manifest?.steps?.progressEvents) ? manifest.steps.progressEvents : [];
    const grouped = new Map();
    for (const e of events) {
        const step = Number.isFinite(Number(e?.step)) ? Number(e.step) : null;
        if (step == null) continue;
        const bucket = grouped.get(step) || [];
        bucket.push({
            at: normalize(e?.at),
            type: normalize(e?.type),
            message: normalize(e?.message),
            payload: e?.payload ?? null
        });
        grouped.set(step, bucket);
    }
    return [...grouped.entries()]
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(([step, rows]) => ({
            step,
            events: rows
        }));
};
