import { ProductRoadmap, RDTask } from '../../types';
import {
    ALL_RD_TASK_STATUSES,
    RD_TASK_QUICK_STATUS_OPTIONS,
} from '../../utils/rdTaskStatus';

export const ALL_TASK_STATUSES: { val: RDTask['status']; key: string }[] = ALL_RD_TASK_STATUSES.map(s => ({ val: s.val, key: s.key }));

export const QUICK_STATUS_OPTIONS: RDTask['status'][] = [...RD_TASK_QUICK_STATUS_OPTIONS];

export const stripTaskTitlePrefix = (title: string) => String(title || '').replace(/^(REQ|BUG|DEV|TASK|TEST|PROD)\s*-\s*/i, '');
export const stripProductPageTitlePrefix = (title: string) => String(title || '').replace(/^【[^】]+】\s*/u, '');
export const getTaskTitlePrefix = (category?: string) => {
    const c = String(category || '').trim();
    if (c === 'Issue') return 'BUG - ';
    if (c === 'Dev Task') return 'TASK - ';
    if (c === 'Test Task') return 'TEST - ';
    if (c === 'Product Task') return 'PROD - ';
    return 'REQ - ';
};

/** 按产研任务类型生成带 REQ/BUG/TASK 等前缀的标题（正文会先去掉已有前缀避免重复） */
export const buildPrefixedRdTaskTitle = (rawTitle: string, rdCategory?: string): string => {
    const trimmed = String(rawTitle || '').trim();
    const body = stripTaskTitlePrefix(trimmed).trim() || trimmed;
    return `${getTaskTitlePrefix(rdCategory)}${body}`;
};

/** 工单「分类」下拉值（TicketDrawer）→ 产研任务 category（决定 REQ/BUG/TASK 等标题前缀与需求自动关联规则） */
export type RdTaskCategoryForPrefix = 'Product Demand' | 'Issue' | 'Dev Task';

export function mapTicketCategoryToRdTaskCategory(ticketCategory?: string): RdTaskCategoryForPrefix {
    const c = String(ticketCategory || '').trim();
    if (c === 'Performance Issue') return 'Issue';
    if (c === 'Technical Issue') return 'Dev Task';
    return 'Product Demand';
}

export function pickNumericMemberId(id?: string | null): string {
    const s = String(id || '').trim();
    return /^\d+$/.test(s) ? s : '';
}

/**
 * 工单自动化「按模块关注人」里 QA（/qa）模块的第一位成员，用作缺陷类产研任务的测试负责人兜底。
 * 配置路径：工单自动化设置 → Module Watchers → QA。
 */
export function pickFirstNumericQaAutomationWatcher(moduleWatchers: Record<string, number[]> | undefined): string {
    if (!moduleWatchers || typeof moduleWatchers !== 'object') return '';
    const qa = moduleWatchers.qa ?? (moduleWatchers as Record<string, number[]>).QA;
    if (!Array.isArray(qa) || qa.length === 0) return '';
    return pickNumericMemberId(String(qa[0]));
}

/**
 * 工单无处理人时：用该产品线下最新更新的路线图角色兜底。
 * REQ → 产品经理（owner）；BUG → 在 QA 自动化关注人之后使用项目负责人 / 产品经理 / 研发；TASK → 研发负责人（engineer）。
 */
export function resolveDefaultRdAssigneeFromRoadmap(
    rdCategory: RdTaskCategoryForPrefix,
    roadmap: ProductRoadmap | null | undefined
): string {
    if (!roadmap) return '';
    const owner = () => pickNumericMemberId(roadmap.ownerId);
    const project = () => pickNumericMemberId(roadmap.projectOwnerId);
    const engineer = () => pickNumericMemberId(roadmap.engineerOwnerId);
    if (rdCategory === 'Product Demand') return owner() || project() || engineer();
    if (rdCategory === 'Issue') return project() || owner() || engineer();
    return engineer() || project() || owner();
}

export function selectRoadmapForProductLine(roadmaps: ProductRoadmap[], productLineId: string): ProductRoadmap | null {
    const pid = String(productLineId || '').trim();
    if (!pid) return null;
    const rows = roadmaps.filter((r) => String(r.productLineId || '').trim() === pid);
    if (rows.length === 0) return null;
    rows.sort((a, b) => {
        const ta = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const tb = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return tb - ta;
    });
    return rows[0];
}
