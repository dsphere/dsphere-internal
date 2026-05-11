const hasIndex = async (knex, tableName, indexName) => {
  const [rows] = await knex.raw(`SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`, [indexName]);
  return Array.isArray(rows) && rows.length > 0;
};

export const up = async (knex) => {
  const hasCaseNo = await knex.schema.hasColumn('qa_test_cases', 'case_no');
  if (!hasCaseNo) {
    await knex.schema.table('qa_test_cases', (table) => {
      table.integer('case_no').unsigned().nullable().after('id');
    });
  }

  await knex.raw('SET @next_case_no := 0');
  await knex.raw(`
    UPDATE qa_test_cases
    SET case_no = (@next_case_no := @next_case_no + 1)
    WHERE case_no IS NULL
    ORDER BY created_at ASC, id ASC
  `);

  const caseNoIndexExists = await hasIndex(knex, 'qa_test_cases', 'uk_qa_test_cases_case_no');
  if (!caseNoIndexExists) {
    await knex.schema.table('qa_test_cases', (table) => {
      table.unique(['case_no'], 'uk_qa_test_cases_case_no');
    });
  }
};

export const down = async (knex) => {
  const hasCaseNo = await knex.schema.hasColumn('qa_test_cases', 'case_no');
  if (!hasCaseNo) return;

  const caseNoIndexExists = await hasIndex(knex, 'qa_test_cases', 'uk_qa_test_cases_case_no');
  await knex.schema.table('qa_test_cases', (table) => {
    if (caseNoIndexExists) {
      table.dropUnique(['case_no'], 'uk_qa_test_cases_case_no');
    }
    table.dropColumn('case_no');
  });
};
