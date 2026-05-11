export async function up(knex) {
  // Fetch the current permissions for the Admin role
  const result = await knex('roles').select('permissions').where({ name: 'Admin' }).first();
  
  if (result && result.permissions) {
    let permissions = result.permissions;
    
    // Check if permissions is a string (JSON) or object
    if (typeof permissions === 'string') {
      try {
        permissions = JSON.parse(permissions);
      } catch (e) {
        console.error('Failed to parse permissions:', e);
        return;
      }
    }
    
    // Add KNOWLEDGE if not present
    if (Array.isArray(permissions) && !permissions.includes('KNOWLEDGE')) {
      permissions.push('KNOWLEDGE');
      
      // Update the role
      await knex('roles')
        .where({ name: 'Admin' })
        .update({ permissions: JSON.stringify(permissions) });
        
      console.log('Added KNOWLEDGE permission to Admin role');
    } else {
      console.log('Admin role already has KNOWLEDGE permission or permissions is not an array');
    }
  }
}

export async function down(knex) {
  // Fetch the current permissions for the Admin role
  const result = await knex('roles').select('permissions').where({ name: 'Admin' }).first();
  
  if (result && result.permissions) {
    let permissions = result.permissions;
    
    if (typeof permissions === 'string') {
      try {
        permissions = JSON.parse(permissions);
      } catch {
        return;
      }
    }
    
    // Remove KNOWLEDGE
    if (Array.isArray(permissions)) {
      permissions = permissions.filter(p => p !== 'KNOWLEDGE');
      
      // Update the role
      await knex('roles')
        .where({ name: 'Admin' })
        .update({ permissions: JSON.stringify(permissions) });
    }
  }
}
