# create_category

## Endpoint

`POST /api/expenses/categories`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Create an expense category.

## Usage Guidance

- `name` is required.

## ToolSchema

```json
{
  "name": "expenses.create_category",
  "description": "Create an expense category.",
  "parameters": { "type": "object", "properties": { "name": { "type": "string" }, "subcategory": { "type": "string" } }, "required": ["name"] },
  "route": { "method": "POST", "path": "/api/expenses/categories" },
  "permissions": ["EXPENSE_CLAIM:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
