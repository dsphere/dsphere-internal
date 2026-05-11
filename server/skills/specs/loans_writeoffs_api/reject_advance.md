# reject_advance

## Endpoint

`POST /api/finance/employee-loans/advances/:id/reject`

## ToolSchema

```json
{
  "name": "loans_writeoffs.reject_advance",
  "description": "Reject a loan advance.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" }, "reason": { "type": "string" } }, "required": ["advanceId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/advances/:id/reject" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
