# update_test_case

## Endpoint

`PUT /api/qa/test-cases/:id`

## Permission

- API module permission: QA:EDIT.

## Purpose

更新测试用例。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "qa.update_test_case",
  "description": "更新测试用例。",
  "parameters": {
    "type": "object",
    "properties": {
      "testCaseId": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "expections": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "priority": {
        "type": "string"
      },
      "caseStatus": {
        "type": "string"
      },
      "assignedTo": {
        "type": "string"
      }
    },
    "required": [
      "testCaseId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/qa/test-cases/:id"
  },
  "permissions": [
    "QA:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
