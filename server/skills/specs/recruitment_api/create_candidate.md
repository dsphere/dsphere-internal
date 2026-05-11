# create_candidate

## Endpoint

`POST /api/recruitment/candidates`

## Permission

- API module permission: RECRUITMENT:EDIT.

## Purpose

创建候选人。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "recruitment.create_candidate",
  "description": "创建候选人。",
  "parameters": {
    "type": "object",
    "properties": {
      "name": {
        "type": "string"
      },
      "job_id": {
        "type": "string"
      },
      "email": {
        "type": "string"
      },
      "phone": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "skills": {
        "type": "string"
      },
      "notes": {
        "type": "string"
      },
      "owner_id": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/recruitment/candidates"
  },
  "permissions": [
    "RECRUITMENT:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
