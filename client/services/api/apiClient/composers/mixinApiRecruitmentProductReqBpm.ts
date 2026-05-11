import { mixinApiEmailRoadmapRelease } from './mixinApiEmailRoadmapRelease.js';
import { mixinRequirementsRecruitment } from '../modules/mixinRequirementsRecruitment.js';
import { mixinQaTestCasesModules } from '../modules/mixinQaTestCasesModules.js';

/** After `mixinApiEmailRoadmapRelease`. Composes (inner→outer): mixinRequirementsRecruitment → mixinQaTestCasesModules */
export function mixinApiRecruitmentProductReqBpm<T extends ReturnType<typeof mixinApiEmailRoadmapRelease>>(Base: T) {
  return mixinQaTestCasesModules(mixinRequirementsRecruitment(Base));
}
