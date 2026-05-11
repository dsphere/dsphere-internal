# list_entities

## Endpoint

`GET /api/counterparty-entities`

## Permission

- API module permission: `COUNTERPARTY:READ` or `EXPENSE_CLAIM:READ`.

## Purpose

List counterparty entities for management view.

## ToolSchema

```json
{
  "name": "counterparties.list_entities",
  "description": "List counterparty entities for management view.",
  "parameters": { "type": "object", "properties": {}, "required": [] },
  "route": { "method": "GET", "path": "/api/counterparty-entities" },
  "permissions": ["COUNTERPARTY:READ", "EXPENSE_CLAIM:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
