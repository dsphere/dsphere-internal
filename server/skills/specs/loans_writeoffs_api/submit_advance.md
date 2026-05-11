# submit_advance

## Endpoint

`POST /api/finance/employee-loans/advances/:id/submit`

## ToolSchema

```json
{
  "name": "loans_writeoffs.submit_advance",
  "description": "Submit a loan advance for approval.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" } }, "required": ["advanceId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/advances/:id/submit" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
