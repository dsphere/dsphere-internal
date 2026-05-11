import prisma from '../../utils/prisma.js';
import config from '../../config.js';
import { sendEmail } from '../../emailService.js';
import {
  getAssignedNotificationTemplate,
  getBatchAssignedTasksNotificationTemplate,
  getRdTaskDeadlineDigestTemplate
} from '../../templates/email.js';
import { createNotification } from '../notifications/notification.service.js';

const findSalesProjectForTask = async (customerIds) => {
  if (!customerIds || !Array.isArray(customerIds) || customerIds.length === 0) return null;
  const numericIds = customerIds.map(id => Number(id)).filter(id => Number.isFinite(id) && id > 0);
  if (numericIds.length === 0) return null;
  try {
    const project = await prisma.projects.findFirst({
      where: { customer_id: { in: numericIds } },
      select: { id: true, name: true },
      orderBy: { updated_at: 'desc' }
    });
    return project ? { id: String(project.id), name: project.name } : null;
  } catch { return null; }
};

export const notifyTaskAssignment = async (userId, task, projectName, assignedByName = '') => {
  if (!userId) return;

  try {
    const user = await prisma.users.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, preferred_language: true }
    });

    if (!user) return;

    // 1. Send Email
    if (user.email) {
      const lang = 'zh';

      const link = `${config.appUrl}/rd-projects/${task.project_id}?taskId=${task.id}`;

      const html = getAssignedNotificationTemplate(
        user.name,
        'Task',
        task.title,
        link,
        `项目: ${projectName}`,
        lang,
        assignedByName
      );
      const subject = `[DSphere] 新任务分配：${task.title}`;

      await sendEmail(user.email, subject, html);
      console.log(`Sent task assignment email to: ${user.email}`);
    }

    // 2. System Notification (enriched with sales project name for display)
    const salesProject = await findSalesProjectForTask(task.customer_ids);
    const metadata = {
      task_id: task.id,
      project_id: task.project_id || null,
      project_name: projectName,
      assigned_by_name: assignedByName || null,
      ...(salesProject ? { sales_project_name: salesProject.name } : {})
    };
    const byText = assignedByName ? ` by ${assignedByName}` : '';
    const message = `You have been assigned to task "${task.title}"${byText}`;
    const notifLink = task.project_id
      ? `/rdprojects/${task.project_id}/tasks/${task.id}`
      : `/rdprojects/tasks/${task.id}`;
    await createNotification(userId, 'task_assigned', 'New Task Assigned', message, notifLink, metadata);

  } catch (error) {
    console.error('Error in notifyTaskAssignment:', error);
  }
};

/**
 * Send one summarized email and one system notification when multiple tasks are assigned to the same user (batch assign).
 * Email subject: 你有多个任务需要处理
 */
export const notifyBatchTaskAssignment = async (userId, tasks, projectName, projectId, assignedByName = '', customerIds = []) => {
  if (!userId || !Array.isArray(tasks) || tasks.length === 0) return;

  try {
    const user = await prisma.users.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, preferred_language: true }
    });

    if (!user) return;

    const taskList = tasks.map((t) => ({ id: String(t.id || ''), title: String(t.title || '').trim() || `Task ${t.id}` }));
    const lang = user.preferred_language === 'en' ? 'en' : 'zh';

    if (user.email) {
      const html = getBatchAssignedTasksNotificationTemplate(
        user.name,
        taskList,
        projectName || 'Unknown Project',
        projectId,
        lang,
        assignedByName
      );
      const subject = '你有多个任务需要处理';
      await sendEmail(user.email, subject, html);
      console.log(`Sent batch task assignment email to: ${user.email} (${taskList.length} tasks)`);
    }

    const salesProject = await findSalesProjectForTask(customerIds);
    const displayProject = salesProject ? salesProject.name : (projectName || '项目');
    const title = '你有多个任务需要处理';
    const message = `${displayProject}中有 ${taskList.length} 个任务已分配给您${assignedByName ? `（分配人: ${assignedByName}）` : ''}，请及时处理。`;
    const link = projectId ? `/rdprojects/${projectId}` : '/rdprojects';
    const metadata = {
      project_id: projectId,
      task_ids: taskList.map((t) => t.id),
      task_count: taskList.length,
      assigned_by_name: assignedByName || null,
      ...(salesProject ? { sales_project_name: salesProject.name } : {})
    };
    await createNotification(userId, 'task_assigned', title, message, link, metadata);
  } catch (error) {
    console.error('Error in notifyBatchTaskAssignment:', error);
  }
};

