# Enhanced Audit Logging for Work Reports

## Overview

The enhanced audit logging system provides detailed activity tracking that powers comprehensive work reports. This guide explains how to use the audit logging helpers throughout the application.

## Quick Start

```javascript
import { logTaskAction, AuditActions } from '../audit/auditHelpers.service.js';

// When a user creates a task
await logTaskAction(
    userId,           // User ID performing the action
    userName,         // User's name
    AuditActions.CREATE,  // Action type
    taskId,          // Task ID
    taskData,        // Task object with details
    req.ip           // Optional: IP address
);
```

## Available Helper Functions

### 1. Task Actions
```javascript
import { logTaskAction, AuditActions } from '../audit/auditHelpers.service.js';

// Log task creation
await logTaskAction(userId, userName, AuditActions.CREATE, taskId, {
    title: 'Fix bug in login',
    status: 'Pending',
    is_important: true,
    customer_id: 123,
    project_id: 456,
    due_date: '2026-02-20',
    assigned_to: 6
}, req.ip);

// Log task completion
await logTaskAction(userId, userName, AuditActions.COMPLETE, taskId, taskData, req.ip);
```

### 2. R&D Task Actions
```javascript
import { logRDTaskAction, AuditActions } from '../audit/auditHelpers.service.js';

await logRDTaskAction(userId, userName, AuditActions.UPDATE, rdTaskId, {
    title: 'Implement new feature',
    status: 'In Progress',
    priority: 'High',
    category: 'Feature',
    rd_project_id: 10,
    assigned_to: 6,
    estimated_hours: 40,
    actual_hours: 25
}, req.ip);
```

### 3. Ticket Actions
```javascript
import { logTicketAction, AuditActions } from '../audit/auditHelpers.service.js';

await logTicketAction(userId, userName, AuditActions.ASSIGN, ticketId, {
    title: 'Customer issue with login',
    status: 'Open',
    priority: 'High',
    category: 'Technical',
    customer_id: 123,
    assigned_to: 6,
    resolution_time: null
}, req.ip);
```

### 4. Interview Actions
```javascript
import { logInterviewAction, AuditActions } from '../audit/auditHelpers.service.js';

await logInterviewAction(userId, userName, AuditActions.SCHEDULE, interviewId, {
    candidate_id: 50,
    candidate_name: 'John Doe',
    type: 'Technical',
    status: 'Scheduled',
    scheduled_at: '2026-02-15 14:00:00',
    duration_minutes: 60
}, req.ip);
```

### 5. Customer Actions
```javascript
import { logCustomerAction, AuditActions } from '../audit/auditHelpers.service.js';

await logCustomerAction(userId, userName, AuditActions.UPDATE, customerId, {
    company_name: 'Acme Corp',
    status: 'Active',
    industry: 'Technology',
    region: 'North America',
    account_manager: 'Jane Smith'
}, req.ip);
```

### 6. Project Actions
```javascript
import { logProjectAction, AuditActions } from '../audit/auditHelpers.service.js';

await logProjectAction(userId, userName, AuditActions.CREATE, projectId, {
    name: 'Website Redesign',
    status: 'In Progress',
    customer_id: 123,
    start_date: '2026-02-01',
    end_date: '2026-04-30',
    budget: 50000,
    progress: 35
}, req.ip);
```

### 7. Order/Sales Actions
```javascript
import { logOrderAction, AuditActions } from '../audit/auditHelpers.service.js';

await logOrderAction(userId, userName, AuditActions.CREATE, orderId, {
    customer_id: 123,
    project_name: 'Enterprise License',
    total_price: 100000,
    order_type: 'New',
    pay_mode: 'Annual',
    user_count: 500
}, req.ip);
```

### 8. Document Actions
```javascript
import { logDocumentAction, AuditActions } from '../audit/auditHelpers.service.js';

await logDocumentAction(userId, userName, AuditActions.UPLOAD, documentId, {
    filename: 'contract.pdf',
    type: 'Contract',
    size: 1024000,
    entity_type: 'Customer',
    entity_id: 123
}, req.ip);
```

