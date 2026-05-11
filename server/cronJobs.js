import cron from 'node-cron';
import pool from './db.js';
import { getSystemTimezone } from './utils/systemTimezone.js';
import { notifyExpiration } from './modules/orders/order.notifications.js';
import * as rdProjectNotifications from './modules/rd_projects/rdProject.notifications.js';
import { notifyWeeklyProjectDigest } from './modules/projects/project.notifications.js';
import { notifyLaborContractExpirationReminders } from './modules/hrm/hrm.notifications.js';
import { getAliyunBalanceAlertSchedule, shouldRunAliyunBalanceAlertAt } from './modules/costs/aliyunBalanceAlert.service.js';
import { formatOrder } from './helpers.js';
import { processExpiredLeaveEntitlements } from './modules/leave/leave.cron.js';
import * as leaveService from './modules/leave/leave.service.js';

/** Store all scheduled tasks for restart support */
const _scheduledTasks = [];

/**
 * Wrapper around cron.schedule that stores task reference for restart
 * NOTE: timezone is NOT passed here - it will be evaluated at schedule time
 * from getSystemTimezone() inside the options object passed to cron.schedule
 */
function scheduleCron(expression, taskFn, options = {}) {
  const task = cron.schedule(expression, taskFn, options);
  _scheduledTasks.push(task);
  return task;
}

/**
 * Stop all running cron tasks and clear the task list
 */
export function stopAllCronJobs() {
  console.log(`[cron] Stopping ${_scheduledTasks.length} scheduled tasks...`);
  for (const task of _scheduledTasks) {
    task.stop();
  }
  _scheduledTasks.length = 0;
}

/**
 * Restart all cron jobs with updated timezone
 * Used when admin changes system timezone via settings
 */
export async function restartCronJobs() {
  stopAllCronJobs();
  console.log('[cron] Restarting cron jobs with updated timezone:', getSystemTimezone());
  await startCronJobs();
}

/** 将 cron/后台异常上报到系统日志（所有异常必须记录） */
function reportCronError(error, context = {}) {
  import('./modules/prod_issue_automation/prodIssueAutomation.service.js')
    .then((m) => m.captureCronError(error, context))
    .catch(() => {});
}

/** 从数据库获取所有租户 ID（不含 null） */
async function getAllTenantIds() {
  try {
    const { default: prisma } = await import('./utils/prisma.js');
    const tenants = await prisma.tenants.findMany({ select: { id: true } });
    return tenants.map(t => t.id).filter(Boolean);
  } catch {
    return [];
  }
}

