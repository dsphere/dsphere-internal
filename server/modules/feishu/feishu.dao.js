/**
 * 飞书群组数据访问对象
 * 提供数据库操作的封装接口
 */

import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-dao');

class FeishuGroupDAO {
  /**
   * 创建工单飞书群组记录
   * @param {Object} groupData 群组数据
   * @returns {Promise<Object>} 创建的群组记录
   */
  async createGroup(groupData) {
    try {
      const ticketRow = await prisma.tickets.findUnique({
        where: { id: groupData.ticketId },
        select: { tenant_id: true },
      });
      const group = await prisma.ticket_feishu_groups.create({
        data: {
          ticket_id: groupData.ticketId,
          tenant_id: ticketRow?.tenant_id ?? null,
          feishu_group_id: groupData.feishuGroupId,
          group_name: groupData.groupName,
          group_url: groupData.groupUrl,
          created_by: groupData.createdBy,
          created_at: new Date(),
          updated_at: new Date()
        },
        include: {
          tickets: {
            select: { 
              id: true, 
              title: true, 
              status: true 
            }
          },
          users: {
            select: { 
              id: true, 
              name: true 
            }
          }
        }
      });

      logger.info(`Created Feishu group record for ticket ${groupData.ticketId}`, {
        groupId: group.id,
        feishuGroupId: group.feishu_group_id
      });

      return group;
    } catch (error) {
      logger.error('Failed to create Feishu group record:', error);
      throw error;
    }
  }

  /**
   * 根据工单ID查找群组
   * @param {number} ticketId 工单ID
   * @returns {Promise<Object|null>} 群组信息
   */
  async findGroupByTicketId(ticketId) {
    try {
      const group = await prisma.ticket_feishu_groups.findUnique({
        where: { ticket_id: ticketId },
        include: {
          feishu_group_members: {
            include: {
              users: {
                select: { 
                  id: true, 
                  name: true, 
                  email: true 
                }
              }
            }
          },
          tickets: {
            select: { 
              id: true, 
              title: true, 
              status: true,
              priority: true,
              created_at: true
            }
          },
          users: {
            select: { 
              id: true, 
              name: true 
            }
          }
        }
      });

      return group;
    } catch (error) {
      logger.error(`Failed to find group for ticket ${ticketId}:`, error);
      throw error;
    }
  }

  /**
   * 根据飞书群组ID查找记录
   * @param {string} feishuGroupId 飞书群组ID
   * @returns {Promise<Object|null>} 群组信息
   */
  async findGroupByFeishuId(feishuGroupId) {
    try {
      const group = await prisma.ticket_feishu_groups.findUnique({
        where: { feishu_group_id: feishuGroupId },
        include: {
          tickets: true,
          users: true,
          feishu_group_members: true
        }
      });

      return group;
    } catch (error) {
      logger.error(`Failed to find group by Feishu ID ${feishuGroupId}:`, error);
      throw error;
    }
  }

  /**
   * 更新群组信息
   * @param {number} groupId 群组ID
   * @param {Object} updateData 更新数据
   * @returns {Promise<Object>} 更新后的群组
   */
  async updateGroup(groupId, updateData) {
    try {
      const group = await prisma.ticket_feishu_groups.update({
        where: { id: groupId },
        data: {
          ...updateData,
          updated_at: new Date()
        },
        include: {
          tickets: true,
          users: true
        }
      });

      logger.info(`Updated Feishu group ${groupId}`, { updatedFields: Object.keys(updateData) });
      return group;
    } catch (error) {
      logger.error(`Failed to update group ${groupId}:`, error);
      throw error;
    }
  }

  /**
   * 删除群组记录
   * @param {number} groupId 群组ID
   * @returns {Promise<Object>} 删除结果
   */
  async deleteGroup(groupId) {
    try {
      const result = await prisma.ticket_feishu_groups.delete({
        where: { id: groupId }
      });

      logger.info(`Deleted Feishu group ${groupId}`);
      return result;
    } catch (error) {
      logger.error(`Failed to delete group ${groupId}:`, error);
      throw error;
    }
  }

