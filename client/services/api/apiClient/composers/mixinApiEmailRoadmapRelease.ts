import { mixinApiRdDevForum } from './mixinApiRdDevForum.js';
import { mixinEmailNotificationsAi } from '../modules/mixinEmailNotificationsAi.js';
import { mixinProductRoadmapRelease } from '../modules/mixinProductRoadmapRelease.js';
import { mixinFeishuAutomationBrainstorm } from '../modules/mixinFeishuAutomationBrainstorm.js';

/** After `mixinApiRdDevForum`. Composes (inner→outer): mixinEmailNotificationsAi → mixinProductRoadmapRelease → mixinFeishuAutomationBrainstorm */
export function mixinApiEmailRoadmapRelease<T extends ReturnType<typeof mixinApiRdDevForum>>(Base: T) {
  return mixinFeishuAutomationBrainstorm(mixinProductRoadmapRelease(mixinEmailNotificationsAi(Base)));
}