export const startCronJobs = async () => {
  // Clear existing tasks first (for restart support)
  stopAllCronJobs();

  // 检查是否存在至少一个租户（用于决定是否跳过需要 tenant scope 的 job）
  let hasAnyTenant = false;
  try {
    const { default: prisma } = await import('./utils/prisma.js');
    const firstTenant = await prisma.tenants.findFirst({ select: { id: true } });
    hasAnyTenant = !!firstTenant?.id;
  } catch {
    hasAnyTenant = false;
  }
  if (!hasAnyTenant) {
    console.log(
      '[cron] No tenant found — skipping tenant-scoped jobs (Aliyun balance alert, prod issue automation, Feishu ticket reminders & automation dispatcher)'
    );
  }

  console.log('Initializing Cron Jobs...');

  // Run every day at 1:00 AM - expire expired leave entitlements
  // NOTE: on Jan 1, expiry (1 AM) runs BEFORE carryover (3 AM), so the prior-year
  //       balance is still available when carryover reads it. On normal days there is no
  //       carryover task, so expiry runs as the only morning task.
  scheduleCron('0 1 * * *', async () => {
    console.log('Running expired leave entitlements cleanup...');
    try {
      await processExpiredLeaveEntitlements();
    } catch (error) {
      console.error('Expired leave cleanup cron error:', error);
      reportCronError(error, { path: '[cron]leave_expired_cleanup' });
    }
  }, { timezone: getSystemTimezone() });

  // Run every 1st day of month at 2:00 AM - monthly auto generation
  scheduleCron('0 2 1 * *', async () => {
    console.log('Running monthly leave entitlements generation...');
    try {
      const now = new Date();
      await leaveService.generateMonthlyEntitlements(now.getFullYear(), now.getMonth() + 1);
    } catch (error) {
      console.error('Monthly leave generation cron error:', error);
      reportCronError(error, { path: '[cron]leave_monthly_generation' });
    }
  }, { timezone: getSystemTimezone() });

  // Run every hour at minute 30 - sync delivery center stats for all tenants
  scheduleCron('30 * * * *', async () => {
    console.log('Running delivery center stats sync...');
    try {
      const { runStatsSyncJob } = await import('./modules/delivery_center/deliveryCenter.statsJob.js');
      await runStatsSyncJob();
    } catch (error) {
      console.error('Delivery center stats sync cron error:', error);
      reportCronError(error, { path: '[cron]delivery_center_stats_sync' });
    }
  }, { timezone: getSystemTimezone() });

  // Run every day at 8:00 AM
  scheduleCron('0 8 * * *', async () => {
    console.log('Running daily expiration check...');
    try {
      const query = `
        SELECT o.*, c.company_name, c.following_sales_member AS account_manager
        FROM orders o
        JOIN customers c ON o.customer_id = c.id
        WHERE o.end_date IS NOT NULL
      `;
      const [rows] = await pool.query(query);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      for (const row of rows) {
        const endDate = new Date(row.end_date);
        endDate.setHours(0, 0, 0, 0);
        const diffTime = endDate - today;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const order = {
          ...formatOrder(row),
          companyName: row.company_name,
          accountManager: row.account_manager
        };
        if (diffDays === 60) {
          await notifyExpiration(order, 60);
        } else if (diffDays <= 30 && diffDays >= 0) {
          await notifyExpiration(order, diffDays);
        }
      }
    } catch (error) {
      console.error('Error in daily expiration cron job:', error);
      reportCronError(error, { path: '[cron]daily_expiration_check' });
    }
  }, { timezone: getSystemTimezone() });

  // Run every day at 9:00 AM for RD task SLA risk reminders
  scheduleCron('0 9 * * *', async () => {
    try {
      console.log('Running RD task deadline risk check...');
      if (typeof rdProjectNotifications.notifyTaskDeadlineRisks === 'function') {
        await rdProjectNotifications.notifyTaskDeadlineRisks();
      }
    } catch (error) {
      console.error('RD task deadline risk cron error:', error);
      reportCronError(error, { path: '[cron]rd_task_deadline_risk' });
    }
  }, { timezone: getSystemTimezone() });

  // Run every Monday at 9:30 AM for weekly project digest
  scheduleCron('30 9 * * 1', async () => {
    try {
      const digestEnabled = (process.env.PROJECT_WEEKLY_DIGEST_ENABLED || 'true').toLowerCase() !== 'false';
      if (!digestEnabled) {
        console.log('Weekly project digest disabled by PROJECT_WEEKLY_DIGEST_ENABLED');
        return;
      }
      console.log('Running weekly project digest...');
      await notifyWeeklyProjectDigest();
    } catch (error) {
      console.error('Weekly project digest cron error:', error);
      reportCronError(error, { path: '[cron]weekly_project_digest' });
    }
  }, { timezone: getSystemTimezone() });

  // Run every day at 8:30 AM for labor contract expiration reminders
  scheduleCron('30 8 * * *', async () => {
    try {
      console.log('Running labor contract expiration reminder check...');
      await notifyLaborContractExpirationReminders();
    } catch (error) {
      console.error('Labor contract expiration cron error:', error);
      reportCronError(error, { path: '[cron]labor_contract_expiration' });
    }
  }, { timezone: getSystemTimezone() });

  // 工单飞书群提醒：工作日每分钟检查（需有租户存在）
  if (hasAnyTenant) {
    scheduleCron('* * * * 1-5', async () => {
      try {
        const { runTicketReminders } = await import('./modules/feishu/feishu.ticket-reminder.service.js');
        await runTicketReminders();
      } catch (error) {
        console.error('Feishu ticket reminder cron error:', error);
        reportCronError(error, { path: '[cron]feishu_ticket_reminder' });
      }
    }, { timezone: getSystemTimezone() });
  }

  // feishu_group_chat_activity 只保留最近 2 天，每日 3:00 清理
  scheduleCron('0 3 * * *', async () => {
    try {
      const { cleanupFeishuGroupChatActivity } = await import('./modules/feishu/feishu.ticket-reminder.service.js');
      await cleanupFeishuGroupChatActivity();
    } catch (error) {
      console.error('Feishu group chat activity cleanup cron error:', error);
      reportCronError(error, { path: '[cron]feishu_group_chat_activity_cleanup' });
    }
  }, { timezone: getSystemTimezone() });

  // 生产问题自动化 / Aliyun 余额告警：依赖 system_settings（仅非 test 且有租户时）
  if (process.env.NODE_ENV !== 'test' && hasAnyTenant) {
    getAliyunBalanceAlertSchedule()
      .then((schedule) => {
        console.log('Aliyun balance alert cron registered', schedule);
      })
      .catch((error) => {
        console.error('Failed to load Aliyun balance alert schedule during startup:', error);
        reportCronError(error, { path: '[cron]aliyun_balance_alert_startup' });
      });

    // Aliyun 余额告警：每分钟检查，对所有 tenant 执行
    scheduleCron('* * * * *', async () => {
      try {
        const { shouldRun, schedule } = await shouldRunAliyunBalanceAlertAt(new Date());
        if (!shouldRun) {
          if (String(process.env.ALIYUN_ALERT_DEBUG || '').toLowerCase() === 'true') {
            console.log('Aliyun balance alert skipped (not due yet)', schedule);
          }
          return;
        }
        const tenantIds = await getAllTenantIds();
        for (const tenantId of tenantIds) {
          try {
            const { runAliyunBalanceAlertCheck: runCheck } = await import('./modules/costs/aliyunBalanceAlert.service.js');
            await runCheck(tenantId);
          } catch (err) {
            console.error(`Aliyun balance alert cron error for tenant=${tenantId}:`, err);
            reportCronError(err, { path: '[cron]aliyun_balance_alert', tenantId });
          }
        }
      } catch (error) {
        console.error('Aliyun balance alert cron error:', error);
        reportCronError(error, { path: '[cron]aliyun_balance_alert' });
      }
    }, { timezone: getSystemTimezone() });

    // 生产问题自动化循环：遍历所有 tenant
    const runProdIssueLoop = async () => {
      let intervalMs = 5 * 60 * 1000;
      try {
        const { getSettings } = await import('./modules/prod_issue_automation/prodIssueAutomation.service.js');
        const settings = await getSettings();
        const mins = parseInt(settings?.pollIntervalMinutes, 10);
        if (mins > 0) intervalMs = mins * 60 * 1000;
      } catch { /* use default */ }

      const tick = async () => {
        try {
          const tenantIds = await getAllTenantIds();
          for (const tenantId of tenantIds) {
            try {
              const { runPreprocessCycle } = await import('./modules/prod_issue_automation/prodIssueAutomation.service.js');
              await runPreprocessCycle(tenantId);
            } catch (err) {
              console.error(`Prod issue automation preprocess cron error for tenant=${tenantId}:`, err);
              reportCronError(err, { path: '[cron]prod_issue_automation', tenantId });
            }
          }
        } catch (error) {
          console.error('Prod issue automation preprocess cron error:', error);
          reportCronError(error, { path: '[cron]prod_issue_automation' });
        }
        setTimeout(tick, intervalMs);
      };
      setTimeout(tick, intervalMs);
    };
    runProdIssueLoop();
  }

  // 工作日历 / 法定节假日同步：每月 1 日 02:00 同步未来 3 个月数据
  scheduleCron('0 2 1 * *', async () => {
    try {
      const { syncUpcomingHolidays } = await import('./modules/feishu/feishu.holiday.service.js');
      console.log('Running holiday calendar sync...');
      const result = await syncUpcomingHolidays(3);
      console.log('Holiday sync result:', result);
    } catch (error) {
      console.error('Holiday calendar sync cron error:', error);
      reportCronError(error, { path: '[cron]holiday_calendar_sync' });
    }
  }, { timezone: getSystemTimezone() });

  // ─── 飞书自动化推送：动态调度器（每分钟检查，统一使用 Asia/Shanghai 时区） ───
  // 逻辑：每分钟触发 → 读取所有有飞书配置的 tenant → 每个 tenant 按自己的 push time 决定是否推送
  const feishuPushRanToday = {};
  if (hasAnyTenant) {
  scheduleCron('* * * * *', async () => {
    try {
      const now = new Date();
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(now);
      const hh = parts.find(p => p.type === 'hour')?.value;
      const mm = parts.find(p => p.type === 'minute')?.value;
      const currentTime = `${hh}:${mm}`;
      const dateKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });

      const hour = parseInt(hh, 10);
      if (hour < 7 || hour > 18) return;

      // 获取所有有飞书自动化配置的 tenant
      const tenantIds = await getAllTenantIds();
      const { getAutomationConfig } = await import('./modules/feishu/feishu.automation.config.service.js');
      const { isWorkday } = await import('./modules/feishu/feishu.holiday.service.js');

      for (const tenantId of tenantIds) {
        try {
          const cfg = await getAutomationConfig(tenantId);
          const projectTime = cfg.feishu_project_push_time || '09:30';
          const iterationTime = cfg.feishu_iteration_push_time || '10:00';
          const digestTime = cfg.feishu_personal_digest_push_time || '09:30';
          const projectAiWeeklyTime = cfg.feishu_project_ai_weekly_push_time || '16:00';

          const ran = (key) => feishuPushRanToday[`${dateKey}_${tenantId}_${key}`];
          const markRan = (key) => { feishuPushRanToday[`${dateKey}_${tenantId}_${key}`] = true; };

          // 项目进展推送
          if (currentTime === projectTime && !ran('project')) {
            markRan('project');
            if (await isWorkday(new Date(), tenantId)) {
              try {
                const mod = await import('./modules/feishu/feishu.project-automation.service.js');
                if (typeof mod.runProjectProgressPush === 'function') await mod.runProjectProgressPush(tenantId);
              } catch (err) {
                console.error(`[feishu_dispatcher] Project progress push error tenant=${tenantId}:`, err);
                reportCronError(err, { path: '[cron]feishu_project_progress', tenantId });
              }
            }
          }

          // 迭代进展推送
          if (currentTime === iterationTime && !ran('iteration')) {
            markRan('iteration');
            if (await isWorkday(new Date(), tenantId)) {
              try {
                const mod = await import('./modules/feishu/feishu.iteration-automation.service.js');
                if (typeof mod.runIterationProgressPush === 'function') await mod.runIterationProgressPush(tenantId);
              } catch (err) {
                console.error(`[feishu_dispatcher] Iteration progress push error tenant=${tenantId}:`, err);
                reportCronError(err, { path: '[cron]feishu_iteration_progress', tenantId });
              }
            }
          }

          // 个人摘要推送
          if (currentTime === digestTime && !ran('digest')) {
            markRan('digest');
            if (await isWorkday(new Date(), tenantId)) {
              await new Promise(r => setTimeout(r, 30000));
              try {
                const mod = await import('./modules/feishu/feishu.personal-summary.service.js');
                if (typeof mod.runPersonalDigestPush === 'function') await mod.runPersonalDigestPush(tenantId);
              } catch (err) {
                console.error(`[feishu_dispatcher] Personal digest push error tenant=${tenantId}:`, err);
                reportCronError(err, { path: '[cron]feishu_personal_digest', tenantId });
              }
            }
          }

          // AI 周报推送（仅周五）
          if (currentTime === projectAiWeeklyTime && !ran('project_ai_weekly')) {
            markRan('project_ai_weekly');
            try {
              const mod = await import('./modules/feishu/feishu.project-weekly-ai.push.service.js');
              if (typeof mod.runProjectAiWeeklyCron === 'function') await mod.runProjectAiWeeklyCron(tenantId);
            } catch (err) {
              console.error(`[feishu_dispatcher] Project AI weekly push error tenant=${tenantId}:`, err);
              reportCronError(err, { path: '[cron]feishu_project_ai_weekly', tenantId });
            }
          }

          // 迭代截止日提醒（每天 09:00）
          if (currentTime === '09:00' && !ran('deadline')) {
            markRan('deadline');
            if (await isWorkday(new Date(), tenantId)) {
              try {
                const mod = await import('./modules/feishu/feishu.personal-summary.service.js');
                if (typeof mod.checkIterationDeadlineAlerts === 'function') await mod.checkIterationDeadlineAlerts(tenantId);
              } catch (err) {
                console.error(`[feishu_dispatcher] Iteration deadline alerts error tenant=${tenantId}:`, err);
                reportCronError(err, { path: '[cron]feishu_iteration_deadline', tenantId });
              }
            }
          }
        } catch (err) {
          console.error(`[feishu_dispatcher] Tenant-level error tenant=${tenantId}:`, err);
          reportCronError(err, { path: '[cron]feishu_automation_dispatcher', tenantId });
        }
      }
    } catch (error) {
      console.error('Feishu automation dispatcher error:', error);
      reportCronError(error, { path: '[cron]feishu_automation_dispatcher' });
    }
  }, { timezone: getSystemTimezone() });
  }

  // 周五 17:00 槽位：迭代健康度快照（PRD 056-3，P2 可选）
  if (hasAnyTenant) {
  scheduleCron('0 17 * * 5', async () => {
    try {
      const { isWorkday } = await import('./modules/feishu/feishu.holiday.service.js');
      const tenantIds = await getAllTenantIds();
      for (const tenantId of tenantIds) {
        if (!(await isWorkday(new Date(), tenantId))) continue;
        try {
          const mod = await import('./modules/feishu/feishu.personal-summary.service.js');
          if (typeof mod.runHealthSnapshotPush === 'function') await mod.runHealthSnapshotPush(tenantId);
        } catch (err) {
          console.error(`Health snapshot push error tenant=${tenantId}:`, err);
          reportCronError(err, { path: '[cron]feishu_health_snapshot', tenantId });
        }
      }
    } catch (error) {
      console.error('Health snapshot push error:', error);
      reportCronError(error, { path: '[cron]feishu_health_snapshot' });
    }
  }, { timezone: getSystemTimezone() });
  }
};
