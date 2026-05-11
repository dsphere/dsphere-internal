# update_account

## Endpoint

`PUT /api/counterparty-entities/accounts/:accountId`

## Permission

- API module permission: `COUNTERPARTY:EDIT`.

## Purpose

Update a counterparty account.

## ToolSchema

```json
{
  "name": "counterparties.update_account",
  "description": "Update a counterparty account.",
  "parameters": { "type": "object", "properties": { "accountId": { "type": "number" }, "isDefault": { "type": "boolean" }, "isActive": { "type": "boolean" }, "accountHolder": { "type": "string" }, "bankName": { "type": "string" }, "accountNumber": { "type": "string" }, "alipayLogonId": { "type": "string" } }, "required": ["accountId"] },
  "route": { "method": "PUT", "path": "/api/counterparty-entities/accounts/:accountId" },
  "permissions": ["COUNTERPARTY:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
