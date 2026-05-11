# submit_report

## Endpoint

`POST /api/expense-reports/:id/submit`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Submit a draft or rejected expense report into approval workflow.

## Usage Guidance

- Provide `reportId`.
- Use this only when the report is ready for approval.

## ToolSchema

```json
{
  "name": "expense_reports.submit_report",
  "description": "Submit an expense report to approval workflow.",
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
    "method": "POST",
    "path": "/api/expense-reports/:id/submit"
  },
  "permissions": [
    "EXPENSE_CLAIM:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
