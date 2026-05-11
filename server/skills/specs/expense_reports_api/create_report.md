# create_report

## Endpoint

`POST /api/expense-reports`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Create a new expense report draft from selected claims and/or invoices.

## Usage Guidance

- Provide a clear `title`.
- Include at least one of `claimIds` or `invoiceIds`.
- Use list/read tools first when you need to confirm IDs.

## ToolSchema

```json
{
  "name": "expense_reports.create_report",
  "description": "Create a draft expense report from claims and/or invoices.",
  "parameters": {
    "type": "object",
    "properties": {
      "title": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "claimIds": {
        "type": "array",
        "items": {
          "type": "number"
        }
      },
      "invoiceIds": {
        "type": "array",
        "items": {
          "type": "number"
        }
      }
    },
    "required": ["title"]
  },
  "route": {
    "method": "POST",
    "path": "/api/expense-reports"
  },
  "permissions": [
    "EXPENSE_CLAIM:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
