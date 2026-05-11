/**
 * Migration: Drop redundant meeting_minutes name columns
 * Date: 2026-02-14 23:50:00
 * Description: Removes attendee_member_names and customer_contact_names, keeping only IDs and resolving names dynamically
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('meeting_minutes');
    if (!hasTable) return;

    const hasAttendeeNames = await knex.schema.hasColumn('meeting_minutes', 'attendee_member_names');
    const hasContactNames = await knex.schema.hasColumn('meeting_minutes', 'customer_contact_names');

    if (hasAttendeeNames || hasContactNames) {
        await knex.schema.alterTable('meeting_minutes', function (table) {
            if (hasAttendeeNames) table.dropColumn('attendee_member_names');
            if (hasContactNames) table.dropColumn('customer_contact_names');
        });
    }
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('meeting_minutes');
    if (!hasTable) return;

    const hasAttendeeNames = await knex.schema.hasColumn('meeting_minutes', 'attendee_member_names');
    const hasContactNames = await knex.schema.hasColumn('meeting_minutes', 'customer_contact_names');

    if (!hasAttendeeNames || !hasContactNames) {
        await knex.schema.alterTable('meeting_minutes', function (table) {
            if (!hasAttendeeNames) table.json('attendee_member_names');
            if (!hasContactNames) table.json('customer_contact_names');
        });
    }
};
