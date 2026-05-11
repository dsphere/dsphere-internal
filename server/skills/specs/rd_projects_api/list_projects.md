# list_projects

## Endpoint

`GET /api/rd-projects`

## Permission

- API module permission: RD_PROJECTS:READ.

## Purpose

列出当前用户有权限的 R&D 项目（需 API_RD_PROJECTS_READ）。用于「有哪些研发项目/项目列表」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "rd_projects.list_projects",
  "description": "列出当前用户有权限的 R&D 项目（需 API_RD_PROJECTS_READ）。用于「有哪些研发项目/项目列表」。",
  "parameters": {
    "type": "object",
    "properties": {
      "limit": {
        "type": "number",
        "description": "返回条数上限，默认30，最大100"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/rd-projects"
  },
  "permissions": [
    "RD_PROJECTS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
