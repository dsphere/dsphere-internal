# Tasks (Todos) API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/todos`

## AI Enabled Skills

- `tasks.create_todo`
- `tasks.get_summary`
- `tasks.list_todos`
- `tasks.update_todo`

## Planning Guidance

- Use get_summary for daily rollups; list_todos for project-scoped or assignee worklists.
- For updates, require todoId from list results or an explicit id from the user.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