## Standard Action Types

Use the predefined action types for consistency:

```javascript
import { AuditActions } from '../audit/auditHelpers.service.js';

AuditActions.CREATE    // Creating new entities
AuditActions.UPDATE    // Updating existing entities
AuditActions.DELETE    // Deleting entities
AuditActions.VIEW      // Viewing sensitive information
AuditActions.COMPLETE  // Completing tasks/tickets
AuditActions.ASSIGN    // Assigning to users
AuditActions.COMMENT   // Adding comments
AuditActions.UPLOAD    // Uploading files
AuditActions.DOWNLOAD  // Downloading files
AuditActions.APPROVE   // Approving requests
AuditActions.REJECT    // Rejecting requests
AuditActions.CLOSE     // Closing tickets/tasks
AuditActions.REOPEN    // Reopening tickets/tasks
AuditActions.SCHEDULE  // Scheduling events
AuditActions.CANCEL    // Canceling events
```

## Integration Examples

### In a Controller

```javascript
import { logTaskAction, AuditActions } from '../audit/auditHelpers.service.js';

export async function createTask(req, res) {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        const taskData = req.body;

        // Create the task
        const task = await prisma.tasks.create({
            data: taskData
        });

        // Log the action with detailed context
        await logTaskAction(
            userId,
            userName,
            AuditActions.CREATE,
            task.id,
            task,
            req.ip
        );

        res.json(task);
    } catch (error) {
        console.error('Error creating task:', error);
        res.status(500).json({ error: 'Failed to create task' });
    }
}
```

### In a Service

```javascript
import { logRDTaskAction, AuditActions } from '../audit/auditHelpers.service.js';

export async function completeRDTask(taskId, userId, userName) {
    const task = await prisma.rd_tasks.update({
        where: { id: taskId },
        data: { 
            status: 'Completed',
            completed_at: new Date()
        }
    });

    // Log completion with full task context
    await logRDTaskAction(
        userId,
        userName,
        AuditActions.COMPLETE,
        taskId,
        task
    );

    return task;
}
```

## Benefits for Work Reports

The enhanced audit logging provides:

1. **Detailed Activity Timeline**: Shows exactly what users did and when
2. **Context-Rich Descriptions**: Includes entity names, statuses, and other relevant details
3. **Searchable History**: All details are stored in JSON format for easy querying
4. **Performance Metrics**: Enables calculation of productivity metrics
5. **Compliance**: Provides audit trail for regulatory requirements

## Work Report Display

The audit logs appear in work reports as:

- **PDF Reports**: Activity Log table showing action, description, and timestamp
- **JSON API**: Full activity details including parsed JSON context
- **AI Summary**: Used to generate intelligent summaries of user activity

## Best Practices

1. **Always log significant actions**: CREATE, UPDATE, DELETE, COMPLETE, ASSIGN
2. **Include relevant context**: Pass the full entity object when possible
3. **Use standard action types**: Use `AuditActions` constants for consistency
4. **Don't log sensitive data**: Avoid logging passwords, tokens, or PII in details
5. **Log asynchronously**: The helper functions don't throw errors to avoid blocking
6. **Include IP address**: Pass `req.ip` for security tracking when available

## Troubleshooting

### Logs not appearing in reports
- Check that `user_id` is being passed as a string
- Verify the date range includes the logged actions
- Ensure the action was logged successfully (check server logs)

### Missing details in activity descriptions
- Make sure you're passing the full entity object to the helper function
- Check that the entity object includes `title`, `name`, `status`, etc.
- Verify the details are being stored as valid JSON

### Performance concerns
- Audit logging is asynchronous and won't block operations
- Failed audit logs are caught and logged but don't throw errors
- Consider archiving old audit logs if the table grows very large
