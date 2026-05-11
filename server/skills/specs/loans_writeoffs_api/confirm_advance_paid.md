# confirm_advance_paid

## Endpoint

`POST /api/finance/employee-loans/advances/:id/confirm-paid`

## ToolSchema

```json
{
  "name": "loans_writeoffs.confirm_advance_paid",
  "description": "Confirm a loan advance as paid.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" } }, "required": ["advanceId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/advances/:id/confirm-paid" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
