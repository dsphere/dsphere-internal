# R&D Projects API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/rd-projects`

## AI Enabled Skills

- `rd_projects.create_task`
- `rd_projects.create_iteration`
- `rd_projects.get_iteration`
- `rd_projects.get_task`
- `rd_projects.list_iterations`
- `rd_projects.list_projects`
- `rd_projects.list_tasks`
- `rd_projects.update_iteration`
- `rd_projects.update_task`

## Planning Guidance

- List projects or tasks to collect ids; prefer get_task after locating taskId from list_tasks.
- For iteration work, list_iterations first, then get_iteration for the selected iterationId.
- When creating a task, supply title; projectId and iteration are optional but help scope.
- When creating an iteration, supply name; set version only in update_iteration when publishing.
- Use update_task when user asks to change status, assignee, or linked fields for an existing R&D task.
- Use update_iteration when user asks to adjust iteration status, timeline, members, or owner.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
