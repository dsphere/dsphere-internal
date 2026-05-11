# update_entity

## Endpoint

`PUT /api/counterparty-entities/:id`

## Permission

- API module permission: `COUNTERPARTY:EDIT`.

## Purpose

Update a counterparty entity.

## ToolSchema

```json
{
  "name": "counterparties.update_entity",
  "description": "Update a counterparty entity.",
  "parameters": { "type": "object", "properties": { "entityId": { "type": "number" }, "entityType": { "type": "string" }, "name": { "type": "string" }, "remark": { "type": "string" }, "isActive": { "type": "boolean" } }, "required": ["entityId"] },
  "route": { "method": "PUT", "path": "/api/counterparty-entities/:id" },
  "permissions": ["COUNTERPARTY:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
