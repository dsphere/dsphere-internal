-- Migration: 20260306173000_feishu_integration
-- 创建飞书群组集成相关表

-- 创建工单飞书群组表
CREATE TABLE IF NOT EXISTS `ticket_feishu_groups` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ticket_id` int NOT NULL,
  `feishu_group_id` varchar(64) NOT NULL,
  `group_name` varchar(255) NOT NULL,
  `group_url` varchar(512) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` int DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ticket_id` (`ticket_id`),
  KEY `idx_feishu_group_id` (`feishu_group_id`),
  KEY `idx_feishu_created_by` (`created_by`),
  CONSTRAINT `ticket_feishu_groups_ibfk_1` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ticket_feishu_groups_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 创建飞书群组成员认录表
CREATE TABLE IF NOT EXISTS `feishu_group_members` (
  `id` int NOT NULL AUTO_INCREMENT,
  `group_id` int NOT NULL,
  `user_id` int NOT NULL,
  `feishu_user_id` varchar(64) NOT NULL,
  `join_status` varchar(20) DEFAULT 'invited',
  `invited_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `joined_at` timestamp NULL DEFAULT NULL,
  `left_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_feishu_group_member_group` (`group_id`),
  KEY `idx_feishu_group_member_user` (`user_id`),
  KEY `idx_feishu_user_id` (`feishu_user_id`),
  KEY `idx_join_status` (`join_status`),
  CONSTRAINT `feishu_group_members_ibfk_1` FOREIGN KEY (`group_id`) REFERENCES `ticket_feishu_groups` (`id`) ON DELETE CASCADE,
  CONSTRAINT `feishu_group_members_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 添加索引优化
CREATE INDEX IF NOT EXISTS `idx_ticket_feishu_ticket` ON `ticket_feishu_groups` (`ticket_id`);
CREATE INDEX IF NOT EXISTS `idx_feishu_group_id` ON `ticket_feishu_groups` (`feishu_group_id`);
CREATE INDEX IF NOT EXISTS `idx_feishu_created_by` ON `ticket_feishu_groups` (`created_by`);

CREATE INDEX IF NOT EXISTS `idx_feishu_group_member_group` ON `feishu_group_members` (`group_id`);
CREATE INDEX IF NOT EXISTS `idx_feishu_group_member_user` ON `feishu_group_members` (`user_id`);
CREATE INDEX IF NOT EXISTS `idx_feishu_user_id` ON `feishu_group_members` (`feishu_user_id`);
CREATE INDEX IF NOT EXISTS `idx_join_status` ON `feishu_group_members` (`join_status`);