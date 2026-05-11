import { mixinApiEmployeeLoansTicketsFeishu } from './mixinApiEmployeeLoansTicketsFeishu.js';
import { mixinRdProjectsTasksFollowups } from '../modules/mixinRdProjectsTasksFollowups.js';
import { mixinProductIterations } from '../modules/mixinProductIterations.js';
import { mixinAnnouncementsForum } from '../modules/mixinAnnouncementsForum.js';

/** After `mixinApiEmployeeLoansTicketsFeishu`. Composes (inner→outer): mixinRdProjectsTasksFollowups → mixinProductIterations → mixinAnnouncementsForum */
export function mixinApiRdDevForum<T extends ReturnType<typeof mixinApiEmployeeLoansTicketsFeishu>>(Base: T) {
  return mixinAnnouncementsForum(mixinProductIterations(mixinRdProjectsTasksFollowups(Base)));
}
