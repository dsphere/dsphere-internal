# create_ticket

## Endpoint

`POST /api/tickets`

## Permission

- API module permission: TICKETS:EDIT.

## Purpose

Create a new ticket (requires API_TICKETS_EDIT and AI assistant update access on Tickets component).

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.create_ticket",
  "description": "Create a new ticket (requires API_TICKETS_EDIT and AI assistant update access on Tickets component).",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": {
        "type": "string",
        "description": "Customer ID (required)"
      },
      "title": {
        "type": "string",
        "description": "Ticket title (required)"
      },
      "description": {
        "type": "string",
        "description": "Ticket description"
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
      "assignedTo": {
        "type": "number",
        "description": "Assignee user id"
      },
      "impact": {
        "type": "string",
        "enum": [
          "High",
          "Medium",
          "Low"
        ]
      },
      "urgency": {
        "type": "string",
        "enum": [
          "High",
          "Medium",
          "Low"
        ]
      },
      "environment": {
        "type": "string"
      },
      "productModule": {
        "type": "string"
      }
    },
    "required": [
      "customerId",
      "title"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/tickets"
  },
  "permissions": [
    "TICKETS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
