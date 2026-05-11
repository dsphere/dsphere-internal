# get_customer_interactions

## Endpoint

`GET /api/customers/:id/interactions`

## Permission

- API module permission: `CUSTOMERS` read.

## Purpose

Fetch interaction history for one customer.

## Usage Guidance

- Use to build customer timeline or context before write actions.

## ToolSchema

```json
{
  "name": "customers.get_customer_interactions",
  "description": "Get interaction history for a customer.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" }
    },
    "required": ["customerId"]
  },
  "route": { "method": "GET", "path": "/api/customers/:id/interactions" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
