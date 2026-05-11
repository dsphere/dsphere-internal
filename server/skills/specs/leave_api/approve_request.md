# approve_request

## Endpoint

`POST /api/leave/requests/:id/approve`

## Permission

- API module permission: HR:EDIT.

## Purpose

Approve a pending leave request at the current approval step. This may trigger further approval steps or finalize the request.

## Usage Guidance

- Use to approve leave requests submitted by employees.
- The request must be in PENDING status.
- If there are multiple approval steps, this approves only the current step.

## ToolSchema

```json
{
  "name": "leave.approve_request",
  "description": "Approve a pending leave request at the current approval step.",
  "parameters": {
    "type": "object",
    "properties": {
      "requestId": {
        "type": "string",
        "description": "The leave request ID to approve (required)"
      },
      "comments": {
        "type": "string",
        "description": "Optional approval comments or notes"
      }
    },
    "required": ["requestId"]
  },
  "route": {
    "method": "POST",
    "path": "/api/leave/requests/:id/approve"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
