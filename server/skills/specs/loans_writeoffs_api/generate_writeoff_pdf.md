# generate_writeoff_pdf

## Endpoint

`GET /api/finance/employee-loans/writeoffs/:id/pdf`

## ToolSchema

```json
{
  "name": "loans_writeoffs.generate_writeoff_pdf",
  "description": "Get downloadable PDF endpoint for a writeoff.",
  "parameters": { "type": "object", "properties": { "writeoffId": { "type": "number" } }, "required": ["writeoffId"] },
  "route": { "method": "GET", "path": "/api/finance/employee-loans/writeoffs/:id/pdf" },
  "permissions": ["EXPENSE_CLAIM:READ", "APPROVAL_CENTER:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
