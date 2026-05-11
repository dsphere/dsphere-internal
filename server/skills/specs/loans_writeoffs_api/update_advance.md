# update_advance

## Endpoint

`PUT /api/finance/employee-loans/advances/:id`

## ToolSchema

```json
{
  "name": "loans_writeoffs.update_advance",
  "description": "Update an employee loan advance.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" } }, "required": ["advanceId"] },
  "route": { "method": "PUT", "path": "/api/finance/employee-loans/advances/:id" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
