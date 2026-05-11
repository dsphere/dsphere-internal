/**
 * Mark product_iterations.project_id as deprecated in DB column COMMENT.
 * Product/PRD: document-prd/057_iteration_feishu_automation_prd.md §十 — field retained for legacy rows only.
 */

const COMMENT =
  'DEPRECATED: legacy rd_projects link; do not use for new features. See PRD 057 iteration workbench model.';

export const up = async function (knex) {
  const escaped = COMMENT.replace(/\\/g, '\\\\').replace(/'/g, "''");
  await knex.raw(
    `ALTER TABLE \`product_iterations\` MODIFY COLUMN \`project_id\` varchar(36) NULL COMMENT '${escaped}'`,
  );
};

export const down = async function (knex) {
  await knex.raw(
    'ALTER TABLE `product_iterations` MODIFY COLUMN `project_id` varchar(36) NULL',
  );
};
