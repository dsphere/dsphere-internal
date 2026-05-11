import feishuClient from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { SUPPORTED_COMMANDS } from './feishu.group.constants.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 用户映射与群公告入库
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.getFeishuUserIds = async function (userIds) {
    try {
      logger.info(`Getting Feishu user IDs for internal user IDs`, { userIds });

      // 1. 从数据库查询用户的邮箱
      const users = await prisma.users.findMany({
        where: {
          id: { in: userIds.map(id => parseInt(id)) }
        },
        select: {
          id: true,
          email: true,
          name: true
        }
      });

      logger.info('Found users in database', { userCount: users.length, users });

      if (users.length === 0) {
        logger.warn('No users found in database for the given IDs');
        return [];
      }

      // 2. 通过邮箱查询飞书用户ID
      const emails = users
        .map(u => u.email)
        .filter(email => email && email.trim() !== '');

      if (emails.length === 0) {
        logger.warn('No valid email addresses found');
        return [];
      }

      logger.info('Querying Feishu user IDs by emails', { emails });

      try {
        const feishuUserData = await feishuClient.getUserIdByPhoneOrEmail({ emails });

        if (!feishuUserData || !feishuUserData.user_list) {
          logger.warn('No user data returned from Feishu API');
          return [];
        }

        logger.info(`Feishu API returned ${feishuUserData.user_list.length} users`, {
          userList: feishuUserData.user_list.map(u => ({
            email: u.email,
            user_id: u.user_id
          }))
        });

        // 3. 构建用户ID到飞书open_id的映射
        // API返回格式: { email: "xxx", user_id: "ou_xxx" }
        const userIdToFeishuId = new Map();
        users.forEach(user => {
          // 使用email字段匹配（API返回的是email字符串，不是emails数组）
          const feishuUser = feishuUserData.user_list.find(
            fu => fu.email === user.email
          );
          if (feishuUser && feishuUser.user_id) {
            userIdToFeishuId.set(user.id.toString(), feishuUser.user_id);
            logger.info(`[FEISHU_MAPPING] 映射成功: 用户ID ${user.id} (${user.email}) -> 飞书open_id: ${feishuUser.user_id}`);
          } else {
            logger.warn(`[FEISHU_MAPPING] 未找到飞书用户: email=${user.email}`);
            if (feishuUser) {
              logger.warn(`[FEISHU_MAPPING] 找到的用户数据: ${JSON.stringify(feishuUser)}`);
            }
          }
        });

        // 4. 返回飞书用户ID列表（保持与输入相同的顺序）
        const feishuUserIds = userIds
          .map(id => userIdToFeishuId.get(id.toString()))
          .filter(id => id !== undefined);

        logger.info(`[FEISHU_MAPPING] 成功映射 ${feishuUserIds.length} 个飞书用户ID`, {
          feishuUserIds
        });

        return feishuUserIds;
      } catch (feishuError) {
        logger.error('Failed to query Feishu user IDs', feishuError);
        return [];
      }
    } catch (error) {
      logger.error('Failed to get Feishu user IDs:', error);
      return [];
    }
  }
  proto.getFeishuUserIdsWithMapping = async function (userIds) {
    try {
      logger.info(`Getting Feishu user IDs with mapping`, { userIds });

      const users = await prisma.users.findMany({
        where: {
          id: { in: userIds.map(id => parseInt(id, 10)).filter(Number.isFinite) }
        },
        select: { id: true, email: true, name: true }
      });

      if (users.length === 0) {
        logger.warn('No users found in database for the given IDs');
        return { feishuUserIds: [], userIds: [] };
      }

      const emails = users.map(u => u.email).filter(e => e && String(e).trim() !== '');
      if (emails.length === 0) {
        logger.warn('No valid email addresses found');
        return { feishuUserIds: [], userIds: [] };
      }

      const feishuUserData = await feishuClient.getUserIdByPhoneOrEmail({ emails });
      if (!feishuUserData?.user_list?.length) {
        logger.warn('No user data returned from Feishu API');
        return { feishuUserIds: [], userIds: [] };
      }

      const userIdToFeishuId = new Map();
      users.forEach(user => {
        const feishuUser = feishuUserData.user_list.find(fu => fu.email === user.email);
        if (feishuUser?.user_id) {
          userIdToFeishuId.set(String(user.id), feishuUser.user_id);
        }
      });

      const userIdsMapped = userIds.filter(id => userIdToFeishuId.has(String(id)));
      const feishuUserIdsMapped = userIdsMapped.map(id => userIdToFeishuId.get(String(id)));

      logger.info(`[FEISHU_MAPPING] 成对映射 ${feishuUserIdsMapped.length} 个用户`, {
        requested: userIds.length,
        mapped: feishuUserIdsMapped.length
      });

      return { feishuUserIds: feishuUserIdsMapped, userIds: userIdsMapped.map(String) };
    } catch (error) {
      logger.error('Failed to get Feishu user IDs with mapping:', error);
      return { feishuUserIds: [], userIds: [] };
    }
  }
  proto.generateGroupAnnouncement = function (ticket) {
    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    const ticketUrl = `${appUrl}/tickets/${ticket.id}`;
    const instructionLines = SUPPORTED_COMMANDS.map(c => `• @机器人 ${c.keywords} - ${c.description}`).join('\n');
    return `📋 工单信息
----------------------------
📌 标题: ${ticket.title}
🔢 编号: ${ticket.id}
📊 状态: ${ticket.status}
🚨 优先级: ${ticket.priority}
👤 创建人: ${ticket.createdByName}
👥 负责人: ${ticket.assignedToName || '未分配'}

🔗 工单链接: ${ticketUrl}

🤖 机器人指令:
${instructionLines}

请各位及时处理相关事宜！`;
  }
  proto.saveGroupInfo = async function (ticketId, groupInfo, groupName, createdBy = 4) {
    try {
      const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
      const groupUrl = `${appUrl}/tickets/${ticketId}`;
      // 统一存储为带 oc_ 前缀的群 ID，与事件回调中的 open_chat_id/chat_id 格式一致，便于查询匹配
      const rawId = groupInfo.chat_id || groupInfo.open_chat_id || '';
      const feishuGroupId = rawId.startsWith('oc_') ? rawId : rawId ? `oc_${rawId}` : rawId;

      // 检查是否已存在该工单的群组记录
      const existingGroup = await prisma.ticket_feishu_groups.findUnique({
        where: { ticket_id: ticketId }
      });

      if (existingGroup) {
        // 更新现有记录
        logger.info(`Updating existing Feishu group for ticket ${ticketId}`, { feishu_group_id: feishuGroupId });
        return await prisma.ticket_feishu_groups.update({
          where: { ticket_id: ticketId },
          data: {
            feishu_group_id: feishuGroupId,
            group_name: groupName,
            group_url: groupUrl,
            updated_at: new Date()
          }
        });
      } else {
        // 创建新记录（需写入 tenant_id，防止后续查询失败）
        const ticketRow = await prisma.tickets.findUnique({
          where: { id: ticketId },
          select: { tenant_id: true },
        });
        logger.info(`Creating new Feishu group for ticket ${ticketId}`, { feishu_group_id: feishuGroupId });
        return await prisma.ticket_feishu_groups.create({
          data: {
            ticket_id: ticketId,
            tenant_id: ticketRow?.tenant_id ?? null,
            feishu_group_id: feishuGroupId,
            group_name: groupName,
            group_url: groupUrl,
            created_at: new Date(),
            created_by: createdBy
          }
        });
      }
    } catch (error) {
      logger.error(`Failed to save Feishu group info for ticket ${ticketId}:`, error);
      throw error;
    }
  }
}
