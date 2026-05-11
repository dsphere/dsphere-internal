# submit_writeoff

## Endpoint

`POST /api/finance/employee-loans/writeoffs/:id/submit`

## ToolSchema

```json
{
  "name": "loans_writeoffs.submit_writeoff",
  "description": "Submit a writeoff for approval.",
  "parameters": { "type": "object", "properties": { "writeoffId": { "type": "number" } }, "required": ["writeoffId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/writeoffs/:id/submit" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
