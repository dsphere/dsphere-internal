# get_advance

## Endpoint

`GET /api/finance/employee-loans/advances/:id`

## ToolSchema

```json
{
  "name": "loans_writeoffs.get_advance",
  "description": "Get loan advance detail by ID.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" } }, "required": ["advanceId"] },
  "route": { "method": "GET", "path": "/api/finance/employee-loans/advances/:id" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
