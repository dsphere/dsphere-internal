# list_invoices

## Endpoint

`GET /api/invoices`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

List invoices with optional filters.

## Usage Guidance

- Use before update to resolve `invoiceId`.

## ToolSchema

```json
{
  "name": "invoices.list_invoices",
  "description": "List invoices with optional filters.",
  "parameters": { "type": "object", "properties": { "customerId": { "type": "number" }, "status": { "type": "string" } }, "required": [] },
  "route": { "method": "GET", "path": "/api/invoices" },
  "permissions": ["EXPENSE_CLAIM:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
