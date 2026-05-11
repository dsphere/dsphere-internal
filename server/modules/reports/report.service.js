import { PrismaClient } from '@prisma/client';
import { getAiModelForModule, getActiveAiModel } from '../../utils/aiModelHelper.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import { llmGatewayService } from '../llm_gateway/llmGateway.service.js';

const prisma = new PrismaClient();

/**
 * Generate a comprehensive work report for a member
 */
async function generateMemberReport(userId, startDate, endDate, reportType = 'daily', includeAiSummary = false, tenantId = null) {
    try {
        const safeTenantId = requireTenantId(tenantId, 'report.service.generateMemberReport');
        // Fetch all relevant data in parallel
        const [
            tasks,
            rdTasks,
            tickets,
            followUps,
            orders,
            interviews,
            auditLogs,
            userInfo
        ] = await Promise.all([
            // Tasks (Todos)
            prisma.todos.findMany({
                where: {
                    assigned_to: userId,
                    updated_at: { gte: startDate, lte: endDate },
                    tenant_id: safeTenantId
                },
                include: {
                    users: { select: { name: true } },
                    projects: {
                        select: {
                            customer_id: true,
                            customers: { select: { company_name: true, short_name: true } }
                        }
                    }
                },
                orderBy: { updated_at: 'desc' }
            }),

            // RD Tasks
            prisma.rd_tasks.findMany({
                where: {
                    assigned_to: userId,
                    updated_at: { gte: startDate, lte: endDate },
                    tenant_id: safeTenantId
                },
                include: {
                    rd_projects: { select: { name: true } },
                    users_rd_tasks_assigned_toTousers: { select: { name: true } }
                },
                orderBy: { updated_at: 'desc' }
            }),

            // Tickets
            prisma.tickets.findMany({
                where: {
                    assigned_to: userId,
                    updated_at: { gte: startDate, lte: endDate },
                    tenant_id: safeTenantId
                },
                include: {
                    customers: { select: { company_name: true } }
                },
                orderBy: { updated_at: 'desc' }
            }),

            // Follow-ups (comments/interactions) - Table doesn't exist, using empty array
            Promise.resolve([]),

            // Orders (Sales) - No sales_person_id field in orders table, using empty array
            Promise.resolve([]),

            // Interviews conducted
            prisma.interviews.findMany({
                where: {
                    interviewer_id: userId,
                    scheduled_at: { gte: startDate, lte: endDate },
                    tenant_id: safeTenantId
                },
                include: {
                    candidates: { select: { name: true } }
                },
                orderBy: { scheduled_at: 'desc' }
            }),

            // Audit logs for general activity
            prisma.audit_logs.findMany({
                where: {
                    user_id: String(userId),
                    created_at: { gte: startDate, lte: endDate },
                    tenant_id: safeTenantId
                },
                orderBy: { created_at: 'desc' },
                take: 100 // Limit to recent activities
            }),

            // User info
            prisma.users.findFirst({
                where: { id: userId, tenant_id: safeTenantId },
                select: { name: true, email: true, title: true, location: true }
            })
        ]);

        // Calculate summary metrics
        const summary = calculateSummary(tasks, rdTasks, tickets, followUps, orders, interviews);

        // Organize detailed activities
        const details = {
            tasks: formatTasks(tasks),
            rdTasks: formatRDTasks(rdTasks),
            tickets: formatTickets(tickets),
            followUps: formatFollowUps(followUps),
            sales: formatSales(orders),
            interviews: formatInterviews(interviews),
            activities: formatActivities(auditLogs)
        };

        let aiSummary = null;
        if (includeAiSummary) {
            aiSummary = await generateAiSummary(userInfo.name, summary, details, reportType, safeTenantId, userId);
        }

        return {
            reportType,
            period: {
                start: startDate,
                end: endDate
            },
            user: userInfo,
            summary,
            details,
            aiSummary,
            generatedAt: new Date()
        };
    } catch (error) {
        console.error('Error generating member report:', error);
        throw error;
    }
}

/**
 * Generate AI Summary using active model
 */
