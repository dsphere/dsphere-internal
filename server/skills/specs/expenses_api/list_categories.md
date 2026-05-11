# list_categories

## Endpoint

`GET /api/expenses/categories`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

List expense categories.

## Usage Guidance

- Use this before creating/updating claims or categories.

## ToolSchema

```json
{
  "name": "expenses.list_categories",
  "description": "List expense categories.",
  "parameters": { "type": "object", "properties": {}, "required": [] },
  "route": { "method": "GET", "path": "/api/expenses/categories" },
  "permissions": ["EXPENSE_CLAIM:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
