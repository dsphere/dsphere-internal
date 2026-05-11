export async function up(knex) {
    const hasPosts = await knex.schema.hasTable('forum_posts');
    if (!hasPosts) {
        await knex.schema.createTable('forum_posts', function (table) {
            table.string('id', 36).primary();
            table.integer('author_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
            table.string('title', 255).notNullable();
            table.text('summary').nullable();
            table.longtext('content_html').notNullable();
            table.enum('status', ['draft', 'published']).notNullable().defaultTo('draft');
            table.timestamp('published_at').nullable();
            table.integer('like_count').notNullable().defaultTo(0);
            table.integer('comment_count').notNullable().defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.timestamp('deleted_at').nullable();

            table.index(['status', 'published_at'], 'idx_forum_posts_status_published');
            table.index(['author_id', 'created_at'], 'idx_forum_posts_author_created');
            table.index(['deleted_at'], 'idx_forum_posts_deleted');
        });
    }

    const hasTags = await knex.schema.hasTable('forum_post_tags');
    if (!hasTags) {
        await knex.schema.createTable('forum_post_tags', function (table) {
            table.string('post_id', 36).notNullable().references('id').inTable('forum_posts').onDelete('CASCADE');
            table.string('tag', 64).notNullable();
            table.primary(['post_id', 'tag']);
            table.index(['tag', 'post_id'], 'idx_forum_post_tags_tag_post');
        });
    }

    const hasComments = await knex.schema.hasTable('forum_comments');
    if (!hasComments) {
        await knex.schema.createTable('forum_comments', function (table) {
            table.string('id', 36).primary();
            table.string('post_id', 36).notNullable().references('id').inTable('forum_posts').onDelete('CASCADE');
            table.integer('author_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
            table.text('content').notNullable();
            table.integer('like_count').notNullable().defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.timestamp('deleted_at').nullable();

            table.index(['post_id', 'created_at'], 'idx_forum_comments_post_created');
            table.index(['deleted_at'], 'idx_forum_comments_deleted');
        });
    }

    const hasLikes = await knex.schema.hasTable('forum_likes');
    if (!hasLikes) {
        await knex.schema.createTable('forum_likes', function (table) {
            table.string('id', 36).primary();
            table.enum('target_type', ['post', 'comment']).notNullable();
            table.string('target_id', 36).notNullable();
            table.integer('member_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.unique(['target_type', 'target_id', 'member_id'], 'uk_forum_likes_target_member');
            table.index(['target_type', 'target_id'], 'idx_forum_likes_target');
            table.index(['member_id'], 'idx_forum_likes_member');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('forum_likes');
    await knex.schema.dropTableIfExists('forum_comments');
    await knex.schema.dropTableIfExists('forum_post_tags');
    await knex.schema.dropTableIfExists('forum_posts');
}