async function generateAiSummary(memberName, summary, details, reportType, tenantId = null, userId = null) {
    try {
        const { model } = await getAiModelForModule('report_summary', () => getActiveAiModel('report summary'), 'report summary');

        const prompt = `
        Generate a professional executive summary for ${memberName}'s ${reportType} work report.
        
        Metrics:
        - Tasks: ${summary.tasksCompleted}/${summary.tasksTotal} completed
        - Tickets: ${summary.ticketsResolved}/${summary.ticketsTotal} resolved
        - Development Tasks: ${summary.rdTasksCompleted} completed
        - Sales: ¥${summary.revenueGenerated.toLocaleString()} revenue from ${summary.ordersCreated} orders
        - Interviews: ${summary.interviewsConducted}
        
        Key Activities:
        ${JSON.stringify(details.tasks.slice(0, 5).map(t => t.title))}
        ${JSON.stringify(details.rdTasks.slice(0, 5).map(t => t.title))}
        
        Tone: Professional, concise, highlighting achievements and productivity.
        Limit to 150 words.
        `;

        const completion = await llmGatewayService.invoke({
            messages: [{ role: 'user', content: prompt }],
            model: model.modelName || 'gpt-3.5-turbo',
            metadata: {
                tenantId: requireTenantId(tenantId, 'report.service.generateAiSummary'),
                userId: userId || 'system',
                operation: 'report_summary',
                moduleKey: 'report_summary',
            },
        });

        return completion?.content || '';
    } catch (error) {
        console.error('AI Summary Generation Error:', error);
        return "AI Summary unavailable due to error.";
    }
}


/**
 * Calculate summary metrics
 */
function calculateSummary(tasks, rdTasks, tickets, followUps, orders, interviews) {
    const completedTasks = tasks.filter(t => t.status === 'Completed' || t.status === 'Done').length;
    const completedRDTasks = rdTasks.filter(t => ['Closed', 'Deployed', 'Online'].includes(t.status)).length;
    const resolvedTickets = tickets.filter(t => t.status === 'Closed' || t.status === 'Resolved').length;
    const totalRevenue = orders.reduce((sum, order) => sum + (parseFloat(order.total_amount) || 0), 0);

    // Calculate average response time for tickets
    const ticketsWithResponseTime = tickets.filter(t => t.first_response_at && t.created_at);
    const avgResponseTime = ticketsWithResponseTime.length > 0
        ? ticketsWithResponseTime.reduce((sum, t) => {
            const diff = new Date(t.first_response_at) - new Date(t.created_at);
            return sum + diff / (1000 * 60); // Convert to minutes
        }, 0) / ticketsWithResponseTime.length
        : 0;

    return {
        tasksCompleted: completedTasks,
        tasksTotal: tasks.length,
        rdTasksCompleted: completedRDTasks,
        rdTasksTotal: rdTasks.length,
        ticketsResolved: resolvedTickets,
        ticketsTotal: tickets.length,
        followUpsAdded: followUps.length,
        ordersCreated: orders.length,
        revenueGenerated: totalRevenue,
        interviewsConducted: interviews.length,
        avgTicketResponseTime: Math.round(avgResponseTime)
    };
}

/**
 * Format tasks for report
 */
function formatTasks(tasks) {
    return tasks.map(task => ({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.is_important ? 'High' : 'Normal',
        customer: task.projects?.customers?.company_name || task.projects?.customers?.short_name || 'N/A',
        completedAt: task.status === 'Completed' ? task.updated_at : null,
        updatedAt: task.updated_at
    }));
}

/**
 * Format RD tasks for report
 */
function formatRDTasks(rdTasks) {
    return rdTasks.map(task => ({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        category: task.category,
        project: task.rd_projects?.name,
        updatedAt: task.updated_at
    }));
}

/**
 * Format tickets for report
 */
function formatTickets(tickets) {
    return tickets.map(ticket => ({
        id: ticket.id,
        title: ticket.title,
        status: ticket.status,
        priority: ticket.priority,
        customer: ticket.customers?.company_name,
        createdAt: ticket.created_at,
        resolvedAt: ticket.resolved_at,
        responseTime: ticket.first_response_at && ticket.created_at
            ? Math.round((new Date(ticket.first_response_at) - new Date(ticket.created_at)) / (1000 * 60))
            : null
    }));
}

