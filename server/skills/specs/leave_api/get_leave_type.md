# get_leave_type

## Endpoint

`GET /api/admin/leave/types/:id`

## Permission

- API module permission: HR:READ.

## Purpose

Get detailed information about a specific leave type by its ID.

## Usage Guidance

- Use after listing leave types to get detailed rules for a specific leave type.
- Returns full issuance_rules and usage_rules JSON structures.

## ToolSchema

```json
{
  "name": "leave.get_leave_type",
  "description": "Get detailed information about a specific leave type including its issuance and usage rules.",
  "parameters": {
    "type": "object",
    "properties": {
      "leaveTypeId": {
        "type": "string",
        "description": "The unique identifier of the leave type (UUID format)"
      }
    },
    "required": ["leaveTypeId"]
  },
  "route": {
    "method": "GET",
    "path": "/api/admin/leave/types/:id"
  },
  "permissions": [
    "HR:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
