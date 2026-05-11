# search_tickets

## Endpoint

`GET /api/tickets/v2`

## Permission

- API module permission: TICKETS:READ.

## Purpose

按关键词或客户搜索工单，归属与 list_my_tickets 一致。用于「搜索/查找/包含某关键词」等意图。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.search_tickets",
  "description": "按关键词或客户搜索工单，归属与 list_my_tickets 一致。用于「搜索/查找/包含某关键词」等意图。",
  "parameters": {
    "type": "object",
    "properties": {
      "query": {
        "type": "string",
        "description": "搜索关键词（必填）"
      },
      "ownership": {
        "type": "string",
        "enum": [
          "assigned",
          "created",
          "watching",
          "involved",
          "all"
        ],
        "description": "归属"
      },
      "filters": {
        "type": "object",
        "properties": {
          "customerId": {
            "type": "string"
          },
          "statuses": {
            "type": "array",
            "items": {
              "type": "string",
              "enum": [
                "Open",
                "In Progress",
                "Pending Customer",
                "Paused",
                "Resolved",
                "Closed"
              ]
            }
          },
          "priorities": {
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        }
      },
      "page": {
        "type": "number"
      },
      "pageSize": {
        "type": "number",
        "description": "1-200"
      }
    },
    "required": [
      "query"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/tickets/v2"
  },
  "permissions": [
    "TICKETS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
