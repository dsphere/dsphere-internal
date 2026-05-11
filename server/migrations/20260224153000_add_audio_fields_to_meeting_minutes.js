/**
 * Migration: Add audio fields to meeting_minutes
 * Date: 2026-02-24 15:30:00
 * Description: Adds optional audio metadata fields for meeting recording files.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('meeting_minutes');
    if (!hasTable) return;

    const hasAudioUrl = await knex.schema.hasColumn('meeting_minutes', 'audio_url');
    const hasAudioName = await knex.schema.hasColumn('meeting_minutes', 'audio_name');
    const hasAudioDurationSec = await knex.schema.hasColumn('meeting_minutes', 'audio_duration_sec');
    const hasAudioSizeBytes = await knex.schema.hasColumn('meeting_minutes', 'audio_size_bytes');
    const hasAudioMimeType = await knex.schema.hasColumn('meeting_minutes', 'audio_mime_type');

    if (hasAudioUrl && hasAudioName && hasAudioDurationSec && hasAudioSizeBytes && hasAudioMimeType) return;

    await knex.schema.alterTable('meeting_minutes', function (table) {
        if (!hasAudioUrl) table.text('audio_url', 'longtext').nullable();
        if (!hasAudioName) table.string('audio_name', 255).nullable();
        if (!hasAudioDurationSec) table.integer('audio_duration_sec').nullable();
        if (!hasAudioSizeBytes) table.bigInteger('audio_size_bytes').nullable();
        if (!hasAudioMimeType) table.string('audio_mime_type', 100).nullable();
    });
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('meeting_minutes');
    if (!hasTable) return;

    const hasAudioUrl = await knex.schema.hasColumn('meeting_minutes', 'audio_url');
    const hasAudioName = await knex.schema.hasColumn('meeting_minutes', 'audio_name');
    const hasAudioDurationSec = await knex.schema.hasColumn('meeting_minutes', 'audio_duration_sec');
    const hasAudioSizeBytes = await knex.schema.hasColumn('meeting_minutes', 'audio_size_bytes');
    const hasAudioMimeType = await knex.schema.hasColumn('meeting_minutes', 'audio_mime_type');

    if (!hasAudioUrl && !hasAudioName && !hasAudioDurationSec && !hasAudioSizeBytes && !hasAudioMimeType) return;

    await knex.schema.alterTable('meeting_minutes', function (table) {
        if (hasAudioUrl) table.dropColumn('audio_url');
        if (hasAudioName) table.dropColumn('audio_name');
        if (hasAudioDurationSec) table.dropColumn('audio_duration_sec');
        if (hasAudioSizeBytes) table.dropColumn('audio_size_bytes');
        if (hasAudioMimeType) table.dropColumn('audio_mime_type');
    });
};
