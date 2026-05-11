# update_leave_type

## Endpoint

`PUT /api/admin/leave/types/:id`

## Permission

- API module permission: HR:EDIT.

## Purpose

Update an existing leave type's configuration including name, payment settings, issuance rules, and usage rules.

## Usage Guidance

- Use to modify leave type rules, rename categories, or update payment configurations.
- The leaveTypeId is required to identify which leave type to update.
- Only include fields you want to change; omitted fields retain their current values.

## ToolSchema

```json
{
  "name": "leave.update_leave_type",
  "description": "Update an existing leave type's configuration including name, payment settings, and rules.",
  "parameters": {
    "type": "object",
    "properties": {
      "leaveTypeId": {
        "type": "string",
        "description": "The unique identifier of the leave type to update (required)"
      },
      "name": {
        "type": "string",
        "description": "Updated leave type name"
      },
      "paid_type": {
        "type": "string",
        "enum": ["FULL", "UNPAID", "PROPORTIONAL"],
        "description": "Updated payment type"
      },
      "paid_ratio": {
        "type": "number",
        "description": "Updated payment ratio percentage"
      },
      "min_unit": {
        "type": "string",
        "enum": ["DAY", "HALF_DAY", "HOUR"],
        "description": "Updated minimum leave duration unit"
      },
      "issuance_rules": {
        "type": "object",
        "description": "Updated JSON object for issuance rules"
      },
      "usage_rules": {
        "type": "object",
        "description": "Updated JSON object for usage rules"
      },
      "status": {
        "type": "string",
        "enum": ["ACTIVE", "INACTIVE"],
        "description": "Updated status"
      },
      "sort_order": {
        "type": "number",
        "description": "Updated display order"
      }
    },
    "required": ["leaveTypeId"]
  },
  "route": {
    "method": "PUT",
    "path": "/api/admin/leave/types/:id"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
