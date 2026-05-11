# list_my_requests

## Endpoint

`GET /api/leave/my-requests`

## Permission

- API module permission: HR:READ.

## Purpose

List all leave requests for the current authenticated user.

## Usage Guidance

- Use to check an employee's own leave request history and status.
- Returns all requests regardless of status (pending, approved, rejected, cancelled).

## ToolSchema

```json
{
  "name": "leave.list_my_requests",
  "description": "List all leave requests for the current authenticated user.",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/leave/my-requests"
  },
  "permissions": [
    "HR:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
