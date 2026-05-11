# list_writeoffs

## Endpoint

`GET /api/finance/employee-loans/writeoffs`

## ToolSchema

```json
{
  "name": "loans_writeoffs.list_writeoffs",
  "description": "List employee loan writeoffs.",
  "parameters": { "type": "object", "properties": { "status": { "type": "string" } }, "required": [] },
  "route": { "method": "GET", "path": "/api/finance/employee-loans/writeoffs" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
