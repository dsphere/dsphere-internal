# add_customer_contact

## Endpoint

`POST /api/customers/:id/contacts`

## Permission

- API module permission: `CUSTOMERS` edit.

## Purpose

Create a contact under a customer.

## Usage Guidance

- Confirm the customer exists before creating contact.
- Name is usually required by business flow.

## ToolSchema

```json
{
  "name": "customers.add_customer_contact",
  "description": "Create a contact for a customer.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" },
      "name": { "type": "string" },
      "role": { "type": "string" },
      "email": { "type": "string" },
      "phone": { "type": "string" },
      "gender": { "type": "string" },
      "communicationChannel": { "type": "string" }
    },
    "required": ["customerId", "name"]
  },
  "route": { "method": "POST", "path": "/api/customers/:id/contacts" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
