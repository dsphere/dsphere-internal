# get_ticket_activity

## Endpoint

`GET /api/tickets/:id/events`

## Permission

- API module permission: TICKETS:READ.

## Purpose

获取工单动态/进展：事件与评论。用于「工单 #123 的最近动态/进展/评论」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.get_ticket_activity",
  "description": "获取工单动态/进展：事件与评论。用于「工单 #123 的最近动态/进展/评论」。",
  "parameters": {
    "type": "object",
    "properties": {
      "ticketId": {
        "type": "string",
        "description": "工单ID"
      },
      "include": {
        "type": "array",
        "items": {
          "type": "string",
          "enum": [
            "events",
            "comments"
          ]
        },
        "description": "默认 events 与 comments"
      },
      "limit": {
        "type": "number",
        "description": "1-200，默认50"
      }
    },
    "required": [
      "ticketId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/tickets/:id/events"
  },
  "permissions": [
    "TICKETS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
