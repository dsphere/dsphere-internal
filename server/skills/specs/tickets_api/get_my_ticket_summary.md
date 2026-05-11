# get_my_ticket_summary

## Endpoint

`GET /api/tickets/v2/dashboard-stats`

## Permission

- API module permission: TICKETS:READ.

## Purpose

获取工单概览统计：总数、未关闭、逾期、即将到期、按状态/优先级/客户分布等。用于「有多少/本周情况/逾期/汇总」等意图。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.get_my_ticket_summary",
  "description": "获取工单概览统计：总数、未关闭、逾期、即将到期、按状态/优先级/客户分布等。用于「有多少/本周情况/逾期/汇总」等意图。",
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
            "description": "ISO8601"
          },
          "to": {
            "type": "string",
            "description": "ISO8601"
          },
          "field": {
            "type": "string",
            "enum": [
              "updatedAt",
              "createdAt",
              "resolvedAt",
              "closedAt"
            ]
          }
        }
      },
      "slaWindowHours": {
        "type": "number",
        "description": "即将到期的时间窗口（小时），默认48"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/tickets/v2/dashboard-stats"
  },
  "permissions": [
    "TICKETS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
