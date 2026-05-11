# approve_writeoff

## Endpoint

`POST /api/finance/employee-loans/writeoffs/:id/approve`

## ToolSchema

```json
{
  "name": "loans_writeoffs.approve_writeoff",
  "description": "Approve a writeoff payment order.",
  "parameters": { "type": "object", "properties": { "writeoffId": { "type": "number" } }, "required": ["writeoffId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/writeoffs/:id/approve" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