export const notifyTaskUpdateParticipants = async ({
  recipientIds = [],
  task,
  projectName = 'Unknown Project',
  actorName = 'System',
  actionType = 'updated',
  actionMeta = {}
}) => {
  const taskId = String(task?.id || '').trim();
  const taskTitle = String(task?.title || '').trim() || `Task ${taskId || ''}`.trim();
  if (!taskId || !Array.isArray(recipientIds) || recipientIds.length === 0) return;

  const uniqueRecipientIds = Array.from(
    new Set(
      recipientIds
        .map((id) => Number.parseInt(String(id), 10))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );
  if (uniqueRecipientIds.length === 0) return;

  const users = await prisma.users.findMany({
    where: { id: { in: uniqueRecipientIds } },
    select: { id: true, preferred_language: true }
  });

  const salesProject = await findSalesProjectForTask(task?.customer_ids);

  const actionLabelMap = {
    updated: { zh: '更新了任务', en: 'updated the task' },
    status_changed: { zh: '更新了任务状态', en: 'changed task status' },
    followup_added: { zh: '新增了跟进', en: 'added a follow-up' },
    followup_updated: { zh: '更新了跟进', en: 'updated a follow-up' },
    followup_deleted: { zh: '删除了跟进', en: 'deleted a follow-up' }
  };

  await Promise.all(
    users.map((user) => {
      const lang = user.preferred_language === 'en' ? 'en' : 'zh';
      const labels = actionLabelMap[actionType] || actionLabelMap.updated;
      const title = lang === 'zh' ? '研发任务更新通知' : 'RD Task Update';
      const statusText = String(actionMeta?.status || '').trim();
      const baseMessage = lang === 'zh'
        ? `${actorName} ${labels.zh}：「${taskTitle}」`
        : `${actorName} ${labels.en}: "${taskTitle}"`;
      const message = actionType === 'status_changed' && statusText
        ? (lang === 'zh' ? `${baseMessage}，新状态：${statusText}` : `${baseMessage}, new status: ${statusText}`)
        : baseMessage;
      const rdProjectId = task?.project_id;
      const link = rdProjectId
        ? `/rdprojects/${rdProjectId}/tasks/${taskId}`
        : `/rdprojects/tasks/${taskId}`;
      const metadata = {
        task_id: taskId,
        project_id: rdProjectId || null,
        project_name: projectName,
        actor_name: actorName,
        action_type: actionType,
        ...actionMeta,
        ...(salesProject ? { sales_project_name: salesProject.name } : {})
      };
      return createNotification(user.id, 'task_updated', title, message, link, metadata).catch((error) => {
        console.error('Failed to create RD task update notification:', error);
      });
    })
  );
};

const TASK_CLOSED_STATUSES = ['Closed', 'Deployed', 'Online', 'Rejected'];
/** One in-app row + one email per user per day (replaces per-task emails). */
const TASK_DEADLINE_DIGEST_TYPE = 'task_deadline_risk_digest';

const buildDeadlineMessage = (taskTitle, projectName, daysLeft) => {
  if (daysLeft < 0) {
    return `Task "${taskTitle}" in "${projectName}" is overdue by ${Math.abs(daysLeft)} day(s).`;
  }
  if (daysLeft === 0) {
    return `Task "${taskTitle}" in "${projectName}" is due today.`;
  }
  return `Task "${taskTitle}" in "${projectName}" is due in ${daysLeft} day(s).`;
};

const digestTitleForRows = (rows) => {
  const n = rows.length;
  if (n !== 1) {
    return `RD Task Deadline Reminders (${n} Tasks)`;
  }
  const [{ daysLeft }] = rows;
  if (daysLeft < 0) return 'Task Overdue Alert';
  if (daysLeft === 0) return 'Task Due Today';
  return 'Task Deadline Risk';
};

export const notifyTaskDeadlineRisks = async () => {
  try {
    const tasks = await prisma.rd_tasks.findMany({
      where: {
        due_date: { not: null },
        status: { notIn: TASK_CLOSED_STATUSES }
      },
      include: {
        rd_projects: {
          select: { id: true, name: true, team_lead_id: true }
        },
        users_rd_tasks_assigned_toTousers: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startOfDay = new Date(today);

    /** @type {Map<number, Map<number, { taskId: number, taskTitle: string, projectName: string, daysLeft: number, path: string, projectId: number|null }>>} */
    const byUser = new Map();

    for (const task of tasks) {
      const due = new Date(task.due_date);
      due.setHours(0, 0, 0, 0);
      const daysLeft = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (daysLeft > 3) {
        continue;
      }

      const salesProject = await findSalesProjectForTask(task.customer_ids);
      const projectName = salesProject ? salesProject.name : (task.rd_projects?.name || 'Unknown Project');
      const path = task.project_id
        ? `/rdprojects/${task.project_id}/tasks/${task.id}`
        : `/rdprojects/tasks/${task.id}`;
      const recipientIds = Array.from(new Set([
        task.assigned_to,
        task.rd_projects?.team_lead_id
      ].filter(Boolean)));

      const taskTitle = String(task.title || '').trim() || `Task ${task.id}`;

      for (const recipientId of recipientIds) {
        if (!byUser.has(recipientId)) byUser.set(recipientId, new Map());
        byUser.get(recipientId).set(task.id, {
          taskId: task.id,
          taskTitle,
          projectName,
          daysLeft,
          path,
          projectId: task.project_id ?? null
        });
      }
    }

    const userIds = [...byUser.keys()];
    if (userIds.length === 0) {
      return;
    }

    const [alreadyDigested, users] = await Promise.all([
      prisma.notifications.findMany({
        where: {
          user_id: { in: userIds },
          type: TASK_DEADLINE_DIGEST_TYPE,
          created_at: { gte: startOfDay }
        },
        select: { user_id: true }
      }),
      prisma.users.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, email: true, preferred_language: true }
      })
    ]);

    const digestedUserIds = new Set(alreadyDigested.map((n) => n.user_id));
    const userById = new Map(users.map((u) => [u.id, u]));

    for (const userId of userIds) {
      if (digestedUserIds.has(userId)) {
        continue;
      }

      const taskMap = byUser.get(userId);
      const rows = [...taskMap.values()].sort((a, b) => {
        if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
        return a.taskTitle.localeCompare(b.taskTitle);
      });

      if (rows.length === 0) {
        continue;
      }

      try {
        const title = digestTitleForRows(rows);
        const message = rows.map((r) => buildDeadlineMessage(r.taskTitle, r.projectName, r.daysLeft)).join('\n');
        const link = rows.length === 1 ? rows[0].path : '/rdprojects';

        await createNotification(userId, TASK_DEADLINE_DIGEST_TYPE, title, message, link, {
          task_ids: rows.map((r) => r.taskId),
          task_count: rows.length,
          digest: true,
          projects: rows.map((r) => ({ task_id: r.taskId, project_id: r.projectId, days_left: r.daysLeft }))
        });

        const user = userById.get(userId);
        if (user?.email) {
          const lang = user.preferred_language === 'en' ? 'en' : 'zh';
          const emailRows = rows.map((r) => ({
            taskTitle: r.taskTitle,
            projectName: r.projectName,
            daysLeft: r.daysLeft,
            openUrl: r.projectId
              ? `${config.appUrl}/rd-projects/${r.projectId}?taskId=${r.taskId}`
              : `${config.appUrl}${r.path}`
          }));
          const html = getRdTaskDeadlineDigestTemplate(String(user.name || '').trim() || 'User', emailRows, lang);
          const n = rows.length;
          const subjectSuffix =
            lang === 'zh' ? `研发任务到期提醒（${n}）` : `RD task deadline reminders (${n})`;
          await sendEmail(user.email, `[DSphere] ${subjectSuffix}`, html);
        }
      } catch (err) {
        console.error(`notifyTaskDeadlineRisks: failed for user ${userId}:`, err);
      }
    }
  } catch (error) {
    console.error('Error in notifyTaskDeadlineRisks:', error);
  }
};
