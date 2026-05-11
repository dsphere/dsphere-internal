# generate_advance_pdf

## Endpoint

`GET /api/finance/employee-loans/advances/:id/pdf`

## ToolSchema

```json
{
  "name": "loans_writeoffs.generate_advance_pdf",
  "description": "Get downloadable PDF endpoint for a loan advance.",
  "parameters": { "type": "object", "properties": { "advanceId": { "type": "number" } }, "required": ["advanceId"] },
  "route": { "method": "GET", "path": "/api/finance/employee-loans/advances/:id/pdf" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
