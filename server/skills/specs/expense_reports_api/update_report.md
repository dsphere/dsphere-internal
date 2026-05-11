# update_report

## Endpoint

`PUT /api/expense-reports/:id`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Update editable fields of a draft expense report.

## Usage Guidance

- This is for draft reports only.
- Provide `reportId` and any fields to change (`title`, `description`).

## ToolSchema

```json
{
  "name": "expense_reports.update_report",
  "description": "Update title or description of a draft expense report.",
  "parameters": {
    "type": "object",
    "properties": {
      "reportId": {
        "type": "number"
      },
      "title": {
        "type": "string"
      },
      "description": {
        "type": "string"
      }
    },
    "required": ["reportId"]
  },
  "route": {
    "method": "PUT",
    "path": "/api/expense-reports/:id"
  },
  "permissions": [
    "EXPENSE_CLAIM:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
