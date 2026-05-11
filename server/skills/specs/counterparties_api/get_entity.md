# get_entity

## Endpoint

`GET /api/counterparty-entities/:id`

## Permission

- API module permission: `COUNTERPARTY:READ` or `EXPENSE_CLAIM:READ`.

## Purpose

Get counterparty entity detail.

## ToolSchema

```json
{
  "name": "counterparties.get_entity",
  "description": "Get counterparty entity detail.",
  "parameters": { "type": "object", "properties": { "entityId": { "type": "number" } }, "required": ["entityId"] },
  "route": { "method": "GET", "path": "/api/counterparty-entities/:id" },
  "permissions": ["COUNTERPARTY:READ", "EXPENSE_CLAIM:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
