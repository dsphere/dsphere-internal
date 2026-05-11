import type { VibeCodingIdeType } from '../../types';

export type VibeAgentBrandMeta = {
    displayName: string;
    initials: string;
    className: string;
    logoUrl: string;
};

const DEFAULT_BRAND_META: VibeAgentBrandMeta = {
    displayName: 'Agent',
    initials: 'AG',
    className: 'bg-gray-50 text-gray-700 border-gray-200',
    logoUrl: '',
};

const AGENT_BRAND_META_MAP: Record<string, VibeAgentBrandMeta> = {
    cursor: {
        displayName: 'Cursor',
        initials: 'CU',
        className: 'bg-blue-50 text-blue-700 border-blue-200',
        logoUrl: '/static/imgs/cursor.svg',
    },
    qoder: {
        displayName: 'Qoder',
        initials: 'QD',
        className: 'bg-cyan-50 text-cyan-700 border-cyan-200',
        logoUrl: '/static/imgs/qoder.svg',
    },
    claude_code: {
        displayName: 'Claude Code',
        initials: 'CC',
        className: 'bg-orange-50 text-orange-700 border-orange-200',
        logoUrl: '/static/imgs/claude.svg',
    },
    trae: {
        displayName: 'Trae',
        initials: 'TR',
        className: 'bg-violet-50 text-violet-700 border-violet-200',
        logoUrl: 'https://www.trae.ai/favicon.ico',
    },
    antigravity: {
        displayName: 'Antigravity',
        initials: 'AG',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        logoUrl: '/static/imgs/antigravity.svg',
    },
    codex: {
        displayName: 'Codex',
        initials: 'CX',
        className: 'bg-slate-50 text-slate-700 border-slate-200',
        logoUrl: '/static/imgs/codex.svg',
    },
    openclaw: {
        displayName: 'OpenClaw',
        initials: 'OC',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
        logoUrl: '/static/imgs/openclaw.svg',
    },
    opencode: {
        displayName: 'OpenCode',
        initials: 'OP',
        className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        logoUrl: '/static/imgs/opencode.svg',
    },
    hermes: {
        displayName: 'Hermes',
        initials: 'HE',
        className: 'bg-amber-50 text-amber-700 border-amber-200',
        logoUrl: 'https://hermes.sh/favicon.ico',
    },
    gemini: {
        displayName: 'Gemini',
        initials: 'GE',
        className: 'bg-purple-50 text-purple-700 border-purple-200',
        logoUrl: '/static/imgs/gemini.svg',
    },
    pi: {
        displayName: 'Pi',
        initials: 'PI',
        className: 'bg-teal-50 text-teal-700 border-teal-200',
        logoUrl: 'https://pi.ai/favicon.ico',
    },
};

const normalizeAgentType = (agentType: string | VibeCodingIdeType | null | undefined) =>
    String(agentType || '').trim().toLowerCase();

const resolveLogoUrl = (logoUrl: string): string => {
    const raw = String(logoUrl || '').trim();
    if (!raw) return '';
    if (!raw.startsWith('/')) return raw;
    if (typeof window === 'undefined' || !window.location?.origin) return raw;
    return `${window.location.origin}${raw}`;
};

export const getVibeAgentBrandMeta = (agentType: string | VibeCodingIdeType | null | undefined): VibeAgentBrandMeta => {
    const key = normalizeAgentType(agentType);
    const meta = AGENT_BRAND_META_MAP[key] || DEFAULT_BRAND_META;
    return {
        ...meta,
        logoUrl: resolveLogoUrl(meta.logoUrl)
    };
};

export const getVibeAgentDisplayName = (agentType: string | VibeCodingIdeType | null | undefined): string => {
    const key = normalizeAgentType(agentType);
    return getVibeAgentBrandMeta(key).displayName || key || DEFAULT_BRAND_META.displayName;
};

export const getVibeAgentLogoUrl = (agentType: string | VibeCodingIdeType | null | undefined): string =>
    getVibeAgentBrandMeta(agentType).logoUrl;
