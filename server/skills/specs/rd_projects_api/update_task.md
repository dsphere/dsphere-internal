# update_task

## Endpoint

`PUT /api/rd-tasks/:id`

## Permission

- API module permission: RD_PROJECTS:EDIT.

## Purpose

更新研发任务字段。用于「修改研发任务状态/负责人/截止时间/描述」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "rd_projects.update_task",
  "description": "更新研发任务字段。用于「修改研发任务状态/负责人/截止时间/描述」。",
  "parameters": {
    "type": "object",
    "properties": {
      "taskId": {
        "type": "string",
        "description": "任务 ID（必填）"
      },
      "title": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "expectation": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "priority": {
        "type": "string"
      },
      "assignedTo": {
        "type": "number"
      },
      "dueDate": {
        "type": "string"
      },
      "category": {
        "type": "string"
      },
      "customerIds": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "prdLink": {
        "type": "string"
      },
      "productModule": {
        "type": "string"
      },
      "productPage": {
        "type": "string"
      },
      "productLineId": {
        "type": "string"
      },
      "productRequirementId": {
        "type": "string"
      },
      "iterationId": {
        "type": "string"
      },
      "followerIds": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    },
    "required": [
      "taskId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/rd-tasks/:id"
  },
  "permissions": [
    "RD_PROJECTS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
