# list_reports

## Endpoint

`GET /api/expense-reports`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

List expense reports for the current user context with pagination and tab filtering.

## Usage Guidance

- Use this first to find `reportId`, status, and approver context.
- `tab` supports `my` and `approval`.
- Use `search` for title/description/name fuzzy matching.

## ToolSchema

```json
{
  "name": "expense_reports.list_reports",
  "description": "List expense reports with pagination and optional tab/search filters.",
  "parameters": {
    "type": "object",
    "properties": {
      "page": {
        "type": "number"
      },
      "limit": {
        "type": "number"
      },
      "search": {
        "type": "string"
      },
      "tab": {
        "type": "string",
        "enum": ["my", "approval"]
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/expense-reports"
  },
  "permissions": [
    "EXPENSE_CLAIM:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
