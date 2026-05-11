# update_claim

## Endpoint

`PUT /api/expenses/:id`

## Permission

- API module permission: `EXPENSE_CLAIM:EDIT`.

## Purpose

Update an expense claim.

## Usage Guidance

- `claimId` is required.

## ToolSchema

```json
{
  "name": "expenses.update_claim",
  "description": "Update an expense claim.",
  "parameters": { "type": "object", "properties": { "claimId": { "type": "string" }, "amount": { "type": "number" }, "description": { "type": "string" }, "category": { "type": "string" }, "expenseDate": { "type": "string" }, "receiptUrl": { "type": "string" }, "status": { "type": "string" } }, "required": ["claimId"] },
  "route": { "method": "PUT", "path": "/api/expenses/:id" },
  "permissions": ["EXPENSE_CLAIM:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
