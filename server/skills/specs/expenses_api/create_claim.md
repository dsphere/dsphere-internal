# create_claim

## Endpoint

`POST /api/expenses`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Create an expense claim.

## Usage Guidance

- Provide `amount`; fill category/date fields when available.

## ToolSchema

```json
{
  "name": "expenses.create_claim",
  "description": "Create an expense claim.",
  "parameters": { "type": "object", "properties": { "amount": { "type": "number" }, "description": { "type": "string" }, "category": { "type": "string" }, "subcategory": { "type": "string" }, "city": { "type": "string" }, "expenseDate": { "type": "string" } }, "required": ["amount"] },
  "route": { "method": "POST", "path": "/api/expenses" },
  "permissions": ["EXPENSE_CLAIM:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
