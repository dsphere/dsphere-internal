# create_advance

## Endpoint

`POST /api/finance/employee-loans/advances`

## ToolSchema

```json
{
  "name": "loans_writeoffs.create_advance",
  "description": "Create an employee loan advance.",
  "parameters": { "type": "object", "properties": { "amount": { "type": "number" }, "currency": { "type": "string" }, "purpose": { "type": "string" }, "repaymentNote": { "type": "string" }, "invoiceFileIds": { "type": "array" }, "counterpartyEntityId": { "type": "string" }, "counterpartyAccountId": { "type": "string" } }, "required": ["amount"] },
  "route": { "method": "POST", "path": "/api/finance/employee-loans/advances" },
  "permissions": ["EXPENSE_CLAIM:EDIT", "APPROVAL_CENTER:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
