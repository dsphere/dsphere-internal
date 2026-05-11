# approve_advance

## Endpoint

`POST /api/finance/employee-loans/advances/:id/approve`

## ToolSchema

```json
{
  "name": "loans_writeoffs.approve_advance",
  "description": "Approve a loan advance.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" } }, "required": ["advanceId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/advances/:id/approve" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
