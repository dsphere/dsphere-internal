/** Resolves avatar storage to same-origin `/api/oss/proxy?key=…` (same pattern as ticket inline / attachment images). */
export const getPrivateAvatarProxyUrl = (avatarUrl?: string): string => {
    if (!avatarUrl) return '';
    const trimmed = String(avatarUrl).trim();
    if (!trimmed) return '';
    const lower = trimmed.toLowerCase();
    if (lower === 'null' || lower === 'undefined' || lower === '-') return '';

    if (trimmed.startsWith('/api/oss/proxy?key=')) return trimmed;
    if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;

    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
        return `/api/oss/proxy?key=${encodeURIComponent(trimmed)}`;
    }

    try {
        const parsed = new URL(trimmed);
        if (parsed.hostname.includes('aliyuncs.com')) {
            const key = parsed.pathname.replace(/^\/+/, '');
            if (key) {
                return `/api/oss/proxy?key=${encodeURIComponent(key)}`;
            }
        }
    } catch (e) {
        // Keep original URL if parsing fails.
    }

    return trimmed;
};
