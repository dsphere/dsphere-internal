# list_leave_types

## Endpoint

`GET /api/admin/leave/types`

## Permission

- API module permission: HR:READ.

## Purpose

List all configured leave types (categories of leave) in the system.

## Usage Guidance

- Use this to understand available leave types before creating leave requests or understanding company policy.
- Returns all leave types including their issuance and usage rules.

## ToolSchema

```json
{
  "name": "leave.list_leave_types",
  "description": "List all configured leave types (e.g. Annual Leave, Sick Leave). Use this to understand available leave categories.",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/admin/leave/types"
  },
  "permissions": [
    "HR:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
