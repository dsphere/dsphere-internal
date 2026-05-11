-- CreateTable
CREATE TABLE `resource_types` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `description` TEXT,
    `fields` JSON NOT NULL,
    `is_system` BOOLEAN NOT NULL DEFAULT false,
    `tenant_id` VARCHAR(36) NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `resource_types_id_tenant_id`(`id`, `tenant_id`),
    INDEX `resource_types_tenant_id_idx`(`tenant_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddColumn
ALTER TABLE `deployment_checklist_templates` ADD COLUMN `modules` JSON;
