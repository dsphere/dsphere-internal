import { ApiServiceCore } from './apiClient/apiServiceCore.js';
import { mixinApiBankCloudUploadExpenses } from './apiClient/composers/mixinApiBankCloudUploadExpenses.js';
import { mixinApiCustomersOrdersProjects } from './apiClient/composers/mixinApiCustomersOrdersProjects.js';
import { mixinApiEmailRoadmapRelease } from './apiClient/composers/mixinApiEmailRoadmapRelease.js';
import { mixinApiEmployeeLoansTicketsFeishu } from './apiClient/composers/mixinApiEmployeeLoansTicketsFeishu.js';
import { mixinApiHrKnowledgeOps } from './apiClient/composers/mixinApiHrKnowledgeOps.js';
import { mixinApiRdDevForum } from './apiClient/composers/mixinApiRdDevForum.js';
import { mixinApiRecruitmentProductReqBpm } from './apiClient/composers/mixinApiRecruitmentProductReqBpm.js';
import { mixinApiTodosMembersAuthSettings } from './apiClient/composers/mixinApiTodosMembersAuthSettings.js';

export * from './apiClient/apiClientTypes.js';

/** Compose order: CRM/sales projects → org/todos/settings → finance/cloud/expenses → loans/tickets/feishu → R&D → email/roadmap → recruitment/reqs → HR/knowledge/ops. */
const ApiServiceClass = mixinApiHrKnowledgeOps(
  mixinApiRecruitmentProductReqBpm(
    mixinApiEmailRoadmapRelease(
      mixinApiRdDevForum(
        mixinApiEmployeeLoansTicketsFeishu(
          mixinApiBankCloudUploadExpenses(
            mixinApiTodosMembersAuthSettings(mixinApiCustomersOrdersProjects(ApiServiceCore))
          )
        )
      )
    )
  )
);

/**
 * Mixin-composed client: TS does not infer the full merged instance type from chained `extends`.
 * Export `api` as `any` so the legacy `api.*` surface matches pre-refactor behavior for consumers.
 */
 
export const api: any = new ApiServiceClass();
export type ApiService = typeof api;
export default api;
