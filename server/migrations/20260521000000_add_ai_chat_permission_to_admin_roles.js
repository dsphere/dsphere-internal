/**
 * Migration: Add AI_CHAT permission to existing admin roles.
 * Preserves existing admin access when introducing AI_CHAT as a new permission module.
 */

export const up = async function (knex) {
  // Find roles that have API_SETTINGS_EDIT (current gating for AI assistant)
  const roles = await knex('roles').select('id', 'name', 'permissions');

  for (const role of roles) {
    let perms = [];
    try {
      perms = JSON.parse(role.permissions || '[]');
    } catch {
      perms = [];
    }

    if (!Array.isArray(perms)) {
      perms = [];
    }

    // Add AI_CHAT permissions to roles that currently have SETTINGS:EDIT
    // This preserves existing access patterns
    const hasSettingsEdit = perms.includes('API_SETTINGS_EDIT');
    const hasAiChatRead = perms.includes('API_AI_CHAT_READ');

    if (hasSettingsEdit && !hasAiChatRead) {
      perms.push('API_AI_CHAT_READ');
      perms.push('API_AI_CHAT_EDIT');

      await knex('roles')
        .where('id', role.id)
        .update({
          permissions: JSON.stringify(perms),
          page_access: JSON.stringify(perms),
          updated_at: knex.fn.now(),
        });
    }
  }
};

export const down = async function (knex) {
  // Remove AI_CHAT permissions from all roles
  const roles = await knex('roles').select('id', 'permissions');

  for (const role of roles) {
    let perms = [];
    try {
      perms = JSON.parse(role.permissions || '[]');
    } catch {
      perms = [];
    }

    if (!Array.isArray(perms)) {
      continue;
    }

    const filtered = perms.filter(
      (p) => p !== 'API_AI_CHAT_READ' && p !== 'API_AI_CHAT_EDIT'
    );

    if (filtered.length !== perms.length) {
      await knex('roles')
        .where('id', role.id)
        .update({
          permissions: JSON.stringify(filtered),
          page_access: JSON.stringify(filtered),
          updated_at: knex.fn.now(),
        });
    }
  }
};
