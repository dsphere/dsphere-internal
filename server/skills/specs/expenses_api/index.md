# Expenses API

## Base

- `/api/expenses`

## AI Enabled Skills

- `expenses.list_claims`
- `expenses.create_claim`
- `expenses.update_claim`
- `expenses.list_categories`
- `expenses.create_category`
- `expenses.update_category`

## Planning Guidance

- Use `expenses.list_claims` before update operations to confirm claim IDs and status.
- Use `expenses.list_categories` before creating or updating claims/categories.
- Do not automate delete operations for claims or categories.
