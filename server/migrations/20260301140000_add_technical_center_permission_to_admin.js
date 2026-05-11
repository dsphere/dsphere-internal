export async function up(knex) {
  const result = await knex('roles').select('permissions').where({ name: 'Admin' }).first();
  if (!result || !result.permissions) return;

  let permissions = result.permissions;
  if (typeof permissions === 'string') {
    try {
      permissions = JSON.parse(permissions);
    } catch (error) {
      console.error('Failed to parse Admin permissions:', error);
      return;
    }
  }

  if (Array.isArray(permissions) && !permissions.includes('TECHNICAL_CENTER')) {
    permissions.push('TECHNICAL_CENTER');
    await knex('roles')
      .where({ name: 'Admin' })
      .update({ permissions: JSON.stringify(permissions) });
  }
}

export async function down(knex) {
  const result = await knex('roles').select('permissions').where({ name: 'Admin' }).first();
  if (!result || !result.permissions) return;

  let permissions = result.permissions;
  if (typeof permissions === 'string') {
    try {
      permissions = JSON.parse(permissions);
    } catch {
      return;
    }
  }

  if (Array.isArray(permissions)) {
    const nextPermissions = permissions.filter((item) => item !== 'TECHNICAL_CENTER');
    await knex('roles')
      .where({ name: 'Admin' })
      .update({ permissions: JSON.stringify(nextPermissions) });
  }
}
