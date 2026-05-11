# list_tasks

## Endpoint

`GET /api/rd-tasks`

## Permission

- API module permission: RD_PROJECTS:READ.

## Purpose

列出 R&D 任务（需 API_RD_PROJECTS_READ）；范围与同模块 HTTP 一致：可限定 projectId，支持关键词 q 与分页。用于「某项目的任务/搜任务」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "rd_projects.list_tasks",
  "description": "列出 R&D 任务（需 API_RD_PROJECTS_READ）；范围与同模块 HTTP 一致：可限定 projectId，支持关键词 q 与分页。用于「某项目的任务/搜任务」。",
  "parameters": {
    "type": "object",
    "properties": {
      "projectId": {
        "type": "string",
        "description": "可选，项目 UUID；不传则跨可访问项目"
      },
      "q": {
        "type": "string",
        "description": "可选，标题/描述等关键词搜索"
      },
      "status": {
        "type": "string",
        "description": "可选，任务状态筛选"
      },
      "priority": {
        "type": "string",
        "description": "可选，优先级筛选"
      },
      "page": {
        "type": "number",
        "description": "页码，默认1"
      },
      "limit": {
        "type": "number",
        "description": "每页条数，默认30，最大100"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/rd-tasks"
  },
  "permissions": [
    "RD_PROJECTS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
