# list_my_sla_risks

## Endpoint

`GET /api/tickets/v2`

## Permission

- API module permission: TICKETS:READ.

## Purpose

列出我的 SLA 风险工单：已逾期与即将到期。用于「逾期/快到期/超时/SLA」等意图。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tickets.list_my_sla_risks",
  "description": "列出我的 SLA 风险工单：已逾期与即将到期。用于「逾期/快到期/超时/SLA」等意图。",
  "parameters": {
    "type": "object",
    "properties": {
      "ownership": {
        "type": "string",
        "enum": [
          "assigned",
          "involved"
        ],
        "description": "归属"
      },
      "slaType": {
        "type": "string",
        "enum": [
          "first_response",
          "resolution"
        ],
        "description": "SLA 类型"
      },
      "windowHours": {
        "type": "number",
        "description": "即将到期的窗口（小时），1-720，默认48"
      },
      "includeOverdue": {
        "type": "boolean",
        "description": "是否包含已逾期，默认 true"
      },
      "page": {
        "type": "number"
      },
      "pageSize": {
        "type": "number",
        "description": "1-200"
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
