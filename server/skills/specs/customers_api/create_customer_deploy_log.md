# create_customer_deploy_log

## Endpoint

`POST /api/customers/:id/deploy-logs`

## Permission

- API module permission: `CUSTOMERS` edit.

## Purpose

Create one deployment log under a customer.

## Usage Guidance

- Ensure required deployment fields are present based on current UI flow.

## ToolSchema

```json
{
  "name": "customers.create_customer_deploy_log",
  "description": "Create a customer deployment log.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" },
      "title": { "type": "string" },
      "content": { "type": "string" },
      "environment": { "type": "string" },
      "version": { "type": "string" },
      "deployDate": { "type": "string" },
      "status": { "type": "string" }
    },
    "required": ["customerId", "title"]
  },
  "route": { "method": "POST", "path": "/api/customers/:id/deploy-logs" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
