# get_customer_directory

## Endpoint

`GET /api/customers/directory`

## Permission

- API module permission: `CUSTOMERS` read.

## Purpose

Return light customer directory rows, optionally filtered by ids.

## Usage Guidance

- Use when only id/name/logo is needed.
- Prefer this over full details for lightweight lookups.

## ToolSchema

```json
{
  "name": "customers.get_customer_directory",
  "description": "Get lightweight customer directory rows by ids.",
  "parameters": {
    "type": "object",
    "properties": {
      "ids": { "type": "string", "description": "Comma-separated numeric ids." }
    },
    "required": []
  },
  "route": { "method": "GET", "path": "/api/customers/directory" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