  /**
   * 批量创建群组成员认录
   * @param {Array} memberData 成员数据数组
   * @returns {Promise<Array>} 创建的成员记录
   */
  async createGroupMembers(memberData) {
    try {
      const members = await prisma.feishu_group_members.createMany({
        data: memberData.map(data => ({
          group_id: data.groupId,
          user_id: data.userId,
          feishu_user_id: data.feishuUserId,
          join_status: data.joinStatus || 'invited',
          invited_at: data.invitedAt || new Date()
        })),
        skipDuplicates: true
      });

      logger.info(`Created ${members.count} Feishu group members`);
      return members;
    } catch (error) {
      logger.error('Failed to create group members:', error);
      throw error;
    }
  }

  /**
   * 获取群组的所有成员
   * @param {number} groupId 群组ID
   * @returns {Promise<Array>} 成员列表
   */
  async getGroupMembers(groupId) {
    try {
      const members = await prisma.feishu_group_members.findMany({
        where: { group_id: groupId },
        include: {
          users: {
            select: { 
              id: true, 
              name: true, 
              email: true 
            }
          }
        },
        orderBy: { invited_at: 'asc' }
      });

      return members;
    } catch (error) {
      logger.error(`Failed to get members for group ${groupId}:`, error);
      throw error;
    }
  }

  /**
   * 更新成员状态
   * @param {number} memberId 成员ID
   * @param {Object} updateData 更新数据
   * @returns {Promise<Object>} 更新后的成员记录
   */
  async updateMemberStatus(memberId, updateData) {
    try {
      const member = await prisma.feishu_group_members.update({
        where: { id: memberId },
        data: updateData
      });

      logger.info(`Updated member ${memberId} status to ${updateData.join_status || updateData.joined_at ? 'joined' : 'left'}`);
      return member;
    } catch (error) {
      logger.error(`Failed to update member ${memberId}:`, error);
      throw error;
    }
  }

  /**
   * 删除群组成员认录
   * @param {number} memberId 成员ID
   * @returns {Promise<Object>} 删除结果
   */
  async deleteMember(memberId) {
    try {
      const result = await prisma.feishu_group_members.delete({
        where: { id: memberId }
      });

      logger.info(`Deleted member ${memberId}`);
      return result;
    } catch (error) {
      logger.error(`Failed to delete member ${memberId}:`, error);
      throw error;
    }
  }

  /**
   * 获取用户的群组参与情况
   * @param {number} userId 用户ID
   * @returns {Promise<Array>} 用户参与的群组列表
   */
  async getUserGroups(userId) {
    try {
      const groups = await prisma.feishu_group_members.findMany({
        where: { user_id: userId },
        include: {
          ticket_feishu_groups: {
            include: {
              tickets: {
                select: { 
                  id: true, 
                  title: true, 
                  status: true 
                }
              }
            }
          },
          users: {
            select: { 
              id: true, 
              name: true 
            }
          }
        },
        orderBy: { invited_at: 'desc' }
      });

      return groups;
    } catch (error) {
      logger.error(`Failed to get groups for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 检查用户是否已经是群组成员
   * @param {number} groupId 群组ID
   * @param {number} userId 用户ID
   * @returns {Promise<boolean>} 是否为成员
   */
  async isUserGroupMember(groupId, userId) {
    try {
      const member = await prisma.feishu_group_members.findFirst({
        where: {
          group_id: groupId,
          user_id: userId
        }
      });

      return !!member;
    } catch (error) {
      logger.error(`Failed to check membership for group ${groupId}, user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 获取统计信息
   * @returns {Promise<Object>} 统计数据
   */
  async getStatistics() {
    try {
      const totalGroups = await prisma.ticket_feishu_groups.count();
      const totalMembers = await prisma.feishu_group_members.count();
      
      const recentGroups = await prisma.ticket_feishu_groups.findMany({
        take: 10,
        orderBy: { created_at: 'desc' },
        include: {
          tickets: {
            select: { title: true, status: true }
          }
        }
      });

      return {
        totalGroups,
        totalMembers,
        recentGroups: recentGroups.map(g => ({
          id: g.id,
          ticketId: g.ticket_id,
          groupName: g.group_name,
          createdAt: g.created_at,
          ticketTitle: g.tickets?.title,
          ticketStatus: g.tickets?.status
        }))
      };
    } catch (error) {
      logger.error('Failed to get statistics:', error);
      throw error;
    }
  }
}

const feishuGroupDAO = new FeishuGroupDAO();
export default feishuGroupDAO;