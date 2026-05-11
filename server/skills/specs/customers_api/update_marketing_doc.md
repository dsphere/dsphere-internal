# update_marketing_doc

## Endpoint

`PUT /api/customers/marketing-docs/:id`

## Permission

- API module permission: `CUSTOMERS` edit.
- Tenant context is required.

## Purpose

Update marketing document metadata.

## Usage Guidance

- Only send fields that need to be changed.

## ToolSchema

```json
{
  "name": "customers.update_marketing_doc",
  "description": "Update marketing document metadata.",
  "parameters": {
    "type": "object",
    "properties": {
      "documentId": { "type": "string" },
      "name": { "type": "string" },
      "type": { "type": "string" },
      "url": { "type": "string" },
      "comments": { "type": "string" },
      "customerId": { "type": "string" }
    },
    "required": ["documentId"]
  },
  "route": { "method": "PUT", "path": "/api/customers/marketing-docs/:id" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
