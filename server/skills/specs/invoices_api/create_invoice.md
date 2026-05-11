# create_invoice

## Endpoint

`POST /api/invoices`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Create an invoice record.

## Usage Guidance

- Use for invoice metadata persistence and follow-up processing.

## ToolSchema

```json
{
  "name": "invoices.create_invoice",
  "description": "Create an invoice record.",
  "parameters": { "type": "object", "properties": { "fileName": { "type": "string" }, "filePath": { "type": "string" }, "fileUrl": { "type": "string" }, "amount": { "type": "number" }, "invoiceDate": { "type": "string" }, "invoiceNumber": { "type": "string" }, "seller": { "type": "string" } }, "required": [] },
  "route": { "method": "POST", "path": "/api/invoices" },
  "permissions": ["EXPENSE_CLAIM:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
