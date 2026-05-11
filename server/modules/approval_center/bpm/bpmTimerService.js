/**
 * BPM Timer Service
 * 
 * Handles scheduled timers for SLA, escalation, and time-based workflow events.
 * Designed to be called periodically by a job scheduler.
 */

import { randomUUID } from 'crypto';
import prisma from '../../../utils/prisma.js';
import { BPM_TOKEN_STATE } from './bpmTypes.js';

/**
 * Process all due timers
 * @returns {Promise<{ processed: number, errors: number }>}
 */
export async function processDueTimers() {
    const stats = { processed: 0, errors: 0 };
    
    const now = new Date();
    
    // Find all pending timers that are due
    const dueTimers = await prisma.bpm_timers.findMany({
        where: {
            status: 'PENDING',
            due_at: { lte: now }
        },
        orderBy: { due_at: 'asc' },
        take: 100 // Process in batches
    });
    
    for (const timer of dueTimers) {
        try {
            await processTimer(timer);
            stats.processed++;
        } catch (error) {
            console.error(`Error processing timer ${timer.id}:`, error);
            stats.errors++;
        }
    }
    
    return stats;
}

/**
 * Process a single timer
 * @param {Object} timer 
 */
async function processTimer(timer) {
    await prisma.$transaction(async (tx) => {
        // Lock and check timer is still pending
        const freshTimer = await tx.bpm_timers.findUnique({
            where: { id: timer.id }
        });
        
        if (!freshTimer || freshTimer.status !== 'PENDING') {
            return;
        }
        
        // Get instance
        const instance = await tx.approval_instances.findUnique({
            where: { id: timer.instance_id }
        });
        
        if (!instance || instance.status !== 'RUNNING') {
            // Instance no longer active, cancel timer
            await tx.bpm_timers.update({
                where: { id: timer.id },
                data: { status: 'CANCELLED', updated_at: new Date() }
            });
            return;
        }
        
        // Execute timer action based on type
        switch (timer.timer_type) {
            case 'DURATION':
            case 'DATE':
                await handleDurationTimer(tx, timer, instance);
                break;
            case 'SLA':
                await handleSlaTimer(tx, timer, instance);
                break;
            case 'ESCALATION':
                await handleEscalationTimer(tx, timer, instance);
                break;
            case 'CYCLE':
                await handleCycleTimer(tx, timer, instance);
                break;
            default:
                console.warn(`Unknown timer type: ${timer.timer_type}`);
        }
        
        // Mark timer as fired
        await tx.bpm_timers.update({
            where: { id: timer.id },
            data: { status: 'FIRED', fired_at: new Date() }
        });
        
        // Log event
        await tx.bpm_instance_events.create({
            data: {
                id: randomUUID(),
                tenant_id: timer.tenant_id,
                instance_id: timer.instance_id,
                token_id: timer.token_id,
                task_id: timer.task_id,
                event_type: 'TIMER_FIRED',
                to_node_id: timer.node_id,
                payload: { timerType: timer.timer_type }
            }
        });
    });
}

/**
 * Handle duration/date timer - continue workflow
 */
async function handleDurationTimer(tx, timer, instance) {
    if (timer.token_id) {
        // Move token forward if configured
        const token = await tx.bpm_instance_tokens.findUnique({
            where: { id: timer.token_id }
        });
        
        if (token && token.state === BPM_TOKEN_STATE.ACTIVE) {
            // Timer completed, workflow should continue
            // The action_config can specify what to do
            const action = timer.action_config || {};
            
            if (action.autoApprove) {
                // Auto-approve any pending tasks at this node
                await tx.approval_tasks.updateMany({
                    where: {
                        instance_id: instance.id,
                        step_key: { startsWith: timer.node_id },
                        status: 'PENDING'
                    },
                    data: { status: 'APPROVED', updated_at: new Date() }
                });
            }
        }
    }
}

/**
 * Handle SLA timer - mark task as overdue
 */
async function handleSlaTimer(tx, timer, instance) {
    if (timer.task_id) {
        const task = await tx.approval_tasks.findUnique({
            where: { id: timer.task_id }
        });
        
        if (task && task.status === 'PENDING') {
            // Mark task as expired but don't auto-complete
            await tx.approval_tasks.update({
                where: { id: timer.task_id },
                data: { 
                    status: 'EXPIRED',
                    updated_at: new Date()
                }
            });
            
            // Log SLA breach
            await tx.bpm_instance_events.create({
                data: {
                    id: randomUUID(),
                    tenant_id: timer.tenant_id,
                    instance_id: instance.id,
                    task_id: timer.task_id,
                    event_type: 'TASK_EXPIRED',
                    to_node_id: timer.node_id,
                    payload: { slaBreached: true }
                }
            });
        }
    }
}

