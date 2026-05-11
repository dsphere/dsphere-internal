# create_task

## Endpoint

`POST /api/rd-tasks`

## Permission

- API module permission: RD_PROJECTS:EDIT.

## Purpose

创建 R&D 任务（需 API_RD_PROJECTS_EDIT；若指定 projectId 须对该项目有成员/负责人等访问权限）。用于「建一个研发任务/BUG/需求任务」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "rd_projects.create_task",
  "description": "创建 R&D 任务（需 API_RD_PROJECTS_EDIT；若指定 projectId 须对该项目有成员/负责人等访问权限）。用于「建一个研发任务/BUG/需求任务」。",
  "parameters": {
    "type": "object",
    "properties": {
      "projectId": {
        "type": "string",
        "description": "可选，所属 R&D 项目 UUID"
      },
      "title": {
        "type": "string",
        "description": "任务标题（必填）"
      },
      "description": {
        "type": "string",
        "description": "描述"
      },
      "expectation": {
        "type": "string",
        "description": "验收期望"
      },
      "status": {
        "type": "string",
        "description": "状态，默认 Open"
      },
      "priority": {
        "type": "string",
        "description": "优先级，默认 Medium"
      },
      "category": {
        "type": "string",
        "description": "分类，默认 Dev Task"
      },
      "assignedTo": {
        "type": "number",
        "description": "负责人用户 ID"
      },
      "dueDate": {
        "type": "string",
        "description": "截止日期"
      },
      "customerIds": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "关联客户 ID 列表"
      },
      "productLineId": {
        "type": "string",
        "description": "产品线 ID"
      },
      "iterationId": {
        "type": "string",
        "description": "迭代 ID"
      },
      "prdLink": {
        "type": "string",
        "description": "PRD 链接"
      },
      "productModule": {
        "type": "string",
        "description": "产品模块"
      },
      "productPage": {
        "type": "string",
        "description": "产品页面"
      },
      "followerIds": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "关注人用户 ID"
      }
    },
    "required": [
      "title"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/rd-tasks"
  },
  "permissions": [
    "RD_PROJECTS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
