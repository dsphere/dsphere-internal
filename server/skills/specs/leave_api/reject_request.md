# reject_request

## Endpoint

`POST /api/leave/requests/:id/reject`

## Permission

- API module permission: HR:EDIT.

## Purpose

Reject a pending leave request. Any frozen leave balance will be restored to the employee.

## Usage Guidance

- Use to reject leave requests that don't meet policy requirements or are incomplete.
- The request must be in PENDING status.
- Balance will be unfrozen if previously frozen.

## ToolSchema

```json
{
  "name": "leave.reject_request",
  "description": "Reject a pending leave request and restore any frozen balance.",
  "parameters": {
    "type": "object",
    "properties": {
      "requestId": {
        "type": "string",
        "description": "The leave request ID to reject (required)"
      },
      "comments": {
        "type": "string",
        "description": "Reason for rejection"
      }
    },
    "required": ["requestId"]
  },
  "route": {
    "method": "POST",
    "path": "/api/leave/requests/:id/reject"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
