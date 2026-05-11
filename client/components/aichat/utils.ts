import { MAX_PAGE_CONTEXT_CHARS } from './constants';
import type { MessageContentJson } from './types';

export function sanitizePageContext(raw: string): string {
    return String(raw || '')
        .replace(/sk-[a-zA-Z0-9]{20,}/g, '[REDACTED_API_KEY]')
        .replace(/ghp_[a-zA-Z0-9]{20,}/g, '[REDACTED_TOKEN]')
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
        .replace(/\b(?:\d[ -]*?){13,16}\b/g, '[REDACTED_NUMBER]')
        .trim();
}

export function buildSafePageContext(): string {
    const mainElement = document.querySelector('main');
    const raw = mainElement ? mainElement.innerText : document.body.innerText;
    return sanitizePageContext(raw).slice(0, MAX_PAGE_CONTEXT_CHARS);
}

export function stripAnsi(input: string): string {
    return input.replace(/\u001b\[[0-9;]*m/g, '');
}

export function humanizeToolNameForUi(toolName: string, lang: string): string {
    const full = String(toolName || '').trim();
    const isZh = String(lang || '').toLowerCase().startsWith('zh');
    if (!full) return isZh ? '工具' : 'tool';
    const [module, actionRaw = full] = full.split('.');
    const action = String(actionRaw || '').replace(/_/g, ' ').trim();
    if (isZh) {
        if (module === 'rd_projects') return `研发 ${action}`.trim();
        if (module === 'product_roadmap') return `产品路线图 ${action}`.trim();
        if (module === 'tickets') return `工单 ${action}`.trim();
        if (module === 'customers') return `客户 ${action}`.trim();
        if (module === 'email') return `邮箱 ${action}`.trim();
    } else {
        if (module === 'rd_projects') return `R&D ${action}`.trim();
        if (module === 'product_roadmap') return `product roadmap ${action}`.trim();
        if (module === 'tickets') return `ticket ${action}`.trim();
        if (module === 'customers') return `customer ${action}`.trim();
        if (module === 'email') return `email ${action}`.trim();
    }
    return action || full;
}

export function getLocalizedToolProgressText(
    evt: { text?: string; phase?: string; toolName?: string; ok?: boolean } | undefined,
    lang: string
): string {
    const serverText = String(evt?.text || '').trim();
    if (serverText) return serverText;
    const isZh = String(lang || '').toLowerCase().startsWith('zh');
    const tool = humanizeToolNameForUi(String(evt?.toolName || ''), lang);
    const phase = String(evt?.phase || '').trim();
    if (phase === 'start') {
        return isZh ? `正在执行 ${tool}...` : `Running ${tool}...`;
    }
    if (phase === 'result') {
        if (evt?.ok === false) {
            return isZh ? `${tool} 执行失败。` : `${tool} failed.`;
        }
        return isZh ? `${tool} 已完成。` : `${tool} completed.`;
    }
    if (phase === 'limit') {
        return isZh ? '工具调用次数已达上限。' : 'Tool call limit reached.';
    }
    return isZh ? '助手正在处理中...' : 'Assistant is working...';
}

export function ossProxyUrl(ossObjectKey: string): string {
    const u = new URL('/api/oss/proxy', window.location.origin);
    u.searchParams.set('key', ossObjectKey);
    return u.toString();
}

export function extractImageFilesFromClipboard(data: DataTransfer | null): File[] {
    if (!data) return [];
    const out: File[] = [];
    const seen = new Set<string>();
    const stamp = Date.now();
    let pasteIndex = 0;
    const add = (f: File | null) => {
        if (!f || !String(f.type || '').startsWith('image/')) return;
        const key = `${f.size}\0${f.type}\0${f.name || ''}`;
        if (seen.has(key)) return;
        seen.add(key);
        const hasName = Boolean(f.name && f.name.trim());
        const mime = f.type || 'image/png';
        const ext =
            mime === 'image/jpeg' || mime === 'image/jpg'
                ? 'jpg'
                : mime === 'image/webp'
                  ? 'webp'
                  : mime === 'image/gif'
                    ? 'gif'
                    : 'png';
        const file =
            hasName
                ? f
                : new File([f], `paste-${stamp}-${(pasteIndex += 1)}.${ext}`, {
                      type: mime,
                  });
        out.push(file);
    };
    for (const item of Array.from(data.items || [])) {
        if (item.kind === 'file' && String(item.type || '').startsWith('image/')) {
            add(item.getAsFile());
        }
    }
    if (out.length === 0 && data.files?.length) {
        for (let i = 0; i < data.files.length; i += 1) {
            add(data.files[i]);
        }
    }
    return out;
}

export function parseHistoryContentJson(raw: unknown): MessageContentJson | undefined {
    if (raw == null) return undefined;
    if (typeof raw === 'object' && !Array.isArray(raw)) return raw as MessageContentJson;
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw) as MessageContentJson;
        } catch {
            return undefined;
        }
    }
    return undefined;
}

export function buildAiConfigKey(provider: string, modelName: string): string {
    return `${String(provider || '').trim().toLowerCase()}::${String(modelName || '').trim()}`;
}

export function isFollowUpPrompt(preview: string): boolean {
    return preview.trim().startsWith('Based on the conversation above, suggest');
}
