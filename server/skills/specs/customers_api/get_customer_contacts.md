# get_customer_contacts

## Endpoint

`GET /api/customers/:id/contacts`

## Permission

- API module permission: `CUSTOMERS` read.

## Purpose

Fetch contact list for one customer.

## Usage Guidance

- Use this before follow-up actions when contact confirmation is needed.

## ToolSchema

```json
{
  "name": "customers.get_customer_contacts",
  "description": "Get customer contacts by customer id.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" }
    },
    "required": ["customerId"]
  },
  "route": { "method": "GET", "path": "/api/customers/:id/contacts" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
