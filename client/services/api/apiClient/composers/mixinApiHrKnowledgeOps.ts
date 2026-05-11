import { mixinApiRecruitmentProductReqBpm } from './mixinApiRecruitmentProductReqBpm.js';
import { mixinQaArchivesHrAssets } from '../modules/mixinQaArchivesHrAssets.js';
import { mixinHrmWorkforce } from '../modules/mixinHrmWorkforce.js';
import { mixinOkrKnowledge } from '../modules/mixinOkrKnowledge.js';
import { mixinCrewQuotation } from '../modules/mixinCrewQuotation.js';
import { mixinUsageFeishuDeploySkillMarketplace } from '../modules/mixinUsageFeishuDeploySkillMarketplace.js';
import { mixinProdIssueAutomation } from '../modules/mixinProdIssueAutomation.js';
import { mixinSearchRecentMywork } from '../modules/mixinSearchRecentMywork.js';

/** After `mixinApiRecruitmentProductReqBpm`. Composes (inner→outer): mixinQaArchivesHrAssets → mixinHrmWorkforce → mixinOkrKnowledge → mixinCrewQuotation → mixinUsageFeishuDeploySkillMarketplace → mixinProdIssueAutomation → mixinSearchRecentMywork */
export function mixinApiHrKnowledgeOps<T extends ReturnType<typeof mixinApiRecruitmentProductReqBpm>>(Base: T) {
  return mixinSearchRecentMywork(mixinProdIssueAutomation(mixinUsageFeishuDeploySkillMarketplace(mixinCrewQuotation(mixinOkrKnowledge(mixinHrmWorkforce(mixinQaArchivesHrAssets(Base)))))));
}
