# create_entity

## Endpoint

`POST /api/counterparty-entities`

## Permission

- API module permission: `COUNTERPARTY:EDIT`.

## Purpose

Create a counterparty entity.

## ToolSchema

```json
{
  "name": "counterparties.create_entity",
  "description": "Create a counterparty entity.",
  "parameters": { "type": "object", "properties": { "entityType": { "type": "string" }, "name": { "type": "string" }, "remark": { "type": "string" } }, "required": ["entityType", "name", "remark"] },
  "route": { "method": "POST", "path": "/api/counterparty-entities" },
  "permissions": ["COUNTERPARTY:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
