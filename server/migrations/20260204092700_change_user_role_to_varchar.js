/**
 * Migration: Change user role from ENUM to VARCHAR for customizable roles
 * Date: 2026-02-04 09:27:00
 * Description: Converts the users.role column from ENUM to VARCHAR(50) to support
 *              customizable user roles instead of hard-coded options.
 */

export const up = async function (knex) {
    const hasRole = await knex.schema.hasColumn('users', 'role');
    if (hasRole) {
        // Use raw SQL for ENUM to VARCHAR conversion (more reliable in MySQL)
        await knex.raw(`
            ALTER TABLE users 
            MODIFY COLUMN role VARCHAR(50) 
            COLLATE utf8mb4_unicode_ci 
            DEFAULT 'Employee'
        `);
    }
};

export const down = async function (knex) {
    // Revert back to ENUM
    // Note: This will fail if there are custom roles in the database
    await knex.raw(`
        ALTER TABLE users 
        MODIFY COLUMN role ENUM('Admin', 'Sales', 'Accountant', 'Employee', 'HR') 
        COLLATE utf8mb4_unicode_ci 
        DEFAULT 'Employee'
    `);
};
