# reject_report

## Endpoint

`POST /api/expense-reports/:id/reject`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Reject a pending expense report with an optional reason.

## Usage Guidance

- Provide `reportId`.
- Include `reason` when available to help submitter revise.

## ToolSchema

```json
{
  "name": "expense_reports.reject_report",
  "description": "Reject a pending expense report and optionally record a reason.",
  "parameters": {
    "type": "object",
    "properties": {
      "reportId": {
        "type": "number"
      },
      "reason": {
        "type": "string"
      }
    },
    "required": ["reportId"]
  },
  "route": {
    "method": "POST",
    "path": "/api/expense-reports/:id/reject"
  },
  "permissions": [
    "EXPENSE_CLAIM:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
