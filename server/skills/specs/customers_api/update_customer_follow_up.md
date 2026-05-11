# update_customer_follow_up

## Endpoint

`PUT /api/customers/:id/follow-ups/:followUpId`

## Permission

- API module permission: `CUSTOMERS` edit.

## Purpose

Update one follow-up record.

## Usage Guidance

- Resolve `followUpId` via list first.
- Keep payload minimal to the user-requested changes.

## ToolSchema

```json
{
  "name": "customers.update_follow_up",
  "description": "Update a customer follow-up.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" },
      "followUpId": { "type": "string" },
      "description": { "type": "string" },
      "type": { "type": "string" }
    },
    "required": ["customerId", "followUpId", "description"]
  },
  "route": { "method": "PUT", "path": "/api/customers/:id/follow-ups/:followUpId" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
