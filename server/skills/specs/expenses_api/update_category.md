# update_category

## Endpoint

`PUT /api/expenses/categories/:id`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Update an expense category.

## Usage Guidance

- `categoryId` is required.

## ToolSchema

```json
{
  "name": "expenses.update_category",
  "description": "Update an expense category.",
  "parameters": { "type": "object", "properties": { "categoryId": { "type": "string" }, "name": { "type": "string" }, "subcategory": { "type": "string" } }, "required": ["categoryId"] },
  "route": { "method": "PUT", "path": "/api/expenses/categories/:id" },
  "permissions": ["EXPENSE_CLAIM:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
