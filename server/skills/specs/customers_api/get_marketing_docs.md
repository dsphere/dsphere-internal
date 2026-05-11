# get_marketing_docs

## Endpoint

`GET /api/customers/marketing-docs`

## Permission

- API module permission: `CUSTOMERS` read.
- Tenant context is required.

## Purpose

List marketing documents, optionally filtered by `customerId`.

## Usage Guidance

- Use `customerId` filter to reduce payload.

## ToolSchema

```json
{
  "name": "customers.get_marketing_docs",
  "description": "List marketing documents by optional customer filter.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" }
    },
    "required": []
  },
  "route": { "method": "GET", "path": "/api/customers/marketing-docs" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
