# update_writeoff

## Endpoint

`PUT /api/finance/employee-loans/writeoffs/:id`

## ToolSchema

```json
{
  "name": "loans_writeoffs.update_writeoff",
  "description": "Update a writeoff payment order.",
  "parameters": { "type": "object", "properties": { "writeoffId": { "type": "number" } }, "required": ["writeoffId"] },
  "route": { "method": "PUT", "path": "/api/finance/employee-loans/writeoffs/:id" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
