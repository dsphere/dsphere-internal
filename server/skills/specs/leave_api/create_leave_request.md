# create_leave_request

## Endpoint

`POST /api/leave/requests`

## Permission

- API module permission: HR:EDIT.

## Purpose

Submit a new leave request for approval. The request will automatically calculate duration and check available balance.

## Usage Guidance

- Use to submit a new leave request on behalf of an employee.
- Required fields: userId, leaveTypeId, startTime, endTime.
- Duration hours will be auto-calculated if not provided.
- The request goes through an approval workflow based on configured approval flows.

## ToolSchema

```json
{
  "name": "leave.create_leave_request",
  "description": "Submit a new leave request for employee approval. Auto-calculates duration and checks balance.",
  "parameters": {
    "type": "object",
    "properties": {
      "userId": {
        "type": "number",
        "description": "The user ID requesting leave (required)"
      },
      "leaveTypeId": {
        "type": "string",
        "description": "The leave type UUID to use (required)"
      },
      "startTime": {
        "type": "string",
        "description": "Leave start date/time ISO format (required, e.g. '2026-05-10T09:00:00')"
      },
      "endTime": {
        "type": "string",
        "description": "Leave end date/time ISO format (required, e.g. '2026-05-12T18:00:00')"
      },
      "durationHours": {
        "type": "number",
        "description": "Leave duration in hours. Auto-calculated from start/end if not provided."
      },
      "reason": {
        "type": "string",
        "description": "Reason or notes for the leave request"
      },
      "attachments": {
        "type": "array",
        "description": "Array of attachment objects if any supporting documents"
      }
    },
    "required": ["userId", "leaveTypeId", "startTime", "endTime"]
  },
  "route": {
    "method": "POST",
    "path": "/api/leave/requests"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
