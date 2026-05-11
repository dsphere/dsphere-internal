# create_marketing_doc_upload

## Endpoint

`POST /api/customers/marketing-docs/upload`

## Permission

- API module permission: `CUSTOMERS` edit.
- Tenant context is required.

## Purpose

Create a marketing document by uploading a file.

## Usage Guidance

- Requires multipart form with `file`.
- Use URL variant when no file upload is needed.

## ToolSchema

```json
{
  "name": "customers_api.create_marketing_doc_upload",
  "description": "Create a marketing document by file upload.",
  "parameters": {
    "type": "object",
    "properties": {
      "name": { "type": "string" },
      "type": { "type": "string" },
      "comments": { "type": "string" },
      "customerId": { "type": "string" },
      "file": { "type": "string", "description": "Binary/multipart file placeholder." }
    },
    "required": ["name", "type", "file"]
  },
  "route": { "method": "POST", "path": "/api/customers/marketing-docs/upload" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": false
}
```
