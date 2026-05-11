# list_accounts

## Endpoint

`GET /api/counterparty-entities/:id/accounts`

## Permission

- API module permission: `COUNTERPARTY:READ` or `EXPENSE_CLAIM:READ`.

## Purpose

List accounts for a counterparty entity.

## ToolSchema

```json
{
  "name": "counterparties.list_accounts",
  "description": "List accounts for a counterparty entity.",
  "parameters": { "type": "object", "properties": { "entityId": { "type": "number" } }, "required": ["entityId"] },
  "route": { "method": "GET", "path": "/api/counterparty-entities/:id/accounts" },
  "permissions": ["COUNTERPARTY:READ", "EXPENSE_CLAIM:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
