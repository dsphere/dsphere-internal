/**
 * 飞书群组服务 — 按功能模块拆分并注册到同一类
 * 处理工单相关的群组管理逻辑
 */

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];

import { isChatDisbanded } from './feishu.group.disbanded-chat.js';
import { registerFeishuGroupMethods as registerTicketGroupLifecycle } from './feishu.group.ticket-group-lifecycle.js';
import { registerFeishuGroupMethods as registerBotMessage } from './feishu.group.bot-message.js';
import { registerFeishuGroupMethods as registerUserMappingAndAnnouncement } from './feishu.group.user-mapping-and-announcement.js';
import { registerFeishuGroupMethods as registerGroupNameAndMembers } from './feishu.group.group-name-and-members.js';
import { registerFeishuGroupMethods as registerMessageBodyAndImages } from './feishu.group.message-body-and-images.js';
import { registerFeishuGroupMethods as registerParseCommandAndOperators } from './feishu.group.parse-command-and-operators.js';
import { registerFeishuGroupMethods as registerBindingAndCards } from './feishu.group.binding-and-cards.js';
import { registerFeishuGroupMethods as registerTicketContentCommands } from './feishu.group.ticket-content-commands.js';
import { registerFeishuGroupMethods as registerCommandHandlers } from './feishu.group.command-handlers.js';
import { registerFeishuGroupMethods as registerProgressNotify } from './feishu.group.progress-notify.js';

class FeishuGroupService {
  /** 飞书群名称最大长度（字符），超出时截断标题部分 */
  static FEISHU_GROUP_NAME_MAX_LEN = 50;

  /** 群名中工单状态展示文案（与 buildBindingPayload 的 statusMap 含义一致，群名用短文案） */
  static getTicketStatusLabel(status) {
    const map = {
      Open: '待处理',
      In_Progress: '处理中',
      Pending_Customer: '等待客户',
      Paused: '已暂停',
      Resolved: '已解决',
      Closed: '已关闭'
    };
    return map[status] || status || '待处理';
  }
}
registerTicketGroupLifecycle(FeishuGroupService);
registerBotMessage(FeishuGroupService);
registerUserMappingAndAnnouncement(FeishuGroupService);
registerGroupNameAndMembers(FeishuGroupService);
registerMessageBodyAndImages(FeishuGroupService);
registerParseCommandAndOperators(FeishuGroupService);
registerBindingAndCards(FeishuGroupService);
registerTicketContentCommands(FeishuGroupService);
registerCommandHandlers(FeishuGroupService);
registerProgressNotify(FeishuGroupService);

const feishuGroupService = new FeishuGroupService();
export default feishuGroupService;
export { isChatDisbanded };
