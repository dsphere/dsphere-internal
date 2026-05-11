# Customers API Specs Index

This directory stores machine-readable specs for all non-delete APIs under `/api/customers`.

## Manifest

- `get_customers.md` -> `GET /api/customers`
- `get_customer_directory.md` -> `GET /api/customers/directory`
- `get_customer_by_id.md` -> `GET /api/customers/:id`
- `create_customer.md` -> `POST /api/customers`
- `batch_create_customers.md` -> `POST /api/customers/batch`
- `update_customer.md` -> `PUT /api/customers/:id`
- `get_customer_interactions.md` -> `GET /api/customers/:id/interactions`
- `get_customer_contacts.md` -> `GET /api/customers/:id/contacts`
- `add_customer_contact.md` -> `POST /api/customers/:id/contacts`
- `get_customer_follow_ups.md` -> `GET /api/customers/:id/follow-ups`
- `create_customer_follow_up.md` -> `POST /api/customers/:id/follow-ups`
- `update_customer_follow_up.md` -> `PUT /api/customers/:id/follow-ups/:followUpId`
- `get_marketing_docs.md` -> `GET /api/customers/marketing-docs`
- `get_marketing_doc_by_id.md` -> `GET /api/customers/marketing-docs/:id`
- `create_marketing_doc_upload.md` -> `POST /api/customers/marketing-docs/upload`
- `create_marketing_doc_url.md` -> `POST /api/customers/marketing-docs/url`
- `update_marketing_doc.md` -> `PUT /api/customers/marketing-docs/:id`
- `get_customer_deploy_logs.md` -> `GET /api/customers/:id/deploy-logs`
- `create_customer_deploy_log.md` -> `POST /api/customers/:id/deploy-logs`
- `update_customer_deploy_log.md` -> `PUT /api/customers/:id/deploy-logs/:logId`

Delete routes are intentionally excluded from AI-callable specs.

## AI Enabled Skills

These specs are currently enabled for tool-calling:

- `customers.list_customers`
- `customers.get_customer`
- `customers.create_customer`
- `customers.update_customer`
- `customers.get_customer_directory`
- `customers.batch_create_customers`
- `customers.get_customer_interactions`
- `customers.get_customer_contacts`
- `customers.add_customer_contact`
- `customers.list_follow_ups`
- `customers.create_follow_up`
- `customers.update_follow_up`
- `customers.get_marketing_docs`
- `customers.get_marketing_doc_by_id`
- `customers.create_marketing_doc_url`
- `customers.update_marketing_doc`
- `customers.get_customer_deploy_logs`
- `customers.create_customer_deploy_log`
- `customers.update_customer_deploy_log`

## Planning Guidance

- For write requests, first resolve target customer by `customers.list_customers` and confirm the unique target.
- Prefer `customers.get_customer` before `customers.update_customer` when user asks for edits on ambiguous fields.
- For follow-up workflows, use `customers.list_follow_ups` before update to find the exact `followUpId`.
- If customer does not exist, use `customers.create_customer` then continue with follow-up or update actions.
- Do not call any delete route from AI automation flows.