/**
 * Handle escalation timer - reassign or notify
 */
async function handleEscalationTimer(tx, timer, instance) {
    const action = timer.action_config || {};
    
    if (timer.task_id) {
        const task = await tx.approval_tasks.findUnique({
            where: { id: timer.task_id }
        });
        
        if (task && task.status === 'PENDING') {
            // Perform escalation action
            if (action.escalateTo) {
                // Reassign to escalation target
                if (action.escalateTo.userId) {
                    await tx.approval_tasks.update({
                        where: { id: timer.task_id },
                        data: {
                            assignee_user_id: action.escalateTo.userId,
                            assignee_role: null,
                            updated_at: new Date()
                        }
                    });
                } else if (action.escalateTo.role) {
                    await tx.approval_tasks.update({
                        where: { id: timer.task_id },
                        data: {
                            assignee_user_id: null,
                            assignee_role: action.escalateTo.role,
                            updated_at: new Date()
                        }
                    });
                }
                
                await tx.bpm_instance_events.create({
                    data: {
                        id: randomUUID(),
                        tenant_id: timer.tenant_id,
                        instance_id: instance.id,
                        task_id: timer.task_id,
                        event_type: 'ESCALATION_TRIGGERED',
                        to_node_id: timer.node_id,
                        payload: { escalateTo: action.escalateTo }
                    }
                });
            }
            
            // Schedule next escalation if cycles remain
            if (action.maxEscalations && timer.cycle_count < action.maxEscalations) {
                const nextDue = new Date(Date.now() + (action.intervalMs || 86400000));
                await tx.bpm_timers.create({
                    data: {
                        id: randomUUID(),
                        tenant_id: timer.tenant_id,
                        instance_id: timer.instance_id,
                        token_id: timer.token_id,
                        task_id: timer.task_id,
                        node_id: timer.node_id,
                        timer_type: 'ESCALATION',
                        due_at: nextDue,
                        cycle_count: timer.cycle_count + 1,
                        max_cycles: action.maxEscalations,
                        status: 'PENDING',
                        action_config: action
                    }
                });
            }
        }
    }
}

/**
 * Handle cycle timer - recurring timer
 */
async function handleCycleTimer(tx, timer, instance) {
    const action = timer.action_config || {};
    
    // Execute cycle action (e.g., send reminder)
    if (action.sendReminder) {
        // TODO: Integrate with notification service
        console.log(`Reminder for instance ${instance.id}, cycle ${timer.cycle_count}`);
    }
    
    // Schedule next cycle if under limit
    if (!timer.max_cycles || timer.cycle_count < timer.max_cycles) {
        const intervalMs = action.intervalMs || 86400000; // Default 24h
        await tx.bpm_timers.create({
            data: {
                id: randomUUID(),
                tenant_id: timer.tenant_id,
                instance_id: timer.instance_id,
                token_id: timer.token_id,
                task_id: timer.task_id,
                node_id: timer.node_id,
                timer_type: 'CYCLE',
                due_at: new Date(Date.now() + intervalMs),
                cycle_count: timer.cycle_count + 1,
                max_cycles: timer.max_cycles,
                status: 'PENDING',
                action_config: action
            }
        });
    }
}

/**
 * Schedule a task SLA timer
 * @param {string} taskId 
 * @param {Date} dueAt 
 * @param {Object} [escalationConfig]
 */
export async function scheduleTaskSlaTimer(taskId, dueAt, escalationConfig = null) {
    const task = await prisma.approval_tasks.findUnique({
        where: { id: taskId },
        include: { instance: true }
    });
    
    if (!task) {
        throw Object.assign(new Error('Task not found'), { statusCode: 404 });
    }
    
    await prisma.bpm_timers.create({
        data: {
            id: randomUUID(),
            tenant_id: task.tenant_id,
            instance_id: task.instance_id,
            token_id: null,
            task_id: taskId,
            node_id: task.step_key.split('-')[0],
            timer_type: escalationConfig ? 'ESCALATION' : 'SLA',
            due_at: dueAt,
            status: 'PENDING',
            action_config: escalationConfig
        }
    });
}

/**
 * Cancel all pending timers for an instance
 * @param {string} instanceId 
 */
export async function cancelInstanceTimers(instanceId) {
    await prisma.bpm_timers.updateMany({
        where: {
            instance_id: instanceId,
            status: 'PENDING'
        },
        data: {
            status: 'CANCELLED'
        }
    });
}

/**
 * Get pending timers for an instance
 * @param {string} instanceId 
 */
export async function getInstancePendingTimers(instanceId) {
    return prisma.bpm_timers.findMany({
        where: {
            instance_id: instanceId,
            status: 'PENDING'
        },
        orderBy: { due_at: 'asc' }
    });
}
