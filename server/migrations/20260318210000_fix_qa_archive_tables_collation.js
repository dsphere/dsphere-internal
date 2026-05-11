/**
 * Fix collation mismatch on qa_test_case_archives and qa_test_case_archive_items.
 * These tables were created with the server default collation (utf8mb4_uca1400_ai_ci)
 * but must use utf8mb4_unicode_ci to match the rest of the schema.
 */

export const up = async function (knex) {
  await knex.raw('ALTER TABLE `qa_test_case_archive_items` DROP FOREIGN KEY `qa_test_case_archive_items_archive_id_foreign`');
  await knex.raw('ALTER TABLE `qa_test_case_archive_items` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  await knex.raw('ALTER TABLE `qa_test_case_archives` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  await knex.raw('ALTER TABLE `qa_test_case_archive_items` ADD CONSTRAINT `qa_archive_items_ibfk_1` FOREIGN KEY (`archive_id`) REFERENCES `qa_test_case_archives` (`id`) ON DELETE CASCADE');
};

export const down = async function (_knex) {
  // No rollback needed — collation alignment is always correct
};
