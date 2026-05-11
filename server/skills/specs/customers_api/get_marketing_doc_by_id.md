# get_marketing_doc_by_id

## Endpoint

`GET /api/customers/marketing-docs/:id`

## Permission

- API module permission: `CUSTOMERS` read.
- Tenant context is required.

## Purpose

Fetch a single marketing document detail.

## Usage Guidance

- Use after list calls when exact doc id is known.

## ToolSchema

```json
{
  "name": "customers.get_marketing_doc_by_id",
  "description": "Get a marketing document by id.",
  "parameters": {
    "type": "object",
    "properties": {
      "documentId": { "type": "string" }
    },
    "required": ["documentId"]
  },
  "route": { "method": "GET", "path": "/api/customers/marketing-docs/:id" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
