# add_ticket_comment

## Endpoint

`POST /api/ticket-comments`

## Permission

- API module permission: TICKETS:EDIT.

## Purpose

Add a comment to an existing ticket (requires API_TICKETS_EDIT and user involvement in the ticket).

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.add_ticket_comment",
  "description": "Add a comment to an existing ticket (requires API_TICKETS_EDIT and user involvement in the ticket).",
  "parameters": {
    "type": "object",
    "properties": {
      "ticketId": {
        "type": "string",
        "description": "Ticket id (required)"
      },
      "content": {
        "type": "string",
        "description": "Comment content (required)"
      }
    },
    "required": [
      "ticketId",
      "content"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/ticket-comments"
  },
  "permissions": [
    "TICKETS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
