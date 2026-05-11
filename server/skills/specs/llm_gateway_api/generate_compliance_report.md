# generate_compliance_report

## Endpoint

`GET /api/llm-gateway/compliance/report`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

Generate a compliance report for a specific standard and time period.

## Usage Guidance

- First use `llm_gateway.get_compliance_standards` to see available standards.
- Provide date range to scope the report appropriately.
- Default format is JSON; use csv for export purposes.

## ToolSchema

```json
{
  "name": "llm_gateway.generate_compliance_report",
  "description": "Generate a compliance report for a specific standard (SOC2, GDPR, HIPAA) and time period.",
  "parameters": {
    "type": "object",
    "properties": {
      "standard": { "type": "string", "description": "Compliance standard (default: SOC2)" },
      "startDate": { "type": "string", "description": "Report start date (ISO format)" },
      "endDate": { "type": "string", "description": "Report end date (ISO format)" },
      "format": { "type": "string", "enum": ["json", "csv"], "description": "Output format (default: json)" }
    },
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/compliance/report" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
