/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  // 1. Alter candidates table
  const hasStability = await knex.schema.hasColumn('candidates', 'stability');
  if (!hasStability) {
    await knex.schema.alterTable('candidates', (table) => {
      table.string('stability', 20).nullable();
    });
  }

  // 2. Alter interviews table
  const hasInterviewers = await knex.schema.hasColumn('interviews', 'interviewers');
  if (!hasInterviewers) {
    await knex.schema.alterTable('interviews', (table) => {
      table.json('interviewers').nullable().comment('Array of interviewer IDs for multi-select support');
      table.text('comments').nullable().comment('Optional comments or notes about the interview');
    });
  }

  // 3. Create interview_feedback table
  const hasFeedback = await knex.schema.hasTable('interview_feedback');
  if (!hasFeedback) {
    await knex.schema.createTable('interview_feedback', (table) => {
      table.increments('id').primary();
      table.integer('interview_id').notNullable().references('id').inTable('interviews').onDelete('CASCADE');
      table.integer('interviewer_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('candidate_id').notNullable().references('id').inTable('candidates').onDelete('CASCADE');
      table.enum('result', ['Pass', 'Reject', 'On-hold']).notNullable().comment('Interview result: Pass, Reject, or On-hold');
      table.integer('rating').nullable().comment('Rating from 1-5 stars');
      table.text('feedback').nullable().comment('Detailed feedback about the interview');
      table.text('strengths').nullable().comment('Candidate strengths noted during interview');
      table.text('weaknesses').nullable().comment('Areas for improvement noted during interview');
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

      table.index('interview_id');
      table.index('interviewer_id');
      table.index('candidate_id');
    });
  }

  // 4. Create candidate_evaluations table
  const hasEvaluations = await knex.schema.hasTable('candidate_evaluations');
  if (!hasEvaluations) {
    await knex.schema.createTable('candidate_evaluations', (table) => {
      table.increments('id').primary();
      table.integer('candidate_id').notNullable().references('id').inTable('candidates').onDelete('CASCADE');
      table.integer('job_id').notNullable().references('id').inTable('job_postings').onDelete('CASCADE');
      table.integer('overall_score').notNullable().comment('Overall evaluation score 0-100');
      table.string('recommendation', 50).notNullable().comment('Highly Recommended|Recommended|Consider|Not Recommended');
      table.json('strengths').nullable().comment('Array of candidate strengths');
      table.json('weaknesses').nullable().comment('Array of candidate weaknesses');
      table.integer('skills_match').nullable().comment('Skills match percentage 0-100');
      table.integer('experience_match').nullable().comment('Experience match percentage 0-100');
      table.integer('education_match').nullable().comment('Education match percentage 0-100');
      table.text('summary').nullable().comment('AI-generated evaluation summary');
      table.json('evaluation_data').nullable().comment('Full evaluation response from AI');
      table.json('candidate_snapshot').nullable().comment('Snapshot of candidate data at evaluation time');
      table.json('job_snapshot').nullable().comment('Snapshot of job posting data at evaluation time');
      table.timestamp('evaluated_at').nullable().defaultTo(knex.fn.now());
      table.timestamp('created_at').nullable().defaultTo(knex.fn.now());

      table.index('candidate_id', 'idx_candidate_id');
      table.index('job_id', 'idx_job_id');
      table.index('overall_score', 'idx_overall_score');
      table.index('evaluated_at', 'idx_evaluated_at');
    });
  }

  // 5. Create recruitment_settings table
  const hasSettings = await knex.schema.hasTable('recruitment_settings');
  if (!hasSettings) {
    await knex.schema.createTable('recruitment_settings', (table) => {
      table.increments('id').primary();
      table.string('imap_host', 255).nullable();
      table.integer('imap_port').nullable();
      table.string('imap_user', 255).nullable();
      table.string('imap_password', 500).nullable();
      table.boolean('is_active').defaultTo(0);
      table.integer('max_emails_per_cycle').defaultTo(20);
      table.json('folder_config').nullable();
      table.timestamp('created_at').nullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').nullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    });
  }
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
  // 1. Drop recruitment_settings
  await knex.schema.dropTableIfExists('recruitment_settings');

  // 2. Drop candidate_evaluations
  await knex.schema.dropTableIfExists('candidate_evaluations');

  // 3. Drop interview_feedback
  await knex.schema.dropTableIfExists('interview_feedback');

  // 4. Revert interviews table changes
  await knex.schema.alterTable('interviews', (table) => {
    table.dropColumn('interviewers');
    table.dropColumn('comments');
  });

  // 5. Revert candidates table changes
  await knex.schema.alterTable('candidates', (table) => {
    table.dropColumn('stability');
  });
}
