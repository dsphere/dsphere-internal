# update_ticket

## Endpoint

`PUT /api/tickets/:id`

## Permission

- API module permission: TICKETS:EDIT.

## Purpose

更新工单字段。用于「更新工单标题/状态/优先级/处理结论/负责人」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.update_ticket",
  "description": "更新工单字段。用于「更新工单标题/状态/优先级/处理结论/负责人」。",
  "parameters": {
    "type": "object",
    "properties": {
      "ticketId": {
        "type": "string",
        "description": "工单 ID（必填）"
      },
      "customerId": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "status": {
        "type": "string",
        "enum": [
          "Open",
          "In Progress",
          "Pending Customer",
          "Paused",
          "Resolved",
          "Closed"
        ]
      },
      "priority": {
        "type": "string",
        "enum": [
          "Urgent",
          "High",
          "Medium",
          "Low"
        ]
      },
      "category": {
        "type": "string"
      },
      "affectRange": {
        "type": "string"
      },
      "assignedTo": {
        "type": "number"
      },
      "impact": {
        "type": "string"
      },
      "urgency": {
        "type": "string"
      },
      "environment": {
        "type": "string"
      },
      "productModule": {
        "type": "string"
      },
      "rootCause": {
        "type": "string"
      },
      "resolutionSummary": {
        "type": "string"
      },
      "projectId": {
        "type": "string"
      },
      "reason": {
        "type": "string"
      },
      "pauseReason": {
        "type": "string"
      }
    },
    "required": [
      "ticketId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/tickets/:id"
  },
  "permissions": [
    "TICKETS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
