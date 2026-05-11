# update_customer_deploy_log

## Endpoint

`PUT /api/customers/:id/deploy-logs/:logId`

## Permission

- API module permission: `CUSTOMERS` edit.

## Purpose

Update one deployment log record.

## Usage Guidance

- Resolve `logId` from list endpoint first.

## ToolSchema

```json
{
  "name": "customers.update_customer_deploy_log",
  "description": "Update a customer deployment log.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" },
      "logId": { "type": "string" },
      "title": { "type": "string" },
      "content": { "type": "string" },
      "environment": { "type": "string" },
      "version": { "type": "string" },
      "deployDate": { "type": "string" },
      "status": { "type": "string" }
    },
    "required": ["logId"]
  },
  "route": { "method": "PUT", "path": "/api/customers/:id/deploy-logs/:logId" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
