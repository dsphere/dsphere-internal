# approve_report

## Endpoint

`POST /api/expense-reports/:id/approve`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Approve a pending expense report at the current approval step.

## Usage Guidance

- Provide `reportId`.
- Use after reviewing report details and invoices.

## ToolSchema

```json
{
  "name": "expense_reports.approve_report",
  "description": "Approve a pending expense report.",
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
    "path": "/api/expense-reports/:id/approve"
  },
  "permissions": [
    "EXPENSE_CLAIM:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
