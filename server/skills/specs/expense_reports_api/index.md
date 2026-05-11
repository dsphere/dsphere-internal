# Expense Reports API

## Base

- `/api/expense-reports`

## AI Enabled Skills

- `expense_reports.list_reports`
- `expense_reports.create_report`
- `expense_reports.update_report`
- `expense_reports.withdraw_report`
- `expense_reports.submit_report`
- `expense_reports.approve_report`
- `expense_reports.reject_report`
- `expense_reports.get_report_invoices`
- `expense_reports.get_report_approval_actors`
- `expense_reports.get_report_bank_account`
- `expense_reports.generate_report_pdf`

## Planning Guidance

- Use `expense_reports.list_reports` first to discover report IDs and current statuses.
- Before submit/withdraw/approve/reject actions, confirm the target report ID and expected state.
- Use the detail read skills (`get_report_invoices`, `get_report_approval_actors`, `get_report_bank_account`) for context before taking approval actions.
- Do not use delete-style automation for expense reports.
