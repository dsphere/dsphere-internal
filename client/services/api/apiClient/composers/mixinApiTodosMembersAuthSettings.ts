import { mixinApiCustomersOrdersProjects } from './mixinApiCustomersOrdersProjects.js';
import { mixinTodos } from '../modules/mixinTodos.js';
import { mixinOrgMembersRolesTeams } from '../modules/mixinOrgMembersRolesTeams.js';
import { mixinAuthSession } from '../modules/mixinAuthSession.js';
import { mixinAppSettings } from '../modules/mixinAppSettings.js';

/** After `mixinApiCustomersOrdersProjects`. Composes (inner→outer): mixinTodos → mixinOrgMembersRolesTeams → mixinAuthSession → mixinAppSettings */
export function mixinApiTodosMembersAuthSettings<T extends ReturnType<typeof mixinApiCustomersOrdersProjects>>(Base: T) {
  return mixinAppSettings(mixinAuthSession(mixinOrgMembersRolesTeams(mixinTodos(Base))));
}
