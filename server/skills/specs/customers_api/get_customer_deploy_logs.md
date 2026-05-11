# get_customer_deploy_logs

## Endpoint

`GET /api/customers/:id/deploy-logs`

## Permission

- API module permission: `CUSTOMERS` read.

## Purpose

List deployment logs for one customer.

## Usage Guidance

- Use as context before adding new deployment records.

## ToolSchema

```json
{
  "name": "customers.get_customer_deploy_logs",
  "description": "List deployment logs for a customer.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" }
    },
    "required": ["customerId"]
  },
  "route": { "method": "GET", "path": "/api/customers/:id/deploy-logs" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
