# list_eligible_advances

## Endpoint

`GET /api/finance/employee-loans/advances/eligible-for-writeoff`

## ToolSchema

```json
{
  "name": "loans_writeoffs.list_eligible_advances",
  "description": "List advances eligible for writeoff.",
  "parameters": { "type": "object", "properties": {}, "required": [] },
  "route": { "method": "GET", "path": "/api/finance/employee-loans/advances/eligible-for-writeoff" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
