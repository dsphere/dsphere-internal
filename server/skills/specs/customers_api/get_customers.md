# get_customers

## Endpoint

`GET /api/customers`

## Permission

- API module permission: `CUSTOMERS` read.

## Purpose

List customers with pagination, search, status, and sorting.

## Usage Guidance

- Use this as the first step to locate target customers.
- Provide narrow search keywords before write operations.

## ToolSchema

```json
{
  "name": "customers.list_customers",
  "description": "List customers with search, status, sorting, and pagination.",
  "parameters": {
    "type": "object",
    "properties": {
      "search": { "type": "string" },
      "status": { "type": "string" },
      "sortBy": { "type": "string", "enum": ["updated_at", "created_at", "company_name", "status", "following_sales_member"] },
      "sortDir": { "type": "string", "enum": ["asc", "desc"] },
      "page": { "type": "number" },
      "limit": { "type": "number" }
    },
    "required": []
  },
  "route": { "method": "GET", "path": "/api/customers" },
  "permissions": ["CUSTOMERS:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
