# batch_create_customers

## Endpoint

`POST /api/customers/batch`

## Permission

- API module permission: `CUSTOMERS` edit.

## Purpose

Create multiple customer records in one request.

## Usage Guidance

- Input must be a non-empty array.
- Prefer this for imports and bulk onboarding.

## ToolSchema

```json
{
  "name": "customers.batch_create_customers",
  "description": "Batch create customers.",
  "parameters": {
    "type": "object",
    "properties": {
      "customers": {
        "type": "array",
        "items": { "type": "object" }
      }
    },
    "required": ["customers"]
  },
  "route": { "method": "POST", "path": "/api/customers/batch" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
