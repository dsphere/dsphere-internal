# get_writeoff

## Endpoint

`GET /api/finance/employee-loans/writeoffs/:id`

## ToolSchema

```json
{
  "name": "loans_writeoffs.get_writeoff",
  "description": "Get writeoff detail by ID.",
  "parameters": { "type": "object", "properties": { "writeoffId": { "type": "number" } }, "required": ["writeoffId"] },
  "route": { "method": "GET", "path": "/api/finance/employee-loans/writeoffs/:id" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
