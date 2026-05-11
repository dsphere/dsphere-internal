# withdraw_advance

## Endpoint

`POST /api/finance/employee-loans/advances/:id/withdraw`

## ToolSchema

```json
{
  "name": "loans_writeoffs.withdraw_advance",
  "description": "Withdraw a submitted loan advance.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" } }, "required": ["advanceId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/advances/:id/withdraw" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
