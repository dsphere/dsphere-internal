# reject_writeoff

## Endpoint

`POST /api/finance/employee-loans/writeoffs/:id/reject`

## ToolSchema

```json
{
  "name": "loans_writeoffs.reject_writeoff",
  "description": "Reject a writeoff payment order.",
  "parameters": { "type": "object", "properties": { "writeoffId": { "type": "number" }, "reason": { "type": "string" } }, "required": ["writeoffId"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/writeoffs/:id/reject" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
