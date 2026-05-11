# get_report_invoices

## Endpoint

`GET /api/expense-reports/:id/invoices`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

Get invoice details linked to an expense report.

## Usage Guidance

- Provide `reportId`.
- Use this before approval actions to validate invoice context.

## ToolSchema

```json
{
  "name": "expense_reports.get_report_invoices",
  "description": "Get invoices attached to an expense report.",
  "parameters": {
    "type": "object",
    "properties": {
      "reportId": {
        "type": "number"
      }
    },
    "required": ["reportId"]
  },
  "route": {
    "method": "GET",
    "path": "/api/expense-reports/:id/invoices"
  },
  "permissions": [
    "EXPENSE_CLAIM:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
