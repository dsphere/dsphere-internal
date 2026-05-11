# Knowledge API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/knowledge`

## AI Enabled Skills

- `knowledge.list_entries`
- `knowledge.get_entry`
- `knowledge.create_entry`
- `knowledge.update_entry`

## Planning Guidance

- Use knowledge.list_entries with filters (categoryId, tags, customerId, search) to find relevant entries.
- Get a single entry by id before updating fields a user is unsure about.
- Create new entries when user provides new solutions or problem descriptions.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
