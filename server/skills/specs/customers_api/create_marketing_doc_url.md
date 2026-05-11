# create_marketing_doc_url

## Endpoint

`POST /api/customers/marketing-docs/url`

## Permission

- API module permission: `CUSTOMERS` edit.
- Tenant context is required.

## Purpose

Create a marketing document that references an external URL.

## Usage Guidance

- Use this when source material is already hosted.

## ToolSchema

```json
{
  "name": "customers.create_marketing_doc_url",
  "description": "Create a marketing document using an external URL.",
  "parameters": {
    "type": "object",
    "properties": {
      "name": { "type": "string" },
      "type": { "type": "string" },
      "url": { "type": "string" },
      "comments": { "type": "string" },
      "customerId": { "type": "string" }
    },
    "required": ["name", "type", "url"]
  },
  "route": { "method": "POST", "path": "/api/customers/marketing-docs/url" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
