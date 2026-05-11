const TARGET_PERMISSION = 'ALIYUN_BILLING';
const SOURCE_PERMISSION = 'COST_CONTROL';

const parsePermissions = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.error('Failed to parse role permissions:', error);
      return [];
    }
  }
  return [];
};

export async function up(knex) {
  const roles = await knex('roles').select('id', 'permissions');

  for (const role of roles) {
    const permissions = parsePermissions(role.permissions);
    if (!permissions.includes(SOURCE_PERMISSION) || permissions.includes(TARGET_PERMISSION)) continue;

    await knex('roles')
      .where({ id: role.id })
      .update({ permissions: JSON.stringify([...permissions, TARGET_PERMISSION]) });
  }
}

export async function down(knex) {
  const roles = await knex('roles').select('id', 'permissions');

  for (const role of roles) {
    const permissions = parsePermissions(role.permissions);
    if (!permissions.includes(TARGET_PERMISSION)) continue;

    await knex('roles')
      .where({ id: role.id })
      .update({ permissions: JSON.stringify(permissions.filter((item) => item !== TARGET_PERMISSION)) });
  }
}
