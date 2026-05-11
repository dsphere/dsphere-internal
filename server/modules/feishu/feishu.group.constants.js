/** 飞书卡片及富文本消息请求体上限（开放平台文档：卡片及富文本消息请求体最大不能超过 30KB，超出返回 230025） */
export const FEISHU_CARD_BODY_MAX_BYTES = 30 * 1024;
/** 卡片中除「最近跟进」外的结构预留字节数，用于安全截断跟进内容 */
export const FEISHU_CARD_STRUCTURE_RESERVED_BYTES = 8 * 1024;
/** 「最近跟进」块最大字节数（UTF-8），超出则截断并提示 */
export const FEISHU_CARD_FOLLOWUPS_MAX_BYTES = FEISHU_CARD_BODY_MAX_BYTES - FEISHU_CARD_STRUCTURE_RESERVED_BYTES;

export const IMAGE_CONTENT_TYPE_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/heic': 'heic',
  'image/heif': 'heif'
};

/** 实际支持的指令定义（与 parseCommand / 扩展命令逻辑一致，help 据此生成） */
export const SUPPORTED_COMMANDS = [
  { type: 'help', keywords: 'help / 帮助', description: '显示此帮助信息', needTicket: false },
  { type: 'status', keywords: '状态 / status', description: '查看当前工单状态', needTicket: false },
  { type: 'resolved', keywords: '已解决 / 完成 / resolved 等', description: '将当前工单标记为已解决', needTicket: true },
  { type: 'assign', keywords: '变更负责人 / 指派 / assign + @某人', description: '将工单负责人改为被 @ 的人，并邀请入群', needTicket: true },
  { type: 'watchers', keywords: '添加关注人 / 加关注 / watch + @多人', description: '将被 @ 的人加入工单关注人，并邀请入群', needTicket: true },
  { type: 'followup', keywords: '跟进 / 记录 / 备注 / comment + 内容', description: '添加一条跟进记录（会注明谁在何时更新）', needTicket: true },
  { type: 'paused', keywords: '暂停 / 暂停工单 + 原因', description: '将工单状态改为暂停并记录原因到进度', needTicket: true },
  { type: 'start_progress', keywords: '开始处理 / 继续处理', description: '将工单状态改为处理中并记录到进度', needTicket: true },
  { type: 'disband', keywords: '解散群', description: '解散当前工单群（解除绑定并解散飞书群聊）', needTicket: true },
  { type: 'ticket_body', keywords: '工单内容 / 工单全文', description: '查看当前绑定工单的完整正文（含描述）', needTicket: true },
  { type: 'followups_5', keywords: '跟进记录', description: '最近 5 条跟进（评论+系统事件，时间倒序）', needTicket: true },
  { type: 'followups_all', keywords: '所有跟进记录', description: '全部跟进记录（时间倒序，过长时拆分多条消息）', needTicket: true }
];
