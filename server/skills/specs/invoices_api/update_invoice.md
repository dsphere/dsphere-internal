# update_invoice

## Endpoint

`PUT /api/invoices/:id`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Update an invoice record.

## Usage Guidance

- `invoiceId` is required.

## ToolSchema

```json
{
  "name": "invoices.update_invoice",
  "description": "Update an invoice record.",
  "parameters": { "type": "object", "properties": { "invoiceId": { "type": "string" }, "notes": { "type": "string" }, "category": { "type": "string" }, "amount": { "type": "number" }, "invoiceDate": { "type": "string" }, "invoiceNumber": { "type": "string" }, "seller": { "type": "string" } }, "required": ["invoiceId"] },
  "route": { "method": "PUT", "path": "/api/invoices/:id" },
  "permissions": ["EXPENSE_CLAIM:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
