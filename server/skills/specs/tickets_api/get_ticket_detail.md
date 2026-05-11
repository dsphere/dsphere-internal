# get_ticket_detail

## Endpoint

`GET /api/tickets/:id`

## Permission

- API module permission: TICKETS:READ.

## Purpose

获取单个工单详情，需在本人负责/创建/关注范围内。用于「工单 #123 详情/某工单的完整信息」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.get_ticket_detail",
  "description": "获取单个工单详情，需在本人负责/创建/关注范围内。用于「工单 #123 详情/某工单的完整信息」。",
  "parameters": {
    "type": "object",
    "properties": {
      "ticketId": {
        "type": "string",
        "description": "工单ID（数字字符串）"
      }
    },
    "required": [
      "ticketId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/tickets/:id"
  },
  "permissions": [
    "TICKETS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
