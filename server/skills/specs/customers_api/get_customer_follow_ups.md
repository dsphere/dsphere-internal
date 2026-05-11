# get_customer_follow_ups

## Endpoint

`GET /api/customers/:id/follow-ups`

## Permission

- API module permission: `CUSTOMERS` read.

## Purpose

List follow-up records for one customer.

## Usage Guidance

- Use this before updating a follow-up to resolve `followUpId`.

## ToolSchema

```json
{
  "name": "customers.list_follow_ups",
  "description": "List follow-up records for one customer.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" }
    },
    "required": ["customerId"]
  },
  "route": { "method": "GET", "path": "/api/customers/:id/follow-ups" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
