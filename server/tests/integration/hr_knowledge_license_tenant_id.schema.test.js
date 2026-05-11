/**
 * tenant_id on license, knowledge, leave, recruitment, HR/HRM batch (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/hr_knowledge_license_tenant_id.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for tenant isolation checks
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

const TABLES = [
  'license_records',
  'license_presets',
  'leave_types',
  'knowledge_versions',
  'knowledge_tags',
  'knowledge_entry_tags',
  'knowledge_categories',
  'knowledge_attachments',
  'knowledge_ai_feedback',
  'job_postings',
  'hrm_performance_reviews',
  'hrm_performance_cycles',
  'hrm_payroll_input_items',
  'hrm_payroll_input_batches',
  'hrm_organizations',
  'hrm_employee_lifecycle_history',
  'hrm_compensation_changes',
  'hrm_checklist_templates',
  'hrm_checklist_tasks',
  'hrm_checklist_instances',
  'hrm_attendance_records',
  'hr_sick_leave_requests',
  'hr_salary_records',
  'hr_salary_base',
  'hr_kpi_cycles',
  'hr_kpi_templates',
  'hr_kpi_assignments',
  'hr_employee_assurance',
];

describeIfDb('HR/knowledge/license leave_types tenant_id column batch', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has tenant_id on each table that exists in the test DB', async () => {
    for (const table of TABLES) {
      const existsRows = await prisma.$queryRaw`
        SELECT COUNT(*) AS c
        FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = ${table}
      `;
      const c = existsRows?.[0]?.c;
      if (Number(c) >= 1) {
        const colRows = await prisma.$queryRaw`
          SELECT column_name AS name
          FROM information_schema.columns
          WHERE table_schema = DATABASE() AND table_name = ${table} AND column_name = 'tenant_id'
          LIMIT 1
        `;
        expect(colRows?.[0]?.name, `expected tenant_id on ${table}`).toBe('tenant_id');
      }
    }
  });
});
