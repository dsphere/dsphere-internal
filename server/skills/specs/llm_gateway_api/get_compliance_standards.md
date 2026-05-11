# get_compliance_standards

## Endpoint

`GET /api/llm-gateway/compliance/standards`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

Get the list of available compliance standards that can be used for report generation.

## Usage Guidance

- Use this first to see which compliance standards are available.
- Choose the appropriate standard for your organization's requirements.

## ToolSchema

```json
{
  "name": "llm_gateway.get_compliance_standards",
  "description": "Get the list of available compliance standards for report generation (SOC2, GDPR, HIPAA, etc.).",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/compliance/standards" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
