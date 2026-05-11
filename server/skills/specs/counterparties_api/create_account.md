# create_account

## Endpoint

`POST /api/counterparty-entities/:id/accounts`

## Permission

- API module permission: `COUNTERPARTY:EDIT`.

## Purpose

Create an account under a counterparty entity.

## ToolSchema

```json
{
  "name": "counterparties.create_account",
  "description": "Create an account under a counterparty entity.",
  "parameters": { "type": "object", "properties": { "entityId": { "type": "number" }, "accountType": { "type": "string" }, "isDefault": { "type": "boolean" }, "accountHolder": { "type": "string" }, "bankName": { "type": "string" }, "accountNumber": { "type": "string" }, "alipayLogonId": { "type": "string" } }, "required": ["entityId", "accountType"] },
  "route": { "method": "POST", "path": "/api/counterparty-entities/:id/accounts" },
  "permissions": ["COUNTERPARTY:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
