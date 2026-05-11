# list_for_expense

## Endpoint

`GET /api/counterparty-entities/for-expense`

## Permission

- API module permission: `COUNTERPARTY:READ` or `EXPENSE_CLAIM:READ`.

## Purpose

List active counterparties for expense/loan selection.

## ToolSchema

```json
{
  "name": "counterparties.list_for_expense",
  "description": "List active counterparties for expense/loan selection.",
  "parameters": { "type": "object", "properties": {}, "required": [] },
  "route": { "method": "GET", "path": "/api/counterparty-entities/for-expense" },
  "permissions": ["COUNTERPARTY:READ", "EXPENSE_CLAIM:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
