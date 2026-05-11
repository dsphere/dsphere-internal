/**
 * Migration: Add vendor column to HR asset tables
 * Date: 2026-04-16 15:00:00
 * Description: Adds vendor column to hr_asset_hardware and hr_asset_software tables
 */

export const up = async function (knex) {
    // Add vendor column to hr_asset_hardware
    const hasHardwareVendor = await knex.schema.hasColumn('hr_asset_hardware', 'vendor');
    if (!hasHardwareVendor) {
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.string('vendor', 255).nullable().after('purchase_date');
        });
    }

    // Add vendor column to hr_asset_software (canonical migration uses `website`; some snapshots use `url`)
    const hasSoftwareVendor = await knex.schema.hasColumn('hr_asset_software', 'vendor');
    if (!hasSoftwareVendor) {
        const afterSoftwareLink = (await knex.schema.hasColumn('hr_asset_software', 'url'))
            ? 'url'
            : 'website';
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.string('vendor', 255).nullable().after(afterSoftwareLink);
        });
    }

    // Also add serial_number to hr_asset_hardware which is in the query but missing from schema
    const hasHardwareSerialNumber = await knex.schema.hasColumn('hr_asset_hardware', 'serial_number');
    if (!hasHardwareSerialNumber) {
        const afterHardwareCost = (await knex.schema.hasColumn('hr_asset_hardware', 'cost_amount'))
            ? 'cost_amount'
            : 'cost';
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.string('serial_number', 255).nullable().after(afterHardwareCost);
        });
    }

    // Also add specification to hr_asset_hardware which is in the query but missing
    const hasHardwareSpecification = await knex.schema.hasColumn('hr_asset_hardware', 'specification');
    if (!hasHardwareSpecification) {
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.text('specification').nullable().after('serial_number');
        });
    }

    // Also add remark to hr_asset_hardware which is in the query but missing
    const hasHardwareRemark = await knex.schema.hasColumn('hr_asset_hardware', 'remark');
    if (!hasHardwareRemark) {
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.text('remark').nullable().after('specification');
        });
    }

    // Also add end_date to hr_asset_software which is in the query but missing from schema
    const hasSoftwareEndDate = await knex.schema.hasColumn('hr_asset_software', 'end_date');
    if (!hasSoftwareEndDate) {
        const afterSoftwareDate = (await knex.schema.hasColumn('hr_asset_software', 'start_date'))
            ? 'start_date'
            : 'expiration_date';
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.date('end_date').nullable().after(afterSoftwareDate);
        });
    }

    // Also add cost_amount to hr_asset_software which is in the query but missing
    const hasSoftwareCostAmount = await knex.schema.hasColumn('hr_asset_software', 'cost_amount');
    if (!hasSoftwareCostAmount) {
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.decimal('cost_amount', 12, 2).nullable().after('cost_currency');
        });
    }

    // Also add remark to hr_asset_software which is in the query but missing
    const hasSoftwareRemark = await knex.schema.hasColumn('hr_asset_software', 'remark');
    if (!hasSoftwareRemark) {
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.text('remark').nullable().after('cost_amount');
        });
    }
};

export const down = async function (knex) {
    // Drop columns if they exist
    const hasHardwareVendor = await knex.schema.hasColumn('hr_asset_hardware', 'vendor');
    if (hasHardwareVendor) {
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.dropColumn('vendor');
        });
    }

    const hasSoftwareVendor = await knex.schema.hasColumn('hr_asset_software', 'vendor');
    if (hasSoftwareVendor) {
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.dropColumn('vendor');
        });
    }

    const hasHardwareSerialNumber = await knex.schema.hasColumn('hr_asset_hardware', 'serial_number');
    if (hasHardwareSerialNumber) {
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.dropColumn('serial_number');
        });
    }

    const hasHardwareSpecification = await knex.schema.hasColumn('hr_asset_hardware', 'specification');
    if (hasHardwareSpecification) {
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.dropColumn('specification');
        });
    }

    const hasHardwareRemark = await knex.schema.hasColumn('hr_asset_hardware', 'remark');
    if (hasHardwareRemark) {
        await knex.schema.alterTable('hr_asset_hardware', (table) => {
            table.dropColumn('remark');
        });
    }

    const hasSoftwareEndDate = await knex.schema.hasColumn('hr_asset_software', 'end_date');
    if (hasSoftwareEndDate) {
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.dropColumn('end_date');
        });
    }

    const hasSoftwareCostAmount = await knex.schema.hasColumn('hr_asset_software', 'cost_amount');
    if (hasSoftwareCostAmount) {
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.dropColumn('cost_amount');
        });
    }

    const hasSoftwareRemark = await knex.schema.hasColumn('hr_asset_software', 'remark');
    if (hasSoftwareRemark) {
        await knex.schema.alterTable('hr_asset_software', (table) => {
            table.dropColumn('remark');
        });
    }
};
