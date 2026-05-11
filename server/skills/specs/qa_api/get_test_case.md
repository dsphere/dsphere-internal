# get_test_case

## Endpoint

`GET /api/qa/test-cases/:id`

## Permission

- API module permission: QA:READ.

## Purpose

获取单个测试用例详情。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "qa.get_test_case",
  "description": "获取单个测试用例详情。",
  "parameters": {
    "type": "object",
    "properties": {
      "testCaseId": {
        "type": "string"
      }
    },
    "required": [
      "testCaseId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/qa/test-cases/:id"
  },
  "permissions": [
    "QA:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
