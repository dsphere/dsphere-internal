# get_report_approval_actors

## Endpoint

`GET /api/expense-reports/:id/approval-actors`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

Get approval chain actor details for an expense report.

## Usage Guidance

- Provide `reportId`.
- Use to explain who approved/rejected and who is currently responsible.

## ToolSchema

```json
{
  "name": "expense_reports.get_report_approval_actors",
  "description": "Get approval actor details for an expense report.",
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
    "path": "/api/expense-reports/:id/approval-actors"
  },
  "permissions": [
    "EXPENSE_CLAIM:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
