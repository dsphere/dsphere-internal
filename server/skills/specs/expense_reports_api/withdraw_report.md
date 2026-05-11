# withdraw_report

## Endpoint

`POST /api/expense-reports/:id/withdraw`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Withdraw a submitted expense report back to draft.

## Usage Guidance

- Use when the submitter needs to pull back a submitted report.
- Provide `reportId`.

## ToolSchema

```json
{
  "name": "expense_reports.withdraw_report",
  "description": "Withdraw a submitted expense report back to draft state.",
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
    "path": "/api/expense-reports/:id/withdraw"
  },
  "permissions": [
    "EXPENSE_CLAIM:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
