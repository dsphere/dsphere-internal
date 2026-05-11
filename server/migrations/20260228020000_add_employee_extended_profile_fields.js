const TABLE_NAME = 'users';

const hasTable = async (knex, tableName) => knex.schema.hasTable(tableName);

const hasColumn = async (knex, tableName, columnName) => {
    const exists = await hasTable(knex, tableName);
    if (!exists) return false;
    return knex.schema.hasColumn(tableName, columnName);
};

const COLUMNS = [
    'chinese_id_number',
    'home_address',
    'bank_card_number',
    'bank_name',
    'social_security_payment_location',
    'social_security_contribution_base',
    'university_name',
    'major',
    'education_level',
    'enrollment_date',
    'graduation_date',
    'is_full_time',
    'campus_positions_honors',
    'emergency_contact_name',
    'emergency_contact_relationship',
    'emergency_contact_phone',
    'emergency_contact_address'
];

export async function up(knex) {
    if (!(await hasTable(knex, TABLE_NAME))) return;

    const existingSet = new Set();
    for (const column of COLUMNS) {
        if (await hasColumn(knex, TABLE_NAME, column)) {
            existingSet.add(column);
        }
    }

    await knex.schema.alterTable(TABLE_NAME, (table) => {
        if (!existingSet.has('chinese_id_number')) table.string('chinese_id_number', 64).nullable();
        if (!existingSet.has('home_address')) table.string('home_address', 500).nullable();
        if (!existingSet.has('bank_card_number')) table.string('bank_card_number', 100).nullable();
        if (!existingSet.has('bank_name')) table.string('bank_name', 255).nullable();
        if (!existingSet.has('social_security_payment_location')) table.string('social_security_payment_location', 255).nullable();
        if (!existingSet.has('social_security_contribution_base')) table.decimal('social_security_contribution_base', 12, 2).nullable();
        if (!existingSet.has('university_name')) table.string('university_name', 255).nullable();
        if (!existingSet.has('major')) table.string('major', 255).nullable();
        if (!existingSet.has('education_level')) table.string('education_level', 50).nullable();
        if (!existingSet.has('enrollment_date')) table.date('enrollment_date').nullable();
        if (!existingSet.has('graduation_date')) table.date('graduation_date').nullable();
        if (!existingSet.has('is_full_time')) table.boolean('is_full_time').nullable();
        if (!existingSet.has('campus_positions_honors')) table.text('campus_positions_honors').nullable();
        if (!existingSet.has('emergency_contact_name')) table.string('emergency_contact_name', 255).nullable();
        if (!existingSet.has('emergency_contact_relationship')) table.string('emergency_contact_relationship', 50).nullable();
        if (!existingSet.has('emergency_contact_phone')) table.string('emergency_contact_phone', 50).nullable();
        if (!existingSet.has('emergency_contact_address')) table.string('emergency_contact_address', 500).nullable();
    });
}

export async function down(knex) {
    if (!(await hasTable(knex, TABLE_NAME))) return;

    const existingSet = new Set();
    for (const column of COLUMNS) {
        if (await hasColumn(knex, TABLE_NAME, column)) {
            existingSet.add(column);
        }
    }

    await knex.schema.alterTable(TABLE_NAME, (table) => {
        if (existingSet.has('emergency_contact_address')) table.dropColumn('emergency_contact_address');
        if (existingSet.has('emergency_contact_phone')) table.dropColumn('emergency_contact_phone');
        if (existingSet.has('emergency_contact_relationship')) table.dropColumn('emergency_contact_relationship');
        if (existingSet.has('emergency_contact_name')) table.dropColumn('emergency_contact_name');
        if (existingSet.has('campus_positions_honors')) table.dropColumn('campus_positions_honors');
        if (existingSet.has('is_full_time')) table.dropColumn('is_full_time');
        if (existingSet.has('graduation_date')) table.dropColumn('graduation_date');
        if (existingSet.has('enrollment_date')) table.dropColumn('enrollment_date');
        if (existingSet.has('education_level')) table.dropColumn('education_level');
        if (existingSet.has('major')) table.dropColumn('major');
        if (existingSet.has('university_name')) table.dropColumn('university_name');
        if (existingSet.has('social_security_contribution_base')) table.dropColumn('social_security_contribution_base');
        if (existingSet.has('social_security_payment_location')) table.dropColumn('social_security_payment_location');
        if (existingSet.has('bank_name')) table.dropColumn('bank_name');
        if (existingSet.has('bank_card_number')) table.dropColumn('bank_card_number');
        if (existingSet.has('home_address')) table.dropColumn('home_address');
        if (existingSet.has('chinese_id_number')) table.dropColumn('chinese_id_number');
    });
}
