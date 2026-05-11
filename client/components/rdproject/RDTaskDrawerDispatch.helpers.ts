import type { ProductLine, RDProject, RDTask } from '../../types';
import { api } from '../../services/api';
import { stripTaskTitlePrefix } from './RDTaskDrawer.constants';

/**
 * @param preserveLineBreaks When true, keeps newline structure (only collapses horizontal whitespace).
 *   Use for workflow Params.md Description / expectation blocks so iteration bundles stay readable.
 */
export function stripRichTextToPlain(value: unknown, options?: { preserveLineBreaks?: boolean }): string {
    if (options?.preserveLineBreaks) {
        let s = String(value || '');
        s = s.replace(/<br\s*\/?>/gi, '\n');
        s = s.replace(/<\/p>/gi, '\n');
        s = s.replace(/<\/div>/gi, '\n');
        s = s.replace(/<[^>]*>/g, ' ');
        s = s.replace(/&nbsp;/gi, ' ');
        s = s.replace(/[ \t\r\f\v\u00a0]+/g, ' ');
        s = s
            .split('\n')
            .map((line) => line.trim())
            .join('\n');
        s = s.replace(/\n{3,}/g, '\n\n');
        return s.trim();
    }
    return String(value || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function buildDispatchRequirementText(task: RDTask, resolvedProductLineName: string): string {
    const title = stripTaskTitlePrefix(String(task?.title || '').trim());
    const description = stripRichTextToPlain(task?.description);
    const expectation = stripRichTextToPlain(task?.expectation);
    const category = String(task?.category || '').trim();
    const status = String(task?.status || '').trim();

    return [
        'Generate an accurate English AI coding prompt for implementing this RDTASK.',
        'Keep the prompt implementation-oriented and actionable for coding agents.',
        '',
        `Task Title: ${title || '-'}`,
        `Product Line: ${resolvedProductLineName || '-'}`,
        `Category: ${category || '-'}`,
        `Status: ${status || '-'}`,
        '',
        'Task Description:',
        description || '-',
        '',
        'Expectation:',
        expectation || '-',
        '',
        'Output requirement: return only the final coding prompt in English.'
    ].join('\n');
}

export interface ResolveDispatchProductLineCtx {
    formProductLineId?: string;
    formProductLineName?: string;
    initialTaskProductLineId?: string;
    initialTaskProductLineName?: string;
    projectProductLineId?: string;
    projectProductLineName?: string;
}

export function resolveDispatchProductLine(
    task: RDTask,
    lines: ProductLine[],
    ctx: ResolveDispatchProductLineCtx
): {
    id: string;
    name: string;
    hasAiCodingProperty: boolean;
    logoUrl: string;
} {
    const allLines = Array.isArray(lines) ? lines : [];
    const preferredLineId = String(
        (task as { productLineId?: string })?.productLineId
        || ctx.formProductLineId
        || ctx.initialTaskProductLineId
        || ctx.projectProductLineId
        || ''
    ).trim();
    const preferredLineName = String(
        (task as { productLineName?: string })?.productLineName
        || ctx.formProductLineName
        || ctx.initialTaskProductLineName
        || ctx.projectProductLineName
        || ''
    ).trim();

    const matchedLine = preferredLineId
        ? allLines.find((line) => String(line.id || '').trim() === preferredLineId)
        : (preferredLineName
            ? allLines.find((line) => String(line.name || '').trim().toLowerCase() === preferredLineName.toLowerCase())
            : undefined);

    const lineAny = matchedLine as { ai_coding_property?: unknown; logo_url?: string } | undefined;
    return {
        id: String(matchedLine?.id || preferredLineId || '').trim(),
        name: String(matchedLine?.name || preferredLineName || '').trim(),
        hasAiCodingProperty: Boolean(lineAny && lineAny.ai_coding_property),
        logoUrl: String(lineAny?.logo_url || '').trim()
    };
}

/**
 * Resolves the product line for dispatch UI; loads full line once to detect `ai_coding_property`
 * (omitted from directory/list APIs for payload size).
 */
export async function resolveDispatchProductLineWithAi(
    task: RDTask,
    lines: ProductLine[],
    ctx: ResolveDispatchProductLineCtx
): Promise<{
    id: string;
    name: string;
    hasAiCodingProperty: boolean;
    logoUrl: string;
}> {
    const base = resolveDispatchProductLine(task, lines, ctx);
    const id = String(base.id || '').trim();
    if (!id) {
        return base;
    }
    try {
        const full = await api.getProductLineById(id);
        return {
            id: String(full?.id || base.id || '').trim(),
            name: String(full?.name || base.name || '').trim(),
            hasAiCodingProperty: Boolean(full?.ai_coding_property),
            logoUrl: String(full?.logo_url || base.logoUrl || '').trim()
        };
    } catch {
        return base;
    }
}

export function dispatchProductLineCtxFromDrawer(
    task: RDTask | null,
    formData: Partial<RDTask>,
    project: RDProject
): ResolveDispatchProductLineCtx {
    return {
        formProductLineId: formData.productLineId,
        formProductLineName: formData.productLineName,
        initialTaskProductLineId: task ? (task as { productLineId?: string }).productLineId : undefined,
        initialTaskProductLineName: task ? (task as { productLineName?: string }).productLineName : undefined,
        projectProductLineId: (project as { productLineId?: string }).productLineId,
        projectProductLineName: (project as { productLineName?: string }).productLineName
    };
}
