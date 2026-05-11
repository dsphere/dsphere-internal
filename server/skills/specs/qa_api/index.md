# QA API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/qa`

## AI Enabled Skills

- `qa.create_test_case`
- `qa.get_dashboard`
- `qa.get_test_case`
- `qa.list_test_cases`
- `qa.update_test_case`

## Planning Guidance

- For overview metrics, use qa.get_dashboard; for worklists, use list_test_cases with filters.
- Get a single test case by id before updating fields a user is unsure about.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