/**
 * Format follow-ups for report
 */
function formatFollowUps(followUps) {
    return followUps.map(followUp => ({
        id: followUp.id,
        content: followUp.content?.substring(0, 200), // Truncate for summary
        entityType: followUp.entity_type,
        entityId: followUp.entity_id,
        createdAt: followUp.created_at
    }));
}

/**
 * Format sales orders for report
 */
function formatSales(orders) {
    return orders.map(order => ({
        id: order.id,
        orderNumber: order.order_number,
        customer: order.customers?.company_name,
        totalAmount: parseFloat(order.total_amount) || 0,
        status: order.status,
        createdAt: order.created_at
    }));
}

/**
 * Format interviews for report
 */
function formatInterviews(interviews) {
    return interviews.map(interview => ({
        id: interview.id,
        candidate: interview.candidates?.name,
        position: interview.jobs?.title,
        date: interview.interview_date,
        result: interview.result,
        feedback: interview.feedback?.substring(0, 200)
    }));
}

/**
 * Format audit activities for report
 */
function formatActivities(auditLogs) {
    return auditLogs.map(log => {
        // Parse details if it's a JSON string
        let parsedDetails = null;
        try {
            if (log.details && typeof log.details === 'string') {
                parsedDetails = JSON.parse(log.details);
            }
        } catch {
            // If parsing fails, use as-is
            parsedDetails = log.details;
        }

        // Create a human-readable description
        let description = `${log.action || 'Action'}`;
        if (log.entity_type) {
            description += ` on ${log.entity_type}`;
            if (log.entity_id) {
                description += ` #${log.entity_id}`;
            }
        }

        // Add additional context from details
        if (parsedDetails) {
            if (typeof parsedDetails === 'object') {
                // Extract meaningful fields
                const contextParts = [];
                if (parsedDetails.title) contextParts.push(`"${parsedDetails.title}"`);
                if (parsedDetails.name) contextParts.push(`"${parsedDetails.name}"`);
                if (parsedDetails.status) contextParts.push(`Status: ${parsedDetails.status}`);
                if (parsedDetails.priority) contextParts.push(`Priority: ${parsedDetails.priority}`);

                if (contextParts.length > 0) {
                    description += ` - ${contextParts.join(', ')}`;
                }
            } else if (typeof parsedDetails === 'string' && parsedDetails.length < 100) {
                description += ` - ${parsedDetails}`;
            }
        }

        return {
            action: log.action,
            entity: log.entity_type,
            entityId: log.entity_id,
            description,
            details: parsedDetails,
            timestamp: log.created_at
        };
    });
}

/**
 * Get report for multiple members (team report)
 */
async function generateTeamReport(userIds, startDate, endDate, reportType = 'weekly', tenantId = null) {
    requireTenantId(tenantId, 'report.service.generateTeamReport');
    const reports = await Promise.all(
        userIds.map(userId => generateMemberReport(userId, startDate, endDate, reportType, false, tenantId))
    );

    return {
        reportType,
        period: { start: startDate, end: endDate },
        members: reports,
        teamSummary: calculateTeamSummary(reports),
        generatedAt: new Date()
    };
}

/**
 * Calculate team-wide summary
 */
function calculateTeamSummary(reports) {
    return reports.reduce((acc, report) => ({
        tasksCompleted: acc.tasksCompleted + report.summary.tasksCompleted,
        rdTasksCompleted: acc.rdTasksCompleted + report.summary.rdTasksCompleted,
        ticketsResolved: acc.ticketsResolved + report.summary.ticketsResolved,
        revenueGenerated: acc.revenueGenerated + report.summary.revenueGenerated,
        interviewsConducted: acc.interviewsConducted + report.summary.interviewsConducted
    }), {
        tasksCompleted: 0,
        rdTasksCompleted: 0,
        ticketsResolved: 0,
        revenueGenerated: 0,
        interviewsConducted: 0
    });
}

export { generateMemberReport, generateTeamReport };

