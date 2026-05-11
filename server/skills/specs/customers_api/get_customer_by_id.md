# get_customer_by_id

## Endpoint

`GET /api/customers/:id`

## Permission

- API module permission: `CUSTOMERS` read.

## Purpose

Fetch a single customer detail record.

## Usage Guidance

- Use this before update actions when user asks to edit specific fields.
- Pass canonical numeric `customerId`.

## ToolSchema

```json
{
  "name": "customers.get_customer",
  "description": "Get a single customer detail by id.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string", "description": "Customer id." }
    },
    "required": ["customerId"]
  },
  "route": { "method": "GET", "path": "/api/customers/:id" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
