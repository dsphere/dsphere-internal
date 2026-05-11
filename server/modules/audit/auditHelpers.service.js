import { logAction } from '../audit/audit.service.js';

/**
 * Enhanced audit logging helpers for work reports
 * These functions provide standardized, detailed audit logging across the application
 */

/**
 * Log task-related actions with detailed context
 */
export const logTaskAction = async (userId, userName, action, taskId, taskData, ipAddress = null) => {
    const details = {
        title: taskData.title,
        status: taskData.status,
        priority: taskData.is_important ? 'High' : 'Normal',
        customer: taskData.customer_name || taskData.customer_id,
        project: taskData.project_name || taskData.project_id,
        dueDate: taskData.due_date,
        assignedTo: taskData.assigned_to
    };

    await logAction(userId, userName, action, 'Task', taskId, details, ipAddress);
};

/**
 * Log R&D task actions with project context
 */
export const logRDTaskAction = async (userId, userName, action, taskId, taskData, ipAddress = null) => {
    const details = {
        title: taskData.title,
        status: taskData.status,
        priority: taskData.priority,
        category: taskData.category,
        project: taskData.project_name || taskData.rd_project_id,
        assignedTo: taskData.assigned_to,
        estimatedHours: taskData.estimated_hours,
        actualHours: taskData.actual_hours
    };

    await logAction(userId, userName, action, 'RD_Task', taskId, details, ipAddress);
};

/**
 * Log ticket actions with customer and resolution info
 */
export const logTicketAction = async (userId, userName, action, ticketId, ticketData, ipAddress = null) => {
    const details = {
        title: ticketData.title,
        status: ticketData.status,
        priority: ticketData.priority,
        category: ticketData.category,
        customer: ticketData.customer_name || ticketData.customer_id,
        assignedTo: ticketData.assigned_to,
        resolutionTime: ticketData.resolution_time
    };

    await logAction(userId, userName, action, 'Ticket', ticketId, details, ipAddress);
};

/**
 * Log interview actions with candidate and result info
 */
export const logInterviewAction = async (userId, userName, action, interviewId, interviewData, ipAddress = null) => {
    const details = {
        candidate: interviewData.candidate_name || interviewData.candidate_id,
        type: interviewData.type,
        status: interviewData.status,
        rating: interviewData.rating,
        result: interviewData.result,
        scheduledAt: interviewData.scheduled_at,
        duration: interviewData.duration_minutes
    };

    await logAction(userId, userName, action, 'Interview', interviewId, details, ipAddress);
};

/**
 * Log customer interaction actions
 */
export const logCustomerAction = async (userId, userName, action, customerId, customerData, ipAddress = null) => {
    const details = {
        name: customerData.company_name,
        status: customerData.status,
        industry: customerData.industry,
        region: customerData.region,
        accountManager: customerData.following_sales_member
    };

    await logAction(userId, userName, action, 'Customer', customerId, details, ipAddress);
};

/**
 * Log project actions with timeline and budget info
 */
export const logProjectAction = async (userId, userName, action, projectId, projectData, ipAddress = null) => {
    const details = {
        name: projectData.name,
        status: projectData.status,
        salesPhase: projectData.sales_phase,
        deliveryStatus: projectData.delivery_status,
        customer: projectData.customer_name || projectData.customer_id,
        startDate: projectData.start_date,
        endDate: projectData.end_date,
        budget: projectData.budget,
        progress: projectData.progress
    };

    await logAction(userId, userName, action, 'Project', projectId, details, ipAddress);
};

/**
 * Log order/sales actions with revenue info
 */
export const logOrderAction = async (userId, userName, action, orderId, orderData, ipAddress = null) => {
    const details = {
        customer: orderData.customer_name || orderData.customer_id,
        projectName: orderData.project_name,
        totalPrice: orderData.total_price,
        orderType: orderData.order_type,
        payMode: orderData.pay_mode,
        userCount: orderData.user_count
    };

    await logAction(userId, userName, action, 'Order', orderId, details, ipAddress);
};

/**
 * Log document actions
 */
export const logDocumentAction = async (userId, userName, action, documentId, documentData, ipAddress = null) => {
    const details = {
        filename: documentData.filename,
        type: documentData.type,
        size: documentData.size,
        relatedEntity: documentData.entity_type,
        relatedId: documentData.entity_id
    };

    await logAction(userId, userName, action, 'Document', documentId, details, ipAddress);
};

/**
 * Log general actions with custom details
 */
export const logGeneralAction = async (userId, userName, action, entityType, entityId, customDetails, ipAddress = null) => {
    await logAction(userId, userName, action, entityType, entityId, customDetails, ipAddress);
};

/**
 * Common action types for consistency
 */
export const AuditActions = {
    CREATE: 'Create',
    UPDATE: 'Update',
    DELETE: 'Delete',
    VIEW: 'View',
    COMPLETE: 'Complete',
    ASSIGN: 'Assign',
    COMMENT: 'Comment',
    UPLOAD: 'Upload',
    DOWNLOAD: 'Download',
    APPROVE: 'Approve',
    REJECT: 'Reject',
    CLOSE: 'Close',
    REOPEN: 'Reopen',
    SCHEDULE: 'Schedule',
    CANCEL: 'Cancel'
};
