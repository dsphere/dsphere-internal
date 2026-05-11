import prisma from '../../utils/prisma.js';
import { createNotification } from '../notifications/notification.service.js';
import { getProjects } from './project.service.js';

const parseJsonArray = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const toUserId = (value) => {
  const id = Number.parseInt(`${value ?? ''}`, 10);
  return Number.isNaN(id) ? null : id;
};

const buildDigestLine = (project) => {
  const risk = project.forecastRisk || 'Low';
  const blockers = project.blockerCount ?? 0;
  const staleDays = project.staleDays ?? 0;
  const slippage = project.forecastSlippageDays ?? 0;
  const missingRoles = (project.missingStakeholderRoles || []).length;
  const nextAction = project.nextActionDate || 'n/a';
  return `[${risk}] ${project.name} | blockers=${blockers}, slippage=${slippage}d, stale=${staleDays}d, missing_roles=${missingRoles}, next_action=${nextAction}`;
};

const riskScore = (project) => {
  const riskWeight = project.forecastRisk === 'High' ? 3 : project.forecastRisk === 'Medium' ? 2 : 1;
  const blockers = project.blockerCount ?? 0;
  const stale = project.staleDays ?? 0;
  const slippage = project.forecastSlippageDays ?? 0;
  const stageGatePenalty = project.stageChecklistWarning ? 3 : 0;
  return riskWeight * 10 + blockers * 2 + Math.min(10, Math.floor(stale / 3)) + Math.min(10, slippage) + stageGatePenalty;
};

export const notifyWeeklyProjectDigest = async () => {
  try {
    const [projects, projectRecipients] = await Promise.all([
      getProjects({ fullScope: true, userId: null }),
      prisma.projects.findMany({
        select: {
          id: true,
          members: true,
          customers: {
            select: {
              following_sales_member: true
            }
          }
        }
      })
    ]);

    const recipientMap = new Map();
    for (const row of projectRecipients) {
      const recipients = new Set();
      parseJsonArray(row.members).forEach((memberId) => {
        const id = toUserId(memberId);
        if (id) recipients.add(id);
      });
      const accountManagerId = toUserId(row.customers?.following_sales_member);
      if (accountManagerId) recipients.add(accountManagerId);
      recipientMap.set(String(row.id), recipients);
    }

    const candidateProjects = projects
      .filter((project) => {
        const blockers = project.blockerCount ?? 0;
        const stale = project.staleDays ?? 0;
        const slippage = project.forecastSlippageDays ?? 0;
        return (
          blockers > 0 ||
          stale >= 7 ||
          slippage > 0 ||
          project.forecastRisk === 'High' ||
          project.forecastRisk === 'Medium' ||
          project.stageChecklistWarning
        );
      })
      .sort((a, b) => riskScore(b) - riskScore(a));

    if (candidateProjects.length === 0) return;

    const topProjects = candidateProjects.slice(0, 20);
    const digestBody = topProjects.map(buildDigestLine).join('\n');

    const userIds = new Set();
    topProjects.forEach((project) => {
      const recipients = recipientMap.get(project.id) || new Set();
      recipients.forEach((id) => userIds.add(id));
    });

    for (const userId of userIds) {
      await createNotification(
        userId,
        'weekly_project_digest',
        'Weekly Project Digest',
        digestBody,
        '/salesprojects',
        {
          generated_at: new Date().toISOString(),
          item_count: topProjects.length,
          total_risky_projects: candidateProjects.length
        }
      );
    }
  } catch (error) {
    console.error('Error in notifyWeeklyProjectDigest:', error);
  }
};
