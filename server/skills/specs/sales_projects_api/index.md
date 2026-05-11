# Sales Projects API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/projects`

## AI Enabled Skills

- `sales_projects.create_project`
- `sales_projects.list_projects`
- `sales_projects.update_project`

## Planning Guidance

- Resolve customerId when possible before creating or updating a sales project.
- List projects to find projectId and customerId pairs before update_project.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
