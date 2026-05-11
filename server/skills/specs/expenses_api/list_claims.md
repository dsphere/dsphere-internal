# list_claims

## Endpoint

`GET /api/expenses`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

List expense claims for current user context.

## Usage Guidance

- Use before update operations to resolve `claimId`.

## ToolSchema

```json
{
  "name": "expenses.list_claims",
  "description": "List expense claims for current user context.",
  "parameters": { "type": "object", "properties": { "userId": { "type": "number" } }, "required": [] },
  "route": { "method": "GET", "path": "/api/expenses" },
  "permissions": ["EXPENSE_CLAIM:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
