# update_leave_type_status

## Endpoint

`PUT /api/admin/leave/types/:id/status`

## Permission

- API module permission: HR:EDIT.

## Purpose

Quickly update only the status (ACTIVE/INACTIVE) of a leave type without modifying other settings.

## Usage Guidance

- Use to activate or deactivate a leave type without changing its configuration.
- Deactivating a leave type prevents new leave requests of that type.

## ToolSchema

```json
{
  "name": "leave.update_leave_type_status",
  "description": "Update only the status (ACTIVE or INACTIVE) of a leave type.",
  "parameters": {
    "type": "object",
    "properties": {
      "leaveTypeId": {
        "type": "string",
        "description": "The unique identifier of the leave type (required)"
      },
      "status": {
        "type": "string",
        "enum": ["ACTIVE", "INACTIVE"],
        "description": "New status value (required)"
      }
    },
    "required": ["leaveTypeId", "status"]
  },
  "route": {
    "method": "PUT",
    "path": "/api/admin/leave/types/:id/status"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
