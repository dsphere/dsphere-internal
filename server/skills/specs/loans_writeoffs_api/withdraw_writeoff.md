# withdraw_writeoff

## Endpoint

`POST /api/finance/employee-loans/writeoffs/:id/withdraw`

## ToolSchema

```json
{
  "name": "loans_writeoffs.withdraw_writeoff",
  "description": "Withdraw a submitted writeoff.",
  "parameters": { "type": "object", "properties": { "writeoffId": { "type": "number" } }, "required": ["writeoffId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/writeoffs/:id/withdraw" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
