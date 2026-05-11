# create_writeoff

## Endpoint

`POST /api/finance/employee-loans/writeoffs`

## ToolSchema

```json
{
  "name": "loans_writeoffs.create_writeoff",
  "description": "Create a writeoff payment order.",
  "parameters": { "type": "object", "properties": { "totalAmount": { "type": "number" }, "description": { "type": "string" }, "invoiceAttachmentRefs": { "type": "array" }, "invoiceAiSnapshot": { "type": "object" }, "allocations": { "type": "array" } }, "required": ["totalAmount"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/writeoffs" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
