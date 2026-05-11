# generate_report_pdf

## Endpoint

`GET /api/expense-reports/:id/pdf`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

Generate and download PDF summary for an expense report.

## Usage Guidance

- Provide `reportId`.
- Use this when user asks for printable/exportable report files.

## ToolSchema

```json
{
  "name": "expense_reports.generate_report_pdf",
  "description": "Get the downloadable PDF endpoint for an expense report.",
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
    "path": "/api/expense-reports/:id/pdf"
  },
  "permissions": [
    "EXPENSE_CLAIM:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
