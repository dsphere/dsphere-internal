# list_advances

## Endpoint

`GET /api/finance/employee-loans/advances`

## ToolSchema

```json
{
  "name": "loans_writeoffs.list_advances",
  "description": "List employee loan advances.",
  "parameters": { "type": "object", "properties": { "status": { "type": "string" }, "userId": { "type": "number" } }, "required": [] },
  "route": { "method": "GET", "path": "/api/finance/employee-loans/advances" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
