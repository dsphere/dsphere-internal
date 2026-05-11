import feishuClient from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';
import { getExtensionReplyMessages, getRawConfig } from './feishu.config.service.js';
import { buildUnboundGroupCard, buildUnlinkedAccountCard } from './feishu.card-templates.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 命令与操作人
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.parseCommand = function (text) {
    const rawText = String(text || '');
    const lowerText = rawText.toLowerCase();
    const firstLine = this._getFirstMeaningfulLine(lowerText);

    if (/^(?:\/)?(?:help|帮助)(?:\s|$)/i.test(firstLine)) {
      return { type: 'help' };
    }
    
    if (this._isStatusQueryCommand(rawText)) {
      // 提取工单ID（如果有）
      const ticketIdMatch = rawText.match(/tk-(\d+)/i);
      return {
        type: 'status', 
        ticketId: ticketIdMatch ? parseInt(ticketIdMatch[1]) : null 
      };
    }

    // 检测"已解决"相关关键字
    const resolvedKeywords = ['已解决', '解决了', '完成', '已完成', '搞定', '处理完毕', 'resolved', 'done', 'fixed'];
    if (resolvedKeywords.some(keyword => firstLine.includes(keyword))) {
      return { type: 'resolved', originalText: rawText };
    }

    // 检测「暂停工单」：暂停 / 暂停工单 + 原因（原因记录到进度）
    if (firstLine.includes('暂停工单') || (firstLine.includes('暂停') && !firstLine.includes('已暂停'))) {
      return { type: 'paused', originalText: rawText };
    }
    // 检测「开始处理」：将工单状态改为处理中并记录到进度
    if (firstLine.includes('开始处理') || firstLine.includes('继续处理')) {
      return { type: 'start_progress', originalText: rawText };
    }

    if (firstLine.includes('解散群')) {
      return { type: 'disband' };
    }

    return { type: 'unknown' };
  }
  proto._normalizeChatIds = function (id) {
    const s = (id || '').trim();
    if (!s) return [];
    const withOc = s.startsWith('oc_') ? s : `oc_${s}`;
    const withoutOc = s.startsWith('oc_') ? s.slice(3) : s;
    return [...new Set([s, withOc, withoutOc].filter(Boolean))];
  }
  proto.getNoTicketReasonMessage = async function (reason) {
    const m = await getExtensionReplyMessages();
    if (reason === 'missing_chat_id') return m.noTicketMissingChatId;
    if (reason === 'group_not_linked') return m.noTicketGroupNotLinked;
    return m.noTicketGroupNotLinked || '当前群未绑定工单，无法执行该操作。';
  }
  proto.getNoTicketReasonCard = function (reason) {
    // 未绑定工单：返回引导卡片
    if (reason === 'group_not_linked' || !reason) {
      return buildUnboundGroupCard();
    }
    // 其他原因：返回错误文本（暂无特殊卡片）
    return null;
  }
  proto.getUnlinkedAccountCard = function () {
    const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
    const bindingUrl = `${appUrl}/settings/feishu-binding`;
    return buildUnlinkedAccountCard(bindingUrl);
  }
  proto.getMentionedOpenIdsExcludingBot = async function (message) {
    const config = await getRawConfig();
    const appId = config.feishu_app_id || '';
    const botUserId = config.feishu_bot_user_id || '';
    const mentions = message?.mentions || [];
    const list = [];
    for (const mention of mentions) {
      const openId = mention.id?.open_id;
      const userId = mention.id?.user_id;
      const appIdMention = mention.id?.app_id;
      const name = (mention.name || '').trim();
      if (!openId && !userId) continue;
      if (botUserId && (openId === botUserId || userId === botUserId)) continue;
      if (appIdMention === appId) continue;
      if (name && (name.toLowerCase().includes('bot') || name.includes('机器人') || name.includes('AI-') || name.includes('Wiki') || name === '小工单')) continue;
      list.push({
        openId: openId || undefined,
        userId: userId || undefined,
        mentionName: name || undefined
      });
    }
    logger.info('[FEISHU_QUERY] 收集被@用户(已排除机器人)', { 查询依据: 'message.mentions', 人数: list.length, 查询参数列表: list.map(m => ({ open_id: m.openId, user_id: m.userId, mentionName: m.mentionName })) });
    return list;
  }
  proto.resolveOpenIdsToUserIds = async function (mentionIds) {
    if (!mentionIds?.length) return [];
    const queryParams = mentionIds.map(m => ({ open_id: m.openId, user_id: m.userId, mentionName: m.mentionName }));
    logger.info('[FEISHU_QUERY] 查人 resolveOpenIdsToUserIds 开始', { 待解析数量: mentionIds.length, 查询参数: queryParams });
    const results = [];
    for (const { openId: openIdIn, userId: userIdIn, mentionName: mentionNameIn } of mentionIds) {
      let userId = null;
      let name = '';
      let resolvedOpenId = openIdIn || '';
      logger.info('[FEISHU_QUERY] 查人 当前项', { open_id: openIdIn, user_id: userIdIn, mentionName: mentionNameIn });

      if (openIdIn) {
        const stepParams = { 步骤: 'feishu_group_members按feishu_user_id', feishu_user_id: openIdIn };
        const member = await prisma.feishu_group_members.findFirst({
          where: { feishu_user_id: openIdIn, ...(this.tenantId ? { ticket_feishu_groups: { tenant_id: this.tenantId } } : {}) },
          include: { users: { select: { id: true, name: true } } }
        });
        if (member?.users) {
          userId = member.users.id;
          name = member.users.name || '';
          resolvedOpenId = openIdIn;
          logger.info('[FEISHU_QUERY] 查人 结果', { ...stepParams, 结果: '命中', user_id: userId, user_name: name });
        } else {
          logger.info('[FEISHU_QUERY] 查人 结果', { ...stepParams, 结果: '未命中' });
        }
      }
      if (!userId) {
        let feishuUser = null;
        try {
          if (openIdIn) {
            logger.info('[FEISHU_QUERY] 查人 步骤=飞书API按open_id 查询参数', { open_id: openIdIn });
            feishuUser = await feishuClient.getUserByOpenId(openIdIn);
            logger.info('[FEISHU_QUERY] 查人 飞书API返回', { open_id: openIdIn, 有name: !!feishuUser?.name, 有email: !!(feishuUser?.email || feishuUser?.enterprise_email) });
          } else if (userIdIn) {
            logger.info('[FEISHU_QUERY] 查人 步骤=飞书API按user_id 查询参数', { user_id: userIdIn });
            feishuUser = await feishuClient.getUserByUserId(userIdIn);
            logger.info('[FEISHU_QUERY] 查人 飞书API返回', { user_id: userIdIn, 有name: !!feishuUser?.name, 有email: !!(feishuUser?.email || feishuUser?.enterprise_email) });
          }
        } catch (e) {
          if (openIdIn && userIdIn) {
            try {
              feishuUser = await feishuClient.getUserByUserId(userIdIn);
            } catch {
              logger.warn(`[FEISHU_EXT] resolveOpenIdsToUserIds open_id=${openIdIn} user_id=${userIdIn} failed`);
            }
          } else {
            logger.warn(`[FEISHU_EXT] resolveOpenIdsToUserIds open_id=${openIdIn} user_id=${userIdIn} failed: ${e?.message}`);
          }
        }
        if (feishuUser) {
          if (feishuUser.open_id) resolvedOpenId = feishuUser.open_id;
          if (feishuUser.name) name = feishuUser.name;
          const email = feishuUser.email || feishuUser.enterprise_email;
          if (email) {
            const emailTrim = email.trim();
            logger.info('[FEISHU_QUERY] 查人 步骤=users表按email 查询参数', { email: emailTrim, open_id: openIdIn });
            const user = await prisma.users.findFirst({
              where: { email: emailTrim, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
              select: { id: true, name: true }
            });
            if (user) {
              userId = user.id;
              if (!name) name = user.name || '';
              logger.info('[FEISHU_QUERY] 查人 结果', { 步骤: 'users表按email', 查询参数: { email: emailTrim }, 结果: '命中', user_id: userId });
            } else {
              logger.info('[FEISHU_QUERY] 查人 结果', { 步骤: 'users表按email', 查询参数: { email: emailTrim }, 结果: '未命中' });
            }
          }
        }
        const mentionNameTrim = mentionNameIn ? String(mentionNameIn).trim() : '';
        if (!userId && mentionNameTrim) {
          logger.info('[FEISHU_QUERY] 查人 步骤=users表按姓名精确 查询参数', { name: mentionNameTrim, open_id: openIdIn });
          const byNameExact = await prisma.users.findFirst({
            where: { name: { equals: mentionNameTrim }, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
            select: { id: true, name: true }
          });
          if (byNameExact) {
            userId = byNameExact.id;
            name = byNameExact.name || mentionNameTrim;
            logger.info('[FEISHU_QUERY] 查人 结果', { 步骤: 'users表按姓名精确', 查询参数: { name: mentionNameTrim }, 结果: '命中', user_id: userId });
          } else {
            logger.info('[FEISHU_QUERY] 查人 步骤=users表按姓名包含 查询参数', { name_contains: mentionNameTrim, open_id: openIdIn });
            const byNameContains = await prisma.users.findMany({
              where: { name: { contains: mentionNameTrim }, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
              select: { id: true, name: true },
              take: 2
            });
            if (byNameContains.length === 1) {
              userId = byNameContains[0].id;
              name = byNameContains[0].name || mentionNameTrim;
              logger.info('[FEISHU_QUERY] 查人 结果', { 步骤: 'users表按姓名包含', 查询参数: { name_contains: mentionNameTrim }, 结果: '命中', user_id: userId });
            } else {
              logger.info('[FEISHU_QUERY] 查人 结果', { 步骤: 'users表按姓名(精确+包含)', 查询参数: { name: mentionNameTrim }, 结果: '未命中', 包含匹配数: byNameContains.length });
            }
          }
        }
      }
      if (userId) results.push({ openId: resolvedOpenId || openIdIn || userIdIn || '', userId, name: name || mentionNameIn || `用户${userId}` });
    }
    logger.info('[FEISHU_QUERY] 查人 resolveOpenIdsToUserIds 结束', { 解析成功数: results.length, 目标数: mentionIds.length });
    return results;
  }
  proto.getOperatorFromMessage = async function (message, groupId) {
    const groupIdNum = groupId != null && Number.isFinite(Number(groupId)) ? Number(groupId) : null;
    const sender = message?.sender;
    const openId = sender?.sender_id?.open_id;
    const senderUserId = sender?.sender_id?.user_id;
    logger.info('[FEISHU_QUERY] getOperatorFromMessage 开始', { open_id: openId, user_id: senderUserId, group_id: groupIdNum });
    let userId = null;
    let userName = '飞书用户';
    let unresolvedReason = null;
    if (!openId && !senderUserId) {
      unresolvedReason = '消息中无 sender_id.open_id 与 sender_id.user_id';
    }

    // 1) 优先通过飞书通讯录 API 查到具体的人的信息（姓名/邮箱），再匹配系统用户
    if (!userId && (openId || senderUserId)) {
      try {
        let feishuUser = null;
        if (openId) {
          logger.info('[FEISHU_QUERY] getOperatorFromMessage 飞书通讯录API 按 open_id', { open_id: openId });
          feishuUser = await feishuClient.getUserByOpenId(openId);
        }
        if (!feishuUser && senderUserId) {
          logger.info('[FEISHU_QUERY] getOperatorFromMessage 飞书通讯录API 按 user_id', { user_id: senderUserId });
          feishuUser = await feishuClient.getUserByUserId(senderUserId);
        }
        if (feishuUser) {
          if (feishuUser.name) userName = feishuUser.name;
          const email = feishuUser.email || feishuUser.enterprise_email;
          if (email) {
            logger.info('[FEISHU_QUERY] getOperatorFromMessage 按邮箱查 users', { email: email.trim() });
            const user = await prisma.users.findFirst({
              where: { email: email.trim(), ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
              select: { id: true, name: true }
            });
            if (user) {
              userId = user.id;
              userName = user.name || userName;
              logger.info('[FEISHU_QUERY] getOperatorFromMessage 结果', { 步骤: '飞书API+邮箱匹配', 结果: '命中', user_id: userId });
            }
          }
          if (!userId && feishuUser.name && String(feishuUser.name).trim()) {
            const nameTrim = String(feishuUser.name).trim();
            logger.info('[FEISHU_QUERY] getOperatorFromMessage 按姓名精确查 users', { name: nameTrim });
            const byName = await prisma.users.findFirst({
              where: { name: { equals: nameTrim }, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
              select: { id: true, name: true }
            });
            if (byName) {
              userId = byName.id;
              userName = byName.name || userName;
              logger.info('[FEISHU_QUERY] getOperatorFromMessage 结果', { 步骤: '飞书API+姓名精确匹配', 结果: '命中', user_id: userId });
            }
            if (!userId) {
              const byContains = await prisma.users.findMany({
                where: { name: { contains: nameTrim }, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
                select: { id: true, name: true },
                take: 2
              });
              if (byContains.length === 1) {
                userId = byContains[0].id;
                userName = byContains[0].name || userName;
                logger.info('[FEISHU_QUERY] getOperatorFromMessage 结果', { 步骤: '飞书API+姓名包含匹配', 结果: '命中', user_id: userId });
              }
            }
          }
          if (userId && groupIdNum != null) {
              const usedOpenId = openId || feishuUser.open_id;
              if (usedOpenId) {
                const groupExists = await prisma.ticket_feishu_groups.findUnique({ where: { id: groupIdNum, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) }, select: { id: true } });
                if (!groupExists) {
                  logger.warn('[FEISHU_EXT] getOperatorFromMessage 跳过回写群成员：group_id 在 ticket_feishu_groups 中不存在', { group_id: groupIdNum });
                } else {
                  const existing = await prisma.feishu_group_members.findFirst({
                    where: { group_id: groupIdNum, feishu_user_id: usedOpenId, ...(this.tenantId ? { ticket_feishu_groups: { tenant_id: this.tenantId } } : {}) }
                  });
                  if (!existing) {
                    await prisma.feishu_group_members.create({
                      data: { group_id: groupIdNum, user_id: userId, feishu_user_id: usedOpenId, join_status: 'invited', invited_at: new Date(), ...(this.tenantId ? { tenant_id: this.tenantId } : {}) }
                    });
                    logger.info('[FEISHU_QUERY] getOperatorFromMessage 已回写群成员表', { group_id: groupIdNum, feishu_user_id: usedOpenId, user_id: userId });
                  }
                }
              }
              // 自动回写 users.feishu_open_id（如果为空）
              if (userId && openId) {
                const currentUser = await prisma.users.findUnique({
                  where: { id: userId },
                  select: { feishu_open_id: true }
                });
                if (currentUser && !currentUser.feishu_open_id) {
                  await prisma.users.update({
                    where: { id: userId },
                    data: { feishu_open_id: openId }
                  });
                  logger.info('[FEISHU_QUERY] getOperatorFromMessage 已回写 users.feishu_open_id', { user_id: userId, feishu_open_id: openId });
                }
              }
          }
          if (!userId) unresolvedReason = '飞书通讯录API返回了用户但无邮箱且(无姓名或姓名在系统用户中未匹配)';
        } else {
          unresolvedReason = '飞书通讯录API未返回用户或请求异常';
        }
      } catch (e) {
        logger.warn(`[FEISHU_EXT] getOperatorFromMessage 飞书API异常 open_id=${openId} user_id=${senderUserId}: ${e?.message}`);
        unresolvedReason = `飞书通讯录API请求异常: ${e?.message}`;
      }
    }

    // 2) 未通过 API 解析到时，再查 feishu_group_members（本群、任意群）
    if (!userId && openId && groupIdNum != null) {
      logger.info('[FEISHU_QUERY] 查人 getOperatorFromMessage 步骤=feishu_group_members(本群)', { 查询参数: { group_id: groupIdNum, feishu_user_id: openId } });
      const member = await prisma.feishu_group_members.findFirst({
        where: { group_id: groupIdNum, feishu_user_id: openId, ...(this.tenantId ? { ticket_feishu_groups: { tenant_id: this.tenantId } } : {}) },
        include: { users: { select: { id: true, name: true } } }
      });
      if (member?.users) {
        userId = member.users.id;
        userName = member.users.name || userName;
        logger.info('[FEISHU_QUERY] 查人 getOperatorFromMessage 结果', { 步骤: 'feishu_group_members(本群)', 结果: '命中', user_id: userId });
        // 自动回写 users.feishu_open_id（如果为空）
        if (userId && openId) {
          const currentUser = await prisma.users.findUnique({
            where: { id: userId },
            select: { feishu_open_id: true }
          });
          if (currentUser && !currentUser.feishu_open_id) {
            await prisma.users.update({
              where: { id: userId },
              data: { feishu_open_id: openId }
            });
            logger.info('[FEISHU_QUERY] getOperatorFromMessage 已回写 users.feishu_open_id', { user_id: userId, feishu_open_id: openId });
          }
        }
      }
    }
    if (!userId && openId) {
      logger.info('[FEISHU_QUERY] 查人 getOperatorFromMessage 步骤=feishu_group_members(任意群)', { 查询参数: { feishu_user_id: openId } });
      const member = await prisma.feishu_group_members.findFirst({
        where: { feishu_user_id: openId, ...(this.tenantId ? { ticket_feishu_groups: { tenant_id: this.tenantId } } : {}) },
        include: { users: { select: { id: true, name: true } } }
      });
      if (member?.users) {
        userId = member.users.id;
        userName = member.users.name || userName;
        logger.info('[FEISHU_QUERY] 查人 getOperatorFromMessage 结果', { 步骤: 'feishu_group_members(任意群)', 结果: '命中', user_id: userId });
        // 自动回写 users.feishu_open_id（如果为空）
        if (userId && openId) {
          const currentUser = await prisma.users.findUnique({
            where: { id: userId },
            select: { feishu_open_id: true }
          });
          if (currentUser && !currentUser.feishu_open_id) {
            await prisma.users.update({
              where: { id: userId },
              data: { feishu_open_id: openId }
            });
            logger.info('[FEISHU_QUERY] getOperatorFromMessage 已回写 users.feishu_open_id', { user_id: userId, feishu_open_id: openId });
          }
        }
      }
    }

    if (userId == null && unresolvedReason) {
      logger.warn('[FEISHU_QUERY] 未识别发件人原因', { 查询参数: { open_id: openId, user_id: senderUserId, group_id: groupIdNum }, 原因: unresolvedReason });
    }
    logger.info('[FEISHU_QUERY] 查人 getOperatorFromMessage 结束', { 查询参数: { open_id: openId, user_id: senderUserId, group_id: groupIdNum }, 解析结果: userId != null ? { user_id: userId, user_name: userName } : '未解析' });
    return { userId, userName };
  }
  proto.resolveSenderAndEnsureInGroup = async function (message, groupId) {
    if (!groupId) return null;
    const sender = message?.sender;
    const openId = sender?.sender_id?.open_id;
    const senderUserId = sender?.sender_id?.user_id;
    logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 开始', { 查询参数: { open_id: openId, user_id: senderUserId, group_id: groupId } });
    if (!openId && !senderUserId) return null;
    try {
      let feishuUser = null;
      if (openId) {
        logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 步骤=飞书API', { 查询参数: { open_id: openId, idType: 'open_id' } });
        feishuUser = await feishuClient.getUserByOpenId(openId);
      }
      if (!feishuUser && senderUserId) {
        logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 步骤=飞书API', { 查询参数: { user_id: senderUserId, idType: 'user_id' } });
        feishuUser = await feishuClient.getUserByUserId(senderUserId);
      }
      if (!feishuUser) {
        logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结束', { 查询参数: { open_id: openId, user_id: senderUserId }, 解析结果: '飞书API未返回用户' });
        return null;
      }
      logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 飞书API返回', { 查询参数: { open_id: openId }, 有name: !!feishuUser?.name, 有email: !!(feishuUser?.email || feishuUser?.enterprise_email) });
      let userId = null;
      let userName = feishuUser.name || '飞书用户';
      const email = feishuUser.email || feishuUser.enterprise_email;
      if (email) {
        const emailTrim = email.trim();
        logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 步骤=users表按email', { 查询参数: { email: emailTrim } });
        const user = await prisma.users.findFirst({
          where: { email: emailTrim, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
          select: { id: true, name: true }
        });
        if (user) {
          userId = user.id;
          userName = user.name || userName;
          logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结果', { 步骤: 'users表按email', 查询参数: { email: emailTrim }, 结果: '命中', user_id: userId });
        } else {
          logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结果', { 步骤: 'users表按email', 查询参数: { email: emailTrim }, 结果: '未命中' });
        }
      }
      if (!userId && feishuUser.name && String(feishuUser.name).trim()) {
        const nameTrim = String(feishuUser.name).trim();
        logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 步骤=users表按姓名', { 查询参数: { name: nameTrim } });
        const byName = await prisma.users.findFirst({
          where: { name: { equals: nameTrim }, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
          select: { id: true, name: true }
        });
        if (byName) {
          userId = byName.id;
          userName = byName.name || userName;
          logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结果', { 步骤: 'users表按姓名精确', 查询参数: { name: nameTrim }, 结果: '命中', user_id: userId });
        }
        if (!userId) {
          const byContains = await prisma.users.findMany({
            where: { name: { contains: nameTrim }, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) },
            select: { id: true, name: true },
            take: 2
          });
          if (byContains.length === 1) {
            userId = byContains[0].id;
            userName = byContains[0].name || userName;
            logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结果', { 步骤: 'users表按姓名包含', 查询参数: { name_contains: nameTrim }, 结果: '命中', user_id: userId });
          } else {
            logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结果', { 步骤: 'users表按姓名', 查询参数: { name: nameTrim }, 结果: '未命中', 包含匹配数: byContains.length });
          }
        }
      }
      if (!userId) {
        logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结束', { 查询参数: { open_id: openId, user_id: senderUserId }, 解析结果: '未匹配到系统用户' });
        return null;
      }
      const usedOpenId = openId || feishuUser.open_id;
      if (!usedOpenId) return null;
      const groupIdNum = Number(groupId);
      if (!Number.isFinite(groupIdNum)) {
        logger.warn('[FEISHU_EXT] resolveSenderAndEnsureInGroup 无效 group_id，跳过登记群成员', { group_id: groupId });
      } else {
        const groupExists = await prisma.ticket_feishu_groups.findUnique({ where: { id: groupIdNum, ...(this.tenantId ? { tenant_id: this.tenantId } : {}) }, select: { id: true } });
        if (!groupExists) {
          logger.warn('[FEISHU_EXT] resolveSenderAndEnsureInGroup 跳过登记：group_id 在 ticket_feishu_groups 中不存在', { group_id: groupIdNum });
        } else {
          logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 步骤=feishu_group_members是否存在', { 查询参数: { group_id: groupIdNum, feishu_user_id: usedOpenId } });
          const existing = await prisma.feishu_group_members.findFirst({
            where: { group_id: groupIdNum, feishu_user_id: usedOpenId, ...(this.tenantId ? { ticket_feishu_groups: { tenant_id: this.tenantId } } : {}) }
          });
          if (!existing) {
            await prisma.feishu_group_members.create({
              data: {
                group_id: groupIdNum,
                user_id: userId,
                feishu_user_id: usedOpenId,
                join_status: 'invited',
                invited_at: new Date(),
                ...(this.tenantId ? { tenant_id: this.tenantId } : {})
              }
            });
            logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 已登记发消息人', { 查询参数: { group_id: groupIdNum, feishu_user_id: usedOpenId }, 写入: { user_id: userId } });
          }
        }
      }
      logger.info('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 结束', { 查询参数: { open_id: openId, group_id: groupId }, 解析结果: { user_id: userId, user_name: userName } });
      return { userId, userName };
    } catch (e) {
      logger.warn('[FEISHU_QUERY] 查人 resolveSenderAndEnsureInGroup 异常', { 查询参数: { open_id: openId, user_id: senderUserId, group_id: groupId }, error: e?.message });
      return null;
    }
  }
}
