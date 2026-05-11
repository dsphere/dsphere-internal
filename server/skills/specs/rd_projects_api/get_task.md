# get_task

## Endpoint

`GET /api/rd-tasks/:id`

## Permission

- API module permission: RD_PROJECTS:READ.

## Purpose

获取单个 R&D 任务详情（需 API_RD_PROJECTS_READ，且任务所属项目在可访问范围内）。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "rd_projects.get_task",
  "description": "获取单个 R&D 任务详情（需 API_RD_PROJECTS_READ，且任务所属项目在可访问范围内）。",
  "parameters": {
    "type": "object",
    "properties": {
      "taskId": {
        "type": "string",
        "description": "任务 ID（UUID）"
      }
    },
    "required": [
      "taskId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/rd-tasks/:id"
  },
  "permissions": [
    "RD_PROJECTS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
