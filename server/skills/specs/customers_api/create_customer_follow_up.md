# create_customer_follow_up

## Endpoint

`POST /api/customers/:id/follow-ups`

## Permission

- API module permission: `CUSTOMERS` edit.

## Purpose

Create a follow-up record for one customer.

## Usage Guidance

- `description` is required.
- Use type `Update` when caller does not provide a specific type.

## ToolSchema

```json
{
  "name": "customers.create_follow_up",
  "description": "Create a customer follow-up.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" },
      "description": { "type": "string" },
      "type": { "type": "string" }
    },
    "required": ["customerId", "description"]
  },
  "route": { "method": "POST", "path": "/api/customers/:id/follow-ups" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
