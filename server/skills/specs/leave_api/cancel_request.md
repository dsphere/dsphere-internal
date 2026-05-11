# cancel_request

## Endpoint

`POST /api/leave/requests/:id/cancel`

## Permission

- API module permission: HR:EDIT.

## Purpose

Cancel a pending or approved leave request. This will unfreeze any deducted leave balance.

## Usage Guidance

- Use to cancel an existing leave request (if employee needs to change dates or withdraw request).
- Only PENDING or APPROVED requests can be cancelled.
- Balance will be restored if it was previously deducted.

## ToolSchema

```json
{
  "name": "leave.cancel_request",
  "description": "Cancel a pending or approved leave request and restore any deducted balance.",
  "parameters": {
    "type": "object",
    "properties": {
      "requestId": {
        "type": "string",
        "description": "The leave request ID to cancel (required)"
      },
      "reason": {
        "type": "string",
        "description": "Reason for cancellation"
      }
    },
    "required": ["requestId"]
  },
  "route": {
    "method": "POST",
    "path": "/api/leave/requests/:id/cancel"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
