# create_leave_type

## Endpoint

`POST /api/admin/leave/types`

## Permission

- API module permission: HR:EDIT.

## Purpose

Create a new leave type (category of leave) with its issuance and usage rules.

## Usage Guidance

- Use this to add new leave categories like "Parental Leave" or "Marriage Leave".
- Required fields: name. Optional fields include paid_type, min_unit, issuance_rules, usage_rules, status.
- paid_type can be: FULL (paid), UNPAID, or PROPORTIONAL.
- min_unit can be: DAY, HALF_DAY, or HOUR.

## ToolSchema

```json
{
  "name": "leave.create_leave_type",
  "description": "Create a new leave type (category of leave) with issuance and usage rules.",
  "parameters": {
    "type": "object",
    "properties": {
      "name": {
        "type": "string",
        "description": "Leave type name (required, e.g. 'Annual Leave', 'Sick Leave')"
      },
      "paid_type": {
        "type": "string",
        "enum": ["FULL", "UNPAID", "PROPORTIONAL"],
        "description": "Payment type: FULL (fully paid), UNPAID, or PROPORTIONAL"
      },
      "paid_ratio": {
        "type": "number",
        "description": "Payment ratio percentage for PROPORTIONAL type (0-100)"
      },
      "min_unit": {
        "type": "string",
        "enum": ["DAY", "HALF_DAY", "HOUR"],
        "description": "Minimum leave duration unit"
      },
      "issuance_rules": {
        "type": "object",
        "description": "JSON object defining how leave is issued (cycle, amount, validity)"
      },
      "usage_rules": {
        "type": "object",
        "description": "JSON object defining usage restrictions (scope, limits, proof requirements)"
      },
      "status": {
        "type": "string",
        "enum": ["ACTIVE", "INACTIVE"],
        "description": "Initial status of the leave type"
      },
      "sort_order": {
        "type": "number",
        "description": "Display order for listing"
      }
    },
    "required": ["name"]
  },
  "route": {
    "method": "POST",
    "path": "/api/admin/leave/types"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
