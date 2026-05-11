# list_my_tickets

## Endpoint

`GET /api/tickets/v2`

## Permission

- API module permission: TICKETS:READ.

## Purpose

分页列出工单列表，支持按归属(负责/创建/关注/参与/全部可访问)、状态、优先级、时间范围筛选与排序。用于「给我列表/展开明细/按条件筛选」等意图。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.list_my_tickets",
  "description": "分页列出工单列表，支持按归属(负责/创建/关注/参与/全部可访问)、状态、优先级、时间范围筛选与排序。用于「给我列表/展开明细/按条件筛选」等意图。",
  "parameters": {
    "type": "object",
    "properties": {
      "ownership": {
        "type": "string",
        "enum": [
          "assigned",
          "created",
          "watching",
          "involved",
          "all"
        ],
        "description": "归属：assigned=我负责的，created=我创建的，watching=我关注的，involved=我参与的（负责/创建/关注），all=当前权限可访问的全部工单"
      },
      "filters": {
        "type": "object",
        "properties": {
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
            },
            "description": "状态筛选，与工单状态枚举一致"
          },
          "priorities": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "优先级筛选"
          },
          "customerId": {
            "type": "string",
            "description": "客户ID"
          },
          "q": {
            "type": "string",
            "description": "关键词搜索"
          }
        }
      },
      "timeRange": {
        "type": "object",
        "properties": {
          "preset": {
            "type": "string",
            "enum": [
              "any",
              "last_7_days",
              "this_week",
              "this_month",
              "custom"
            ],
            "description": "时间范围预设"
          },
          "from": {
            "type": "string",
            "description": "ISO8601，preset=custom时必填"
          },
          "to": {
            "type": "string",
            "description": "ISO8601，preset=custom时必填"
          },
          "field": {
            "type": "string",
            "enum": [
              "updatedAt",
              "createdAt",
              "resolvedAt",
              "closedAt"
            ],
            "description": "按哪个时间字段"
          }
        }
      },
      "sort": {
        "type": "object",
        "properties": {
          "by": {
            "type": "string",
            "enum": [
              "updatedAt",
              "createdAt",
              "priority",
              "status",
              "sla"
            ],
            "description": "排序字段"
          },
          "dir": {
            "type": "string",
            "enum": [
              "asc",
              "desc"
            ],
            "description": "排序方向"
          }
        }
      },
      "page": {
        "type": "number",
        "description": "页码，从1开始"
      },
      "pageSize": {
        "type": "number",
        "description": "每页条数，1-200"
      }
    },
    "required": []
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
