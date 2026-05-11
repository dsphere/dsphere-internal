# get_report_bank_account

## Endpoint

`GET /api/expense-reports/:id/bank-account`

## Permission

- API module permission: `EXPENSE_CLAIM:READ`.

## Purpose

Get bank account information associated with the report submitter.

## Usage Guidance

- Provide `reportId`.
- Use this for payment confirmation and disbursement checks.

## ToolSchema

```json
{
  "name": "expense_reports.get_report_bank_account",
  "description": "Get bank account details for the report submitter.",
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
    "path": "/api/expense-reports/:id/bank-account"
  },
  "permissions": [
    "EXPENSE_CLAIM:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
