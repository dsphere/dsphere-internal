-- -------------------------------------------------------------------
-- Table: ao_knowledge_sources — Technical Center knowledge source registry
-- -------------------------------------------------------------------
LOCK TABLES `ao_knowledge_sources` WRITE;
CREATE TABLE `ao_knowledge_sources` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_by_user_id` int DEFAULT NULL,
    `name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `source_type` enum('git','lark','internal_db','mcp') COLLATE utf8mb4_unicode_ci NOT NULL,
    `config_json` json NOT NULL,
    `sync_policy_json` json DEFAULT NULL,
    `scope` enum('global','workspace','user') COLLATE utf8mb4_unicode_ci DEFAULT 'global',
    `is_active` tinyint(4) DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_ao_knowledge_sources_tenant_name` (`tenant_id`,`name`),
    KEY `idx_ao_knowledge_sources_tenant_id` (`tenant_id`),
    KEY `idx_ao_knowledge_sources_created_by_user_id` (`created_by_user_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- Table structure for table `hrm_compensation_changes`
DROP TABLE IF EXISTS `hrm_compensation_changes`;

CREATE TABLE `hrm_compensation_changes` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `effective_date` date DEFAULT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `current_total` decimal(12, 2) NOT NULL DEFAULT '0.00',
    `proposed_total` decimal(12, 2) NOT NULL DEFAULT '0.00',
    `change_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ADJUSTMENT',
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SUBMITTED',
    `reason` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `approved_by` int DEFAULT NULL,
    `approved_at` timestamp NULL DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_hrm_compensation_changes_tenant_id` (`tenant_id`),
    KEY `idx_hrm_comp_changes_user_created` (`user_id`, `created_at`),
    KEY `idx_hrm_comp_changes_status_created` (`status`, `created_at`),
    KEY `idx_hrm_comp_changes_effective_date` (`effective_date`),
    CONSTRAINT `fk_hrm_comp_changes_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_hrm_comp_changes_approved_by` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_hrm_comp_changes_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `hrm_compensation_changes` WRITE;
UNLOCK TABLES;

-- Table structure for table `hrm_payroll_input_batches`
DROP TABLE IF EXISTS `hrm_payroll_input_batches`;

CREATE TABLE `hrm_payroll_input_batches` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `period_month` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'DRAFT',
    `snapshot_version` int NOT NULL DEFAULT '1',
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_hrm_payroll_input_batches_tenant_id` (`tenant_id`),
    KEY `idx_hrm_payroll_batches_period_snapshot` (`period_month`, `snapshot_version`),
    KEY `idx_hrm_payroll_batches_created_at` (`created_at`),
    CONSTRAINT `fk_hrm_payroll_batches_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `hrm_payroll_input_batches` WRITE;
UNLOCK TABLES;

-- Table structure for table `hrm_payroll_input_items`
DROP TABLE IF EXISTS `hrm_payroll_input_items`;

CREATE TABLE `hrm_payroll_input_items` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `batch_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `base_pay` decimal(12, 2) NOT NULL DEFAULT '0.00',
    `adjustments` decimal(12, 2) NOT NULL DEFAULT '0.00',
    `final_pay` decimal(12, 2) NOT NULL DEFAULT '0.00',
    `source_change_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_hrm_payroll_input_items_tenant_id` (`tenant_id`),
    KEY `idx_hrm_payroll_items_batch_id` (`batch_id`),
    KEY `idx_hrm_payroll_items_user_id` (`user_id`),
    KEY `idx_hrm_payroll_items_source_change_id` (`source_change_id`),
    CONSTRAINT `fk_hrm_payroll_items_batch_id` FOREIGN KEY (`batch_id`) REFERENCES `hrm_payroll_input_batches` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_hrm_payroll_items_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_hrm_payroll_items_source_change_id` FOREIGN KEY (`source_change_id`) REFERENCES `hrm_compensation_changes` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `hrm_payroll_input_items` WRITE;
UNLOCK TABLES;

-- Database Schema Version 5
-- Generated: 2026-02-11
-- Based on: init_v4.sql (all migrations through 2026-02-10)
-- This file serves as the new baseline schema for future database modifications
-- All new migrations from this point forward should be applied to this version

SET time_zone = "+00:00";

-- Table structure for table `ao_tasks`
DROP TABLE IF EXISTS `ao_tasks`;

CREATE TABLE `ao_tasks` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `workflow_instance_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `parent_task_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_id` bigint unsigned NOT NULL,
    `task_type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(256) COLLATE utf8mb4_unicode_ci NOT NULL,
    `spec_json` json NOT NULL,
    `status` enum('pending','preparing','agent_running','agent_exited','archived','cancelled','failed') COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
    `current_run_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `workspace_path` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `interaction_mode` enum('web','terminal') COLLATE utf8mb4_unicode_ci DEFAULT 'web',
    `runner_location` enum('local','remote_ssh','managed_container') COLLATE utf8mb4_unicode_ci DEFAULT 'local',
    `runner_ref` varchar(256) COLLATE utf8mb4_unicode_ci DEFAULT 'local',
    `workspace_spec_json` json DEFAULT NULL,
    `environment_ref` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `agent_type` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT 'claude_code',
    `cli_runtime_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_ao_tasks_tenant_id` (`tenant_id`),
    KEY `ao_tasks_status_created_at_index` (`status`,`created_at`),
    KEY `ao_tasks_user_id_task_type_index` (`user_id`,`task_type`),
    KEY `ao_tasks_parent_task_id_index` (`parent_task_id`),
    KEY `idx_ao_tasks_cli_runtime_id` (`cli_runtime_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `ao_tasks` WRITE;
UNLOCK TABLES;

-- Table structure for table `ao_runs`
DROP TABLE IF EXISTS `ao_runs`;

CREATE TABLE `ao_runs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` bigint unsigned NOT NULL,
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agent_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `daemon_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `session_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `pid` int DEFAULT NULL,
    `status` enum('queued','running','succeeded','failed','cancelled') COLLATE utf8mb4_unicode_ci DEFAULT 'queued',
    `started_at` datetime DEFAULT NULL,
    `finished_at` datetime DEFAULT NULL,
    `skills_snapshot_json` json DEFAULT NULL,
    `plugin_snapshot_json` json DEFAULT NULL,
    `rules_snapshot_json` json DEFAULT NULL,
    `cost_tokens_in` int DEFAULT NULL,
    `cost_tokens_out` int DEFAULT NULL,
    `cost_usd` decimal(10,4) DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_ao_runs_tenant_id` (`tenant_id`),
    KEY `idx_ao_runs_user_id` (`user_id`),
    KEY `ao_runs_task_id_started_at_index` (`task_id`,`started_at`),
    KEY `ao_runs_status_index` (`status`),
    KEY `ao_runs_daemon_id_index` (`daemon_id`),
    KEY `ao_runs_agent_id_index` (`agent_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `ao_runs` WRITE;
UNLOCK TABLES;

-- Table structure for table `ao_task_messages`
DROP TABLE IF EXISTS `ao_task_messages`;

CREATE TABLE `ao_task_messages` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` bigint unsigned NOT NULL,
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `run_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `seq` int NOT NULL,
    `msg_type` enum('assistant','user','system','result','tool_use','tool_result','progress') COLLATE utf8mb4_unicode_ci NOT NULL,
    `content_json` json NOT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_ao_task_messages_tenant_id` (`tenant_id`),
    KEY `idx_ao_task_messages_user_id` (`user_id`),
    KEY `ao_task_messages_task_id_seq_index` (`task_id`,`seq`),
    KEY `ao_task_messages_run_id_index` (`run_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `ao_task_messages` WRITE;
UNLOCK TABLES;

-- Table structure for table `ao_artifacts`
DROP TABLE IF EXISTS `ao_artifacts`;

CREATE TABLE `ao_artifacts` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` bigint unsigned NOT NULL,
    `run_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `artifact_type` enum('prd_md','arch_md','summary','raw_log','other') COLLATE utf8mb4_unicode_ci NOT NULL,
    `uri` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `inline_text` mediumtext COLLATE utf8mb4_unicode_ci,
    `meta_json` json DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_ao_artifacts_tenant_id` (`tenant_id`),
    KEY `idx_ao_artifacts_user_id` (`user_id`),
    KEY `ao_artifacts_task_id_index` (`task_id`),
    KEY `ao_artifacts_run_id_index` (`run_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `ao_artifacts` WRITE;
UNLOCK TABLES;

-- Table structure for table `agencies`
DROP TABLE IF EXISTS `agencies`;

CREATE TABLE `agencies` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agency_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `short_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `type` enum('Personal', 'Organization') COLLATE utf8mb4_unicode_ci DEFAULT 'Organization',
    `partnership_status` enum(
        'Active',
        'Negotiating',
        'Denied'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Negotiating',
    `agent_level` enum(
        'Diamond',
        'Gold',
        'Silver',
        'Personal'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Personal',
    `annual_revenue` decimal(15, 2) DEFAULT NULL,
    `employee_count` int DEFAULT NULL,
    `account_manager` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `tags` json DEFAULT NULL,
    `logo` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_agencies_tenant_id` (`tenant_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `agencies`
LOCK TABLES `agencies` WRITE;

UNLOCK TABLES;

-- Table structure for table `agency_contacts`
DROP TABLE IF EXISTS `agency_contacts`;

CREATE TABLE `agency_contacts` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agency_id` int NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `gender` enum('Male', 'Female') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `role` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `email` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `phone` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `following_member` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `communication_channel` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `agency_id` (`agency_id`),
    KEY `idx_agency_contacts_tenant_id` (`tenant_id`),
    CONSTRAINT `agency_contacts_ibfk_1` FOREIGN KEY (`agency_id`) REFERENCES `agencies` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `agency_contacts`
LOCK TABLES `agency_contacts` WRITE;

UNLOCK TABLES;

-- Table structure for table `ai_model_configs`
DROP TABLE IF EXISTS `ai_model_configs`;

CREATE TABLE `ai_model_configs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `source` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'custom',
    `platform_model_config_id` int unsigned DEFAULT NULL,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `api_key` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `base_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `model_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `model_alias` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `is_active` tinyint(1) DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_ai_model_tenant_provider_model_name` (`tenant_id`, `provider`, `model_name`),
    UNIQUE KEY `uq_ai_model_tenant_model_alias` (`tenant_id`, `model_alias`),
    KEY `idx_ai_model_configs_platform_model_config_id` (`platform_model_config_id`),
    CONSTRAINT `fk_ai_model_configs_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `ai_model_configs`
LOCK TABLES `ai_model_configs` WRITE;

UNLOCK TABLES;

-- Table structure for table `audit_logs`
DROP TABLE IF EXISTS `audit_logs`;

CREATE TABLE `audit_logs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `action` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `entity_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `entity_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `details` text COLLATE utf8mb4_unicode_ci,
    `ip_address` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_audit_logs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`)
) ENGINE = InnoDB AUTO_INCREMENT = 4 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `audit_logs`
LOCK TABLES `audit_logs` WRITE;

insert into
    `audit_logs` (
        `action`,
        `created_at`,
        `details`,
        `entity_id`,
        `entity_type`,
        `id`,
        `ip_address`,
        `user_id`,
        `user_name`
    )
values (
        'DELETE',
        '2026-01-26 07:19:29.000',
        'Deleted customer: TechNova Solutions',
        '4',
        'Customer',
        1,
        NULL,
        '0',
        'Xu Zhen'
    ),
    (
        'DELETE',
        '2026-01-26 07:19:32.000',
        'Deleted customer: TechNova Solutions',
        '3',
        'Customer',
        2,
        NULL,
        '0',
        'Xu Zhen'
    ),
    (
        'DELETE',
        '2026-01-26 07:19:35.000',
        'Deleted customer: TechNova Solutions',
        '2',
        'Customer',
        3,
        NULL,
        '0',
        'Xu Zhen'
    );

UNLOCK TABLES;

-- Table structure for table `ai_call_audit`
DROP TABLE IF EXISTS `ai_call_audit`;

CREATE TABLE `ai_call_audit` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `request_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `skill_name` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `source` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `session_or_trace_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `duration_ms` int unsigned DEFAULT NULL,
    `result_status` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_input` text COLLATE utf8mb4_unicode_ci,
    `ai_output` text COLLATE utf8mb4_unicode_ci,
    `request_params` text COLLATE utf8mb4_unicode_ci,
    `response_summary` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_ai_call_audit_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `request_id` (`request_id`),
    KEY `skill_name` (`skill_name`),
    KEY `created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `ai_call_audit` WRITE;
UNLOCK TABLES;

-- Table structure for table `access_permission_denials`
DROP TABLE IF EXISTS `access_permission_denials`;

CREATE TABLE `access_permission_denials` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `denial_kind` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `required_permission` text COLLATE utf8mb4_unicode_ci,
    `module_code` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `http_method` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
    `path` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `page_uri` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `ip_address` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_access_permission_denials_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `user_id` (`user_id`),
    KEY `denial_kind` (`denial_kind`),
    KEY `created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `access_permission_denials` WRITE;
UNLOCK TABLES;

-- Table structure for table `bank_accounts`
DROP TABLE IF EXISTS `bank_accounts`;

CREATE TABLE `bank_accounts` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int DEFAULT NULL,
    `bank_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_number` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `routing_number` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `swift_code` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'USD',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_bank_accounts_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    CONSTRAINT `bank_accounts_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `bank_accounts`
LOCK TABLES `bank_accounts` WRITE;

UNLOCK TABLES;

UNLOCK TABLES;

-- Table structure for table `chat_history`
DROP TABLE IF EXISTS `chat_history`;

CREATE TABLE `chat_history` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `session_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_id` int DEFAULT NULL,
    `user_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `role` enum('user', 'assistant', 'system') COLLATE utf8mb4_unicode_ci NOT NULL,
    `content` longtext COLLATE utf8mb4_unicode_ci,
    `content_json` json DEFAULT NULL,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_chat_history_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `chat_history`
LOCK TABLES `chat_history` WRITE;

UNLOCK TABLES;

-- Table structure for table `ai_chat_attachments`
DROP TABLE IF EXISTS `ai_chat_attachments`;

CREATE TABLE `ai_chat_attachments` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `session_id` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `chat_history_id` int DEFAULT NULL,
    `oss_object_key` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `original_file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `mime_type` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_size` int NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_ai_chat_attachments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_ai_chat_attach_session` (`session_id`),
    KEY `idx_ai_chat_attach_user` (`user_id`),
    KEY `idx_ai_chat_attach_history` (`chat_history_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `ai_chat_attachments` WRITE;

UNLOCK TABLES;

-- Table structure for table `cloud_credentials`
DROP TABLE IF EXISTS `cloud_credentials`;

CREATE TABLE `cloud_credentials` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_secret` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `region` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_cloud_credentials_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    CONSTRAINT `cloud_credentials_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `cloud_credentials`
LOCK TABLES `cloud_credentials` WRITE;

UNLOCK TABLES;

-- Table structure for table `communication_channels`
DROP TABLE IF EXISTS `communication_channels`;

CREATE TABLE `communication_channels` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    KEY `idx_communication_channels_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `name` (`name`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `communication_channels`
LOCK TABLES `communication_channels` WRITE;

INSERT INTO
    `communication_channels` (`name`)
VALUES ('WeChat'),
    ('DingTalk'),
    ('Lark'),
    ('WeCom'),
    ('Phone'),
    ('Email');

UNLOCK TABLES;

-- Table structure for table `company_bank_accounts`
DROP TABLE IF EXISTS `company_bank_accounts`;

CREATE TABLE `company_bank_accounts` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `tax_number` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_number` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bank_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bank_address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `contact_phone` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `contact_address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_company_bank_accounts_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `company_bank_accounts`
LOCK TABLES `company_bank_accounts` WRITE;

UNLOCK TABLES;

-- Table structure for table `contacts`
DROP TABLE IF EXISTS `contacts`;

CREATE TABLE `contacts` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_id` int DEFAULT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `gender` enum('Male', 'Female') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `role` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `email` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `phone` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `following_member` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `communication_channel` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    KEY `idx_contacts_tenant_id` (`tenant_id`),
    CONSTRAINT `contacts_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `contacts`
LOCK TABLES `contacts` WRITE;

UNLOCK TABLES;

-- Table structure for table `customer_addresses`
DROP TABLE IF EXISTS `customer_addresses`;

CREATE TABLE `customer_addresses` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    KEY `idx_customer_addresses_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    CONSTRAINT `customer_addresses_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customer_addresses`
LOCK TABLES `customer_addresses` WRITE;

UNLOCK TABLES;

-- Table structure for table `customer_costs`
DROP TABLE IF EXISTS `customer_costs`;

CREATE TABLE `customer_costs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `date` date NOT NULL,
    `service_type` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `resource_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_name` text COLLATE utf8mb4_unicode_ci,
    `provider` enum(
        'Aliyun',
        'AWS',
        'Azure',
        'Tencent'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Aliyun',
    `amount` decimal(15, 2) NOT NULL,
    `region` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_customer_costs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    CONSTRAINT `customer_costs_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customer_costs`
LOCK TABLES `customer_costs` WRITE;

UNLOCK TABLES;

-- Table structure for table `customers`
DROP TABLE IF EXISTS `customers`;

CREATE TABLE `customers` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `company_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `short_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `industry` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `region` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `country` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `city` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` enum(
        'New',
        'Active',
        'Prospect',
        'Churned',
        'InActive',
        'Competitor',
        'Misleads'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'New',
    `sales_channel` enum(
        'Direct Selling',
        'Agency Factor'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Direct Selling',
    `agency_id` int DEFAULT NULL,
    `employee_count` int DEFAULT NULL,
    `phone_number` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `tax_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `website` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `supplier_platform` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `logo` longtext COLLATE utf8mb4_unicode_ci,
    `following_sales_member` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `tags` json DEFAULT NULL,
    `sales_module_ids` json DEFAULT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `import_background` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `agency_id` (`agency_id`),
    KEY `idx_customers_tenant_id` (`tenant_id`),
    KEY `idx_customers_product_line_id` (`product_line_id`),
    CONSTRAINT `customers_ibfk_1` FOREIGN KEY (`agency_id`) REFERENCES `agencies` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB AUTO_INCREMENT = 5 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customers`
LOCK TABLES `customers` WRITE;

insert into
    `customers` (
        `agency_id`,
        `city`,
        `company_name`,
        `country`,
        `created_at`,
        `employee_count`,
        `id`,
        `import_background`,
        `industry`,
        `logo`,
        `phone_number`,
        `region`,
        `sales_channel`,
        `short_name`,
        `status`,
        `supplier_platform`,
        `tags`,
        `tax_id`,
        `updated_at`,
        `website`
    )
values (
        NULL,
        'San Francisco',
        'TechNova Solutions',
        'USA',
        '2026-01-26 07:13:35.000',
        150,
        1,
        'Acquired from TechCrunch Expo',
        'Software',
        NULL,
        '+1-555-0100',
        'NA',
        'Direct Selling',
        'TechNova',
        'Active',
        'portal.technova.com',
        '["High Value", "SaaS", "Renewal Soon"]',
        'US-99887766',
        '2026-01-26 07:13:35.000',
        'www.technova.com'
    );

UNLOCK TABLES;

-- Table structure for table `customer_follow_ups`
DROP TABLE IF EXISTS `customer_follow_ups`;

CREATE TABLE `customer_follow_ups` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_id` int NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Update',
    `description` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_customer_follow_ups_customer_created_at` (`customer_id`, `created_at`),
    KEY `idx_customer_follow_ups_type` (`type`),
    KEY `idx_customer_follow_ups_tenant_id` (`tenant_id`),
    CONSTRAINT `customer_follow_ups_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customer_follow_ups`
LOCK TABLES `customer_follow_ups` WRITE;

UNLOCK TABLES;

-- Table structure for table `customer_deploy_logs`
DROP TABLE IF EXISTS `customer_deploy_logs`;

CREATE TABLE `customer_deploy_logs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `content` longtext COLLATE utf8mb4_unicode_ci,
    `environment` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `deploy_date` date DEFAULT NULL,
    `status` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Planned',
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_customer_deploy_logs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_customer_deploy_logs_customer_id` (`customer_id`),
    KEY `idx_customer_deploy_logs_deploy_date` (`deploy_date`),
    KEY `idx_customer_deploy_logs_status` (`status`),
    KEY `idx_customer_deploy_logs_created_by` (`created_by`),
    CONSTRAINT `customer_deploy_logs_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `customer_deploy_logs_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customer_deploy_logs`
LOCK TABLES `customer_deploy_logs` WRITE;

UNLOCK TABLES;

-- Table structure for table `customer_marketing_docs`
DROP TABLE IF EXISTS `customer_marketing_docs`;

CREATE TABLE `customer_marketing_docs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_id` int unsigned DEFAULT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum('Brochure','Datasheet','Whitepaper','CaseStudy','Presentation','Video','Other') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other',
    `source_type` enum('Upload','URL') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Upload',
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size` bigint DEFAULT NULL,
    `comments` longtext COLLATE utf8mb4_unicode_ci,
    `uploaded_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_customer_marketing_docs_tenant_id` (`tenant_id`),
    KEY `idx_customer_marketing_docs_customer_id` (`customer_id`),
    KEY `idx_customer_marketing_docs_type` (`type`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customer_marketing_docs`
LOCK TABLES `customer_marketing_docs` WRITE;

UNLOCK TABLES;

-- Table structure for table `expense_categories`
DROP TABLE IF EXISTS `expense_categories`;

CREATE TABLE `expense_categories` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `subcategory` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `icon_svg` text COLLATE utf8mb4_unicode_ci,
    `subcategory_icon_svg` text COLLATE utf8mb4_unicode_ci,
    `is_active` tinyint(1) DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_expense_categories_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_expense_categories_name` (`name`)
) ENGINE = InnoDB AUTO_INCREMENT = 13 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `expense_categories`
LOCK TABLES `expense_categories` WRITE;

insert into
    `expense_categories` (
        `created_at`,
        `id`,
        `is_active`,
        `name`
    )
values (
        '2026-01-26 07:13:35.000',
        1,
        1,
        'Travel'
    ),
    (
        '2026-01-26 07:13:35.000',
        2,
        1,
        'Meals'
    ),
    (
        '2026-01-26 07:13:35.000',
        3,
        1,
        'Accommodation'
    ),
    (
        '2026-01-26 07:13:35.000',
        4,
        1,
        'Office Supplies'
    ),
    (
        '2026-01-26 07:13:35.000',
        5,
        1,
        'Transportation'
    ),
    (
        '2026-01-26 07:13:35.000',
        6,
        1,
        'Other'
    );

UNLOCK TABLES;

-- Table structure for table `expense_claims`
DROP TABLE IF EXISTS `expense_claims`;

CREATE TABLE `expense_claims` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `amount` decimal(15, 2) NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'USD',
    `category` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `subcategory` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `date` date NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'Pending',
        'Approved',
        'Rejected',
        'Paid'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
    `city` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `attachments` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `report_id` int unsigned DEFAULT NULL,
    KEY `idx_expense_claims_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `user_id` (`user_id`),
    KEY `fk_expense_report` (`report_id`),
    CONSTRAINT `expense_claims_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_expense_report` FOREIGN KEY (`report_id`) REFERENCES `expense_reports` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `expense_claims`
LOCK TABLES `expense_claims` WRITE;

UNLOCK TABLES;

-- Table structure for table `expense_limits`
DROP TABLE IF EXISTS `expense_limits`;

CREATE TABLE `expense_limits` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `role` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `category_id` int NOT NULL,
    `amount` decimal(15, 2) NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'USD',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_expense_limits_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `unique_role_category` (`role`, `category_id`),
    KEY `category_id` (`category_id`),
    CONSTRAINT `expense_limits_ibfk_1` FOREIGN KEY (`category_id`) REFERENCES `expense_categories` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `expense_limits`
LOCK TABLES `expense_limits` WRITE;

UNLOCK TABLES;

-- Table structure for table `expense_reports`
DROP TABLE IF EXISTS `expense_reports`;

CREATE TABLE `expense_reports` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `total_amount` decimal(10, 2) NOT NULL DEFAULT '0.00',
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'CNY',
    `status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Draft',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `current_approver_id` int DEFAULT NULL,
    `approval_stage` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Draft',
    `rejection_reason` text COLLATE utf8mb4_unicode_ci,
    PRIMARY KEY (`id`),
    KEY `expense_reports_user_id_foreign` (`user_id`),
    KEY `fk_report_approver` (`current_approver_id`),
    KEY `idx_expense_reports_tenant_id` (`tenant_id`),
    CONSTRAINT `expense_reports_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
    CONSTRAINT `fk_report_approver` FOREIGN KEY (`current_approver_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `expense_reports`
LOCK TABLES `expense_reports` WRITE;

UNLOCK TABLES;

-- Table structure for table `invoices`
DROP TABLE IF EXISTS `invoices`;

CREATE TABLE `invoices` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL COMMENT 'User who uploaded the invoice',
    `file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Original filename',
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'OSS file path',
    `file_url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Permanent OSS URL',
    `file_type` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'MIME type',
    `file_size` int DEFAULT NULL COMMENT 'File size in bytes',
    `md5` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'MD5 hash for deduplication',
    `amount` decimal(10, 2) DEFAULT NULL COMMENT 'Invoice amount',
    `invoice_date` date DEFAULT NULL COMMENT 'Invoice date',
    `invoice_number` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Invoice number',
    `seller` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Seller/vendor name',
    `invoice_type` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Invoice type',
    `city` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'City',
    `category` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Expense category',
    `subcategory` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Expense subcategory',
    `parse_failed` tinyint(1) DEFAULT '0' COMMENT 'Whether parsing failed',
    `notes` text COLLATE utf8mb4_unicode_ci COMMENT 'User notes',
    `expense_claim_id` int DEFAULT NULL COMMENT 'Linked expense claim ID',
    `is_used` tinyint(1) DEFAULT '0' COMMENT 'Whether invoice is used in a claim',
    `employee_loan_writeoff_id` int DEFAULT NULL COMMENT 'Employee loan payment order using this invoice',
    `employee_loan_writeoff_invoice_status` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'in_flow | posted',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_invoices_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_user_id` (`user_id`),
    KEY `idx_invoice_date` (`invoice_date`),
    KEY `idx_is_used` (`is_used`),
    KEY `idx_expense_claim_id` (`expense_claim_id`),
    KEY `idx_created_at` (`created_at`),
    KEY `idx_invoices_el_writeoff_id` (`employee_loan_writeoff_id`),
    KEY `idx_invoices_el_writeoff_status` (`employee_loan_writeoff_invoice_status`),
    CONSTRAINT `invoices_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `invoices`
LOCK TABLES `invoices` WRITE;

UNLOCK TABLES;

-- Table structure for table `expense_report_items`
DROP TABLE IF EXISTS `expense_report_items`;

CREATE TABLE `expense_report_items` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `report_id` int unsigned NOT NULL,
    `invoice_id` int NOT NULL,
    `amount` decimal(10, 2) DEFAULT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `invoice_snapshot` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_expense_report_items_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uniq_report_invoice` (`report_id`, `invoice_id`),
    KEY `idx_report_id` (`report_id`),
    KEY `idx_invoice_id` (`invoice_id`),
    CONSTRAINT `fk_report_item_report` FOREIGN KEY (`report_id`) REFERENCES `expense_reports` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_report_item_invoice` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `expense_report_items`
LOCK TABLES `expense_report_items` WRITE;

UNLOCK TABLES;

-- Table structure for table `employee_loan_advances`
DROP TABLE IF EXISTS `employee_loan_writeoff_approvals`;
DROP TABLE IF EXISTS `employee_loan_advance_approvals`;
DROP TABLE IF EXISTS `employee_loan_writeoff_allocations`;
DROP TABLE IF EXISTS `employee_loan_writeoffs`;
DROP TABLE IF EXISTS `employee_loan_advances`;
DROP TABLE IF EXISTS `counterparty_accounts`;
DROP TABLE IF EXISTS `counterparty_entities`;

CREATE TABLE `counterparty_entities` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `entity_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `remark` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_by_user_id` int NOT NULL,
    `is_active` tinyint(1) NOT NULL DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `counterparty_entities_entity_type_index` (`entity_type`),
    KEY `counterparty_entities_created_by_user_id_index` (`created_by_user_id`),
    KEY `counterparty_entities_is_active_index` (`is_active`),
    KEY `idx_counterparty_entities_tenant_id` (`tenant_id`),
    CONSTRAINT `counterparty_entities_created_by_user_id_foreign` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE `counterparty_accounts` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `counterparty_entity_id` int unsigned NOT NULL,
    `account_type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
    `is_default` tinyint(1) NOT NULL DEFAULT '0',
    `is_active` tinyint(1) NOT NULL DEFAULT '1',
    `account_holder` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bank_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_number` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `cnaps_code` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '联行号',
    `bank_region` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '开户省市',
    `branch_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '分支行',
    `alipay_logon_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_cp_accounts_entity_active` (`counterparty_entity_id`, `is_active`),
    KEY `counterparty_accounts_counterparty_entity_id_index` (`counterparty_entity_id`),
    KEY `idx_counterparty_accounts_tenant_id` (`tenant_id`),
    CONSTRAINT `counterparty_accounts_counterparty_entity_id_foreign` FOREIGN KEY (`counterparty_entity_id`) REFERENCES `counterparty_entities` (`id`) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE `employee_loan_advances` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL COMMENT 'Applicant',
    `amount` decimal(15, 2) NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `purpose` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `repayment_note` text COLLATE utf8mb4_unicode_ci,
    `need_writeoff` tinyint(1) NOT NULL DEFAULT '1',
    `invoice_file_ids` json DEFAULT NULL,
    `payee_snapshot` json DEFAULT NULL,
    `counterparty_entity_id` int unsigned DEFAULT NULL,
    `counterparty_account_id` int unsigned DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
    `remaining_amount` decimal(15, 2) NOT NULL DEFAULT '0.00' COMMENT 'Unsettled: advance amount minus cumulative posted payment-order allocations; equals full amount after cashier confirms paid',
    `paid_at` timestamp NULL DEFAULT NULL,
    `paid_by_user_id` int DEFAULT NULL,
    `rejection_reason` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_employee_loan_advances_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_employee_loan_advances_user_created` (`user_id`, `created_at`),
    KEY `idx_employee_loan_advances_status` (`status`),
    KEY `employee_loan_advances_counterparty_entity_id_index` (`counterparty_entity_id`),
    KEY `employee_loan_advances_counterparty_account_id_index` (`counterparty_account_id`),
    CONSTRAINT `employee_loan_advances_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `employee_loan_advances_counterparty_entity_id_foreign` FOREIGN KEY (`counterparty_entity_id`) REFERENCES `counterparty_entities` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `employee_loan_advances_counterparty_account_id_foreign` FOREIGN KEY (`counterparty_account_id`) REFERENCES `counterparty_accounts` (`id`) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `employee_loan_advances` WRITE;

UNLOCK TABLES;

-- Table structure for table `employee_loan_writeoffs`
CREATE TABLE `employee_loan_writeoffs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `total_amount` decimal(15, 2) NOT NULL,
    `invoice_attachment_refs` json DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `invoice_ai_snapshot` json DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
    `posted_at` timestamp NULL DEFAULT NULL,
    `rejection_reason` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_employee_loan_writeoffs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_employee_loan_writeoffs_user_created` (`user_id`, `created_at`),
    KEY `idx_employee_loan_writeoffs_status` (`status`),
    CONSTRAINT `employee_loan_writeoffs_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `employee_loan_writeoffs` WRITE;

UNLOCK TABLES;

-- Table structure for table `employee_loan_writeoff_allocations`
CREATE TABLE `employee_loan_writeoff_allocations` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `writeoff_id` int NOT NULL,
    `advance_id` int NOT NULL,
    `sequence_order` int NOT NULL,
    `allocated_amount` decimal(15, 2) NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_employee_loan_writeoff_allocations_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_writeoff_alloc_seq` (`writeoff_id`, `sequence_order`),
    KEY `idx_alloc_advance_id` (`advance_id`),
    CONSTRAINT `el_alloc_writeoff_fk` FOREIGN KEY (`writeoff_id`) REFERENCES `employee_loan_writeoffs` (`id`) ON DELETE CASCADE,
    CONSTRAINT `el_alloc_advance_fk` FOREIGN KEY (`advance_id`) REFERENCES `employee_loan_advances` (`id`) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `employee_loan_writeoff_allocations` WRITE;

UNLOCK TABLES;

-- Table structure for table `employee_loan_advance_approvals`
CREATE TABLE `employee_loan_advance_approvals` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `advance_id` int NOT NULL,
    `approver_id` int DEFAULT NULL,
    `approver_role` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `step_order` int NOT NULL,
    `status` enum('Pending', 'Approved', 'Rejected', 'Skipped') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Pending',
    `comments` text COLLATE utf8mb4_unicode_ci,
    `acted_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_employee_loan_advance_approvals_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_el_adv_app_adv_step` (`advance_id`, `step_order`),
    KEY `idx_el_adv_app_adv_status` (`advance_id`, `status`),
    CONSTRAINT `el_adv_app_advance_fk` FOREIGN KEY (`advance_id`) REFERENCES `employee_loan_advances` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `employee_loan_advance_approvals` WRITE;

UNLOCK TABLES;

-- Table structure for table `employee_loan_writeoff_approvals`
CREATE TABLE `employee_loan_writeoff_approvals` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `writeoff_id` int NOT NULL,
    `approver_id` int DEFAULT NULL,
    `approver_role` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `step_order` int NOT NULL,
    `status` enum('Pending', 'Approved', 'Rejected', 'Skipped') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Pending',
    `comments` text COLLATE utf8mb4_unicode_ci,
    `acted_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_employee_loan_writeoff_approvals_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_el_wo_app_wo_step` (`writeoff_id`, `step_order`),
    CONSTRAINT `el_wo_app_writeoff_fk` FOREIGN KEY (`writeoff_id`) REFERENCES `employee_loan_writeoffs` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `employee_loan_writeoff_approvals` WRITE;

UNLOCK TABLES;

-- Table structure for table `industries`
DROP TABLE IF EXISTS `industries`;

CREATE TABLE `industries` (
    `id` int NOT NULL AUTO_INCREMENT,
    `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `name` (`name`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `industries`
LOCK TABLES `industries` WRITE;

UNLOCK TABLES;

-- Table structure for table `interactions`
DROP TABLE IF EXISTS `interactions`;

CREATE TABLE `interactions` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int DEFAULT NULL,
    `contact_id` int DEFAULT NULL,
    `type` enum(
        'Email',
        'Call',
        'Meeting',
        'Note'
    ) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `date` date DEFAULT NULL,
    `summary` text COLLATE utf8mb4_unicode_ci,
    `details` longtext COLLATE utf8mb4_unicode_ci,
    `sentiment` enum(
        'Positive',
        'Neutral',
        'Negative'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Neutral',
    `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_interactions_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    KEY `contact_id` (`contact_id`),
    CONSTRAINT `interactions_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `interactions_ibfk_2` FOREIGN KEY (`contact_id`) REFERENCES `contacts` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `interactions`
LOCK TABLES `interactions` WRITE;

UNLOCK TABLES;

-- Table structure for table `candidates`
DROP TABLE IF EXISTS `candidates`;

CREATE TABLE `candidates` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `job_id` int DEFAULT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `phone` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `age` int DEFAULT NULL,
    `gender` enum(
        'Male',
        'Female',
        'Other',
        'Prefer not to say'
    ) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `resume_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` enum(
        'New',
        'Screening',
        'Interview',
        'Offer',
        'Hired',
        'Rejected'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'New',
    `rating` int DEFAULT '0',
    `stability` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `skills` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `notes` text COLLATE utf8mb4_unicode_ci,
    `parsed_data` json DEFAULT NULL,
    `education_history` json DEFAULT NULL,
    `work_experience` json DEFAULT NULL,
    `project_experience` json DEFAULT NULL,
    `certificates` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `job_id` (`job_id`),
    KEY `idx_candidates_tenant_id` (`tenant_id`),
    CONSTRAINT `candidates_ibfk_1` FOREIGN KEY (`job_id`) REFERENCES `job_postings` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `candidates`
LOCK TABLES `candidates` WRITE;

UNLOCK TABLES;

-- Table structure for table `interviews`
DROP TABLE IF EXISTS `interviews`;

CREATE TABLE `interviews` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `candidate_id` int NOT NULL,
    `interviewer_id` int DEFAULT NULL,
    `interviewers` json DEFAULT NULL COMMENT 'Array of interviewer IDs for multi-select support',
    `scheduled_at` datetime DEFAULT NULL,
    `duration_minutes` int DEFAULT '30',
    `type` enum('Phone', 'Video', 'On-site') COLLATE utf8mb4_unicode_ci DEFAULT 'Video',
    `status` enum(
        'Scheduled',
        'Completed',
        'Cancelled'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Scheduled',
    `feedback` text COLLATE utf8mb4_unicode_ci,
    `rating` int DEFAULT NULL,
    `comments` text COLLATE utf8mb4_unicode_ci COMMENT 'Optional comments or notes about the interview',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `candidate_id` (`candidate_id`),
    KEY `interviewer_id` (`interviewer_id`),
    KEY `idx_interviews_tenant_id` (`tenant_id`),
    CONSTRAINT `interviews_ibfk_1` FOREIGN KEY (`candidate_id`) REFERENCES `candidates` (`id`) ON DELETE CASCADE,
    CONSTRAINT `interviews_ibfk_2` FOREIGN KEY (`interviewer_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `interviews`
LOCK TABLES `interviews` WRITE;

UNLOCK TABLES;

-- Table structure for table `interview_feedback`
DROP TABLE IF EXISTS `interview_feedback`;

CREATE TABLE `interview_feedback` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `interview_id` int NOT NULL,
    `interviewer_id` int NOT NULL,
    `candidate_id` int NOT NULL,
    `result` enum('Pass', 'Reject', 'On-hold') COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Interview result: Pass, Reject, or On-hold',
    `rating` int DEFAULT NULL COMMENT 'Rating from 1-5 stars',
    `feedback` text COLLATE utf8mb4_unicode_ci COMMENT 'Detailed feedback about the interview',
    `strengths` text COLLATE utf8mb4_unicode_ci COMMENT 'Candidate strengths noted during interview',
    `weaknesses` text COLLATE utf8mb4_unicode_ci COMMENT 'Areas for improvement noted during interview',
    `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_interview_feedback_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `interview_id` (`interview_id`),
    KEY `interviewer_id` (`interviewer_id`),
    KEY `candidate_id` (`candidate_id`),
    CONSTRAINT `interview_feedback_ibfk_1` FOREIGN KEY (`interview_id`) REFERENCES `interviews` (`id`) ON DELETE CASCADE,
    CONSTRAINT `interview_feedback_ibfk_2` FOREIGN KEY (`interviewer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `interview_feedback_ibfk_3` FOREIGN KEY (`candidate_id`) REFERENCES `candidates` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `interview_feedback`
LOCK TABLES `interview_feedback` WRITE;

UNLOCK TABLES;

-- Table structure for table `candidate_evaluations`
DROP TABLE IF EXISTS `candidate_evaluations`;

CREATE TABLE `candidate_evaluations` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `candidate_id` int NOT NULL,
    `job_id` int NOT NULL,
    `overall_score` int NOT NULL COMMENT 'Overall evaluation score 0-100',
    `recommendation` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Highly Recommended|Recommended|Consider|Not Recommended',
    `strengths` json DEFAULT NULL COMMENT 'Array of candidate strengths',
    `weaknesses` json DEFAULT NULL COMMENT 'Array of candidate weaknesses',
    `skills_match` int DEFAULT NULL COMMENT 'Skills match percentage 0-100',
    `experience_match` int DEFAULT NULL COMMENT 'Experience match percentage 0-100',
    `education_match` int DEFAULT NULL COMMENT 'Education match percentage 0-100',
    `summary` text COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'AI-generated evaluation summary',
    `evaluation_data` json DEFAULT NULL COMMENT 'Full evaluation response from AI',
    `candidate_snapshot` json DEFAULT NULL COMMENT 'Snapshot of candidate data at evaluation time',
    `job_snapshot` json DEFAULT NULL COMMENT 'Snapshot of job posting data at evaluation time',
    `evaluated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_candidate_id` (`candidate_id`),
    KEY `idx_job_id` (`job_id`),
    KEY `idx_overall_score` (`overall_score`),
    KEY `idx_evaluated_at` (`evaluated_at`),
    KEY `idx_candidate_evaluations_tenant_id` (`tenant_id`),
    CONSTRAINT `candidate_evaluations_ibfk_1` FOREIGN KEY (`candidate_id`) REFERENCES `candidates` (`id`) ON DELETE CASCADE,
    CONSTRAINT `candidate_evaluations_ibfk_2` FOREIGN KEY (`job_id`) REFERENCES `job_postings` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `candidate_evaluations`
LOCK TABLES `candidate_evaluations` WRITE;

UNLOCK TABLES;

-- Table structure for table `job_postings`
DROP TABLE IF EXISTS `job_postings`;

CREATE TABLE `job_postings` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `department` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `location` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `type` enum(
        'Full-time',
        'Part-time',
        'Contract',
        'Internship'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Full-time',
    `status` enum(
        'Open',
        'Closed',
        'Draft',
        'On Hold'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Open',
    `description` text COLLATE utf8mb4_unicode_ci,
    `requirements` text COLLATE utf8mb4_unicode_ci,
    `salary_range` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `posted_date` date DEFAULT(curdate()),
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_job_postings_tenant_id` (`tenant_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `job_postings`
LOCK TABLES `job_postings` WRITE;

UNLOCK TABLES;

-- Table structure for table `login_codes`
DROP TABLE IF EXISTS `login_codes`;

CREATE TABLE `login_codes` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `code` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `expires_at` timestamp NULL DEFAULT NULL,
    KEY `idx_login_codes_tenant_id` (`tenant_id`),
    PRIMARY KEY (`email`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `login_codes`
LOCK TABLES `login_codes` WRITE;

UNLOCK TABLES;

-- Table structure for table `auth_refresh_tokens`
DROP TABLE IF EXISTS `auth_refresh_tokens`;

CREATE TABLE `auth_refresh_tokens` (
    `id` int NOT NULL AUTO_INCREMENT,
    `user_id` int NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `token_hash` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_agent` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `ip_address` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `expires_at` timestamp NOT NULL,
    `revoked_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_auth_refresh_tokens_hash` (`token_hash`),
    KEY `idx_auth_refresh_tokens_user_tenant` (`user_id`, `tenant_id`),
    KEY `idx_auth_refresh_tokens_expires_at` (`expires_at`),
    KEY `idx_auth_refresh_tokens_revoked_at` (`revoked_at`),
    KEY `idx_auth_refresh_tokens_tenant_id` (`tenant_id`),
    CONSTRAINT `fk_auth_refresh_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_auth_refresh_tokens_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `auth_refresh_tokens`
LOCK TABLES `auth_refresh_tokens` WRITE;

UNLOCK TABLES;

-- Table structure for table `orders`
DROP TABLE IF EXISTS `orders`;

CREATE TABLE `orders` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_id` int NOT NULL,
    `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `project_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `requirement` text COLLATE utf8mb4_unicode_ci,
    `deployment_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'SaaS',
    `pay_mode` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Annual',
    `order_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'New',
    `product_features` json DEFAULT NULL,
    `contract_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `license_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_count` int DEFAULT '0',
    `total_price` decimal(15, 2) DEFAULT '0.00',
    `agreed_unit_price` decimal(15, 2) DEFAULT '0.00',
    `received_payment` decimal(15, 2) DEFAULT '0.00',
    `invoice_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `payment_schedule` json DEFAULT NULL,
    `quote_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_orders_created_by` (`created_by`),
    KEY `customer_id` (`customer_id`),
    KEY `idx_orders_tenant_id` (`tenant_id`),
    CONSTRAINT `orders_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `orders`
LOCK TABLES `orders` WRITE;

UNLOCK TABLES;

-- Table structure for table `price_rules`
DROP TABLE IF EXISTS `price_rules`;

CREATE TABLE `price_rules` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `rule_type` enum('Agent', 'Tiered', 'OneTime') COLLATE utf8mb4_unicode_ci NOT NULL,
    `level_name` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `min_qty` int DEFAULT NULL,
    `max_qty` int DEFAULT NULL,
    `discount` decimal(5, 2) DEFAULT '0.00',
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_price_rules_tenant_id` (`tenant_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `price_rules`
LOCK TABLES `price_rules` WRITE;

UNLOCK TABLES;

-- -------------------------------------------------------------------
-- product_lines must exist before product_features / rd_projects FKs (baseline moved earlier).
-- -------------------------------------------------------------------
DROP TABLE IF EXISTS `product_lines`;

CREATE TABLE `product_lines` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `git_repo` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `ai_coding_property` json DEFAULT NULL,
    `database_meta` json DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `logo_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `website` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_lines_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

ALTER TABLE `customers`
ADD CONSTRAINT `fk_customers_product_line_id` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL;

-- Table structure for table `product_features`
DROP TABLE IF EXISTS `product_features`;

CREATE TABLE `product_features` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `category` enum(
        'Functionality',
        'Service',
        'Storage'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Functionality',
    `deployment_types` json DEFAULT NULL,
    `price_dsphere` decimal(15, 2) DEFAULT '0.00',
    `min_unit_limit` int DEFAULT '1',
    `is_optional` tinyint(1) DEFAULT '0',
    `unit_category` enum(
        'Product User',
        'Storage Capacity',
        'Bandwidth',
        'Concurrency',
        'Instance'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Product User',
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `resource_menu_ref` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_features_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_product_features_product_line_id` (`product_line_id`),
    CONSTRAINT `product_features_product_line_id_foreign` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_features`
LOCK TABLES `product_features` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_events`
DROP TABLE IF EXISTS `project_events`;

CREATE TABLE `project_events` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Update',
    `description` longtext COLLATE utf8mb4_unicode_ci,
    `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_project_events_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `project_id` (`project_id`),
    CONSTRAINT `project_events_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_events`
LOCK TABLES `project_events` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_event_tags`
DROP TABLE IF EXISTS `project_event_tags`;

CREATE TABLE `project_event_tags` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `usage_count` int DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_event_tags_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `project_event_tags_name_unique` (`name`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `project_event_tags` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_event_tag_links`
DROP TABLE IF EXISTS `project_event_tag_links`;

CREATE TABLE `project_event_tag_links` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `event_id` int NOT NULL,
    `tag_id` int unsigned NOT NULL,
    KEY `idx_project_event_tag_links_tenant_id` (`tenant_id`),
    PRIMARY KEY (`event_id`, `tag_id`),
    KEY `project_event_tag_links_tag_id` (`tag_id`),
    CONSTRAINT `project_event_tag_links_event_fk` FOREIGN KEY (`event_id`) REFERENCES `project_events` (`id`) ON DELETE CASCADE,
    CONSTRAINT `project_event_tag_links_tag_fk` FOREIGN KEY (`tag_id`) REFERENCES `project_event_tags` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `project_event_tag_links` WRITE;

UNLOCK TABLES;

-- Table structure for table `sales_project`
DROP TABLE IF EXISTS `sales_project`;

CREATE TABLE `sales_project` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `status` enum(
        'Planning',
        'In Progress',
        'Completed',
        'On Hold'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Planning',
    `sales_phase` enum(
        'Initiating',
        'Initiated',
        'Quoting',
        'Contracted',
        'Cancelled'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Initiating',
    `delivery_status` enum(
        'Not Started',
        'Delivering',
        'Completed',
        'On Hold'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Not Started',
    `members` json DEFAULT NULL,
    `product_line_ids` json DEFAULT NULL,
    `owner_id` int DEFAULT NULL COMMENT 'Sales project owner / 项目负责人 (PRD 055 v1.1)',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_sales_project_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    KEY `idx_projects_owner_id` (`owner_id`),
    CONSTRAINT `projects_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `projects_owner_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `sales_project`
LOCK TABLES `sales_project` WRITE;

UNLOCK TABLES;

-- Table structure for table `quote_items`
DROP TABLE IF EXISTS `quote_items`;

CREATE TABLE `quote_items` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `quote_id` int NOT NULL,
    `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `quantity` int DEFAULT '1',
    `unit_price` decimal(15, 2) DEFAULT '0.00',
    `amount` decimal(15, 2) DEFAULT '0.00',
    KEY `idx_quote_items_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `quote_id` (`quote_id`),
    CONSTRAINT `quote_items_ibfk_1` FOREIGN KEY (`quote_id`) REFERENCES `quotes` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `quote_items`
LOCK TABLES `quote_items` WRITE;

UNLOCK TABLES;

-- Table structure for table `quotes`
DROP TABLE IF EXISTS `quotes`;

CREATE TABLE `quotes` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_id` int NOT NULL,
    `project_id` int DEFAULT NULL,
    `quote_number` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` enum(
        'Draft',
        'Review',
        'Approved',
        'Sent',
        'Accepted',
        'Rejected'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Draft',
    `recipient` enum('Customer', 'Agent') COLLATE utf8mb4_unicode_ci DEFAULT 'Customer',
    `issue_date` date DEFAULT NULL,
    `valid_until` date DEFAULT NULL,
    `total_amount` decimal(15, 2) DEFAULT '0.00',
    `notes` text COLLATE utf8mb4_unicode_ci,
    `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `deployment_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'SaaS',
    `pay_mode` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Annual',
    `quote_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Standard',
    `agent_level` enum(
        'Diamond',
        'Gold',
        'Silver',
        'Personal'
    ) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `agency_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `upgrade_unit_price` decimal(10, 2) DEFAULT NULL,
    `unit_category` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_count` int DEFAULT '0',
    `description` text COLLATE utf8mb4_unicode_ci,
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    KEY `project_id` (`project_id`),
    KEY `idx_quotes_tenant_id` (`tenant_id`),
    CONSTRAINT `quotes_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `quotes_ibfk_2` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `quotes`
LOCK TABLES `quotes` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_projects`
DROP TABLE IF EXISTS `rd_projects`;

CREATE TABLE `rd_projects` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'Planning',
        'In Progress',
        'Testing',
        'Completed',
        'On Hold',
        'Cancelled'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Planning',
    `priority` enum(
        'Low',
        'Medium',
        'High',
        'Critical'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `start_date` date DEFAULT NULL,
    `target_date` date DEFAULT NULL,
    `budget` decimal(15, 2) DEFAULT NULL,
    `actual_cost` decimal(15, 2) DEFAULT '0.00',
    `team_lead_id` int DEFAULT NULL,
    `members` json DEFAULT NULL,
    `customer_ids` json DEFAULT NULL,
    `tags` json DEFAULT NULL,
    `progress` int DEFAULT '0',
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    KEY `idx_rd_projects_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_rd_projects_product_line_id` (`product_line_id`),
    KEY `team_lead_id` (`team_lead_id`),
    KEY `created_by` (`created_by`),
    CONSTRAINT `rd_projects_ibfk_1` FOREIGN KEY (`team_lead_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_projects_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_projects_ibfk_3` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_projects`
LOCK TABLES `rd_projects` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_project_weekly_reports`
DROP TABLE IF EXISTS `rd_project_weekly_reports`;

CREATE TABLE `rd_project_weekly_reports` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `period_start` date DEFAULT NULL,
    `period_end` date DEFAULT NULL,
    `content` text COLLATE utf8mb4_unicode_ci,
    `rows_json` json DEFAULT NULL,
    `stats_json` json DEFAULT NULL,
    `generated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_rd_project_weekly_reports_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_rd_project_weekly_reports_project_id` (`project_id`),
    KEY `idx_rd_project_weekly_reports_generated_by` (`generated_by`),
    KEY `idx_rd_project_weekly_reports_created_at` (`created_at`),
    CONSTRAINT `rd_project_weekly_reports_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `rd_projects` (`id`) ON DELETE CASCADE,
    CONSTRAINT `rd_project_weekly_reports_ibfk_2` FOREIGN KEY (`generated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_project_weekly_reports`
LOCK TABLES `rd_project_weekly_reports` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_task_saved_views` (migration 20260309153000)
DROP TABLE IF EXISTS `rd_task_saved_views`;

CREATE TABLE `rd_task_saved_views` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `project_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `view_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
    `filters` json NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_rd_task_saved_views_tenant_id` (`tenant_id`),
    PRIMARY KEY (`user_id`, `project_id`, `view_id`),
    KEY `idx_rd_task_saved_views_user_project` (`user_id`, `project_id`),
    CONSTRAINT `rd_task_saved_views_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `rd_task_saved_views` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_task_design_docs`
DROP TABLE IF EXISTS `rd_task_design_docs`;

CREATE TABLE `rd_task_design_docs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `doc_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `doc_url` varchar(2048) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_rd_task_design_docs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_rd_task_design_docs_task_type` (`task_id`, `doc_type`),
    KEY `idx_rd_task_design_docs_task_id` (`task_id`),
    CONSTRAINT `rd_task_design_docs_ibfk_1` FOREIGN KEY (`task_id`) REFERENCES `rd_tasks` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_task_design_docs`
LOCK TABLES `rd_task_design_docs` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_task_followups`
DROP TABLE IF EXISTS `rd_task_followups`;

CREATE TABLE `rd_task_followups` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_rd_task_followups_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `task_id` (`task_id`),
    KEY `user_id` (`user_id`),
    CONSTRAINT `rd_task_followups_ibfk_1` FOREIGN KEY (`task_id`) REFERENCES `rd_tasks` (`id`) ON DELETE CASCADE,
    CONSTRAINT `rd_task_followups_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_task_followups`
LOCK TABLES `rd_task_followups` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_tasks`
DROP TABLE IF EXISTS `rd_tasks`;

CREATE TABLE `rd_tasks` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `project_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `expectation` text COLLATE utf8mb4_unicode_ci,
    `status` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT 'New' COMMENT 'Task status (formerly ENUM; VARCHAR for automation/custom labels)',
    `priority` enum(
        'Low',
        'Medium',
        'High',
        'Critical'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `assigned_to` int DEFAULT NULL,
    `follower_ids` json DEFAULT NULL COMMENT 'Array of follower member IDs',
    `created_by` int DEFAULT NULL,
    `due_date` date DEFAULT NULL,
    `completed_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `product_module` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `customer_ids` json DEFAULT NULL,
    `attachments` json DEFAULT NULL,
    `category` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Product Demand',
    `customer_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `prd_link` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_requirement_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_page` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `iteration_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `ticket_ids` json DEFAULT NULL COMMENT 'Array of linked ticket IDs',
    `ticket_titles` json DEFAULT NULL COMMENT 'Array of linked ticket titles',
    `env_server_address` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_backend_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_frontend_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_extension_base_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_extension_biz_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_browser_version_mac` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_browser_version_windows` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_extension_base_version` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_extension_biz_version` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_user_account` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `env_user_password` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `blocked_by_task_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `blocker_reason` text COLLATE utf8mb4_unicode_ci,
    `parent_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `cursor_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `ai_workflow_progress` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Cursor/flow pipeline progress (automation workflow-callback)',
    `qa_module_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `qa_resource_menu_ref` json DEFAULT NULL,
    `severity` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    KEY `idx_rd_tasks_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `project_id` (`project_id`),
    KEY `assigned_to` (`assigned_to`),
    KEY `idx_rd_tasks_created_by` (`created_by`),
    KEY `idx_rd_tasks_product_line_id` (`product_line_id`),
    KEY `idx_rd_tasks_product_requirement_id` (`product_requirement_id`),
    KEY `idx_rd_tasks_iteration_id` (`iteration_id`),
    KEY `idx_rd_tasks_blocked_by_task_id` (`blocked_by_task_id`),
    KEY `idx_rd_tasks_parent_id` (`parent_id`),
    KEY `idx_rd_tasks_qa_module_id` (`qa_module_id`),
    CONSTRAINT `rd_tasks_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `rd_projects` (`id`) ON DELETE CASCADE,
    CONSTRAINT `rd_tasks_ibfk_2` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_tasks_ibfk_3` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_tasks_ibfk_4` FOREIGN KEY (`blocked_by_task_id`) REFERENCES `rd_tasks` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_tasks_ibfk_5` FOREIGN KEY (`parent_id`) REFERENCES `rd_tasks` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_tasks_ibfk_6` FOREIGN KEY (`qa_module_id`) REFERENCES `qa_modules` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_tasks`
LOCK TABLES `rd_tasks` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_task_agent_assignees`
DROP TABLE IF EXISTS `rd_task_agent_assignees`;

CREATE TABLE `rd_task_agent_assignees` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agent_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agent_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_rd_task_agent_assignees_tenant_id` (`tenant_id`),
    PRIMARY KEY (`task_id`),
    KEY `idx_rd_task_agent_assignees_agent_type` (`agent_type`),
    CONSTRAINT `rd_task_agent_assignees_ibfk_1` FOREIGN KEY (`task_id`) REFERENCES `rd_tasks` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_task_agent_assignees`
LOCK TABLES `rd_task_agent_assignees` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_task_activity_buffer` (aggregated follow-up for rapid desc/expectation autosaves)
DROP TABLE IF EXISTS `rd_task_activity_buffer`;

CREATE TABLE `rd_task_activity_buffer` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `baseline_json` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
    `last_activity_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_rd_task_activity_buffer_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_rd_task_activity_buffer_task_user` (`task_id`, `user_id`),
    KEY `idx_rd_task_activity_buffer_task_id` (`task_id`),
    KEY `idx_rd_task_activity_buffer_last_activity` (`last_activity_at`),
    CONSTRAINT `rd_task_activity_buffer_ibfk_1` FOREIGN KEY (`task_id`) REFERENCES `rd_tasks` (`id`) ON DELETE CASCADE,
    CONSTRAINT `rd_task_activity_buffer_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `rd_task_activity_buffer` WRITE;

UNLOCK TABLES;

-- Table structure for table `roles`
DROP TABLE IF EXISTS `roles`;

CREATE TABLE `roles` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `display_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `permissions` json DEFAULT NULL,
    `page_access` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_roles_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_roles_tenant_name` (`tenant_id`, `name`)
) ENGINE = InnoDB AUTO_INCREMENT = 6 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `roles`
LOCK TABLES `roles` WRITE;

insert into
    `roles` (
        `created_at`,
        `description`,
        `display_name`,
        `id`,
        `name`,
        `permissions`,
        `updated_at`
    )
values (
        '2026-01-26 07:13:35.000',
        'Full system access',
        NULL,
        1,
        'Admin',
        '["DASHBOARD", "LIST", "ORDERS", "PROJECTS", "COST_CONTROL", "DUN_PAYMENT", "MEMBERS", "AUDIT", "SETTINGS", "EXPENSE_CLAIM"]',
        '2026-01-26 07:13:35.000'
    ),
    (
        '2026-01-26 07:13:35.000',
        'Access to dashboard, customer lists, projects and orders',
        NULL,
        2,
        'Sales',
        '["DASHBOARD", "LIST", "ORDERS", "PROJECTS", "EXPENSE_CLAIM"]',
        '2026-01-26 07:13:35.000'
    ),
    (
        '2026-01-26 07:13:35.000',
        'Focus on orders and payments',
        NULL,
        3,
        'Accountant',
        '["DASHBOARD", "ORDERS", "DUN_PAYMENT", "EXPENSE_CLAIM"]',
        '2026-01-26 07:13:35.000'
    ),
    (
        '2026-01-27 10:45:00.000',
        'Human Resources - Access to team members, recruitment, and employee management',
        NULL,
        4,
        'HR',
        '["DASHBOARD", "MEMBERS", "RECRUITMENT", "EXPENSE_CLAIM"]',
        '2026-01-27 10:45:00.000'
    ),
    (
        '2026-03-21 12:00:00.000',
        'Implicit baseline for all authenticated users',
        NULL,
        5,
        'LoggedInUser',
        '[]',
        '2026-03-21 12:00:00.000'
    );

UNLOCK TABLES;

-- Table structure for table `system_settings`
DROP TABLE IF EXISTS `system_settings`;

CREATE TABLE `system_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `site_name` longtext COLLATE utf8mb4_unicode_ci,
    `maintenance_mode` longtext COLLATE utf8mb4_unicode_ci,
    `product_modules` longtext COLLATE utf8mb4_unicode_ci,
    `company_name` longtext COLLATE utf8mb4_unicode_ci,
    `company_short_name` longtext COLLATE utf8mb4_unicode_ci,
    `company_tax_id` longtext COLLATE utf8mb4_unicode_ci,
    `company_address` longtext COLLATE utf8mb4_unicode_ci,
    `company_phone` longtext COLLATE utf8mb4_unicode_ci,
    `company_email` longtext COLLATE utf8mb4_unicode_ci,
    `company_website` longtext COLLATE utf8mb4_unicode_ci,
    `company_logo` longtext COLLATE utf8mb4_unicode_ci,
    `prd_risk_model` longtext COLLATE utf8mb4_unicode_ci,
    `access_denial_automation_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `access_denial_system_log_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `access_denial_feishu_chat_id` longtext COLLATE utf8mb4_unicode_ci,
    `access_denial_create_ticket_and_group` longtext COLLATE utf8mb4_unicode_ci,
    `access_denial_cooldown_seconds` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    CONSTRAINT `fk_system_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `system_settings`
LOCK TABLES `system_settings` WRITE;

UNLOCK TABLES;

-- Ticket automation / prod issue defaults (migrated from `system_settings` `ticket_automation_*` keys)
DROP TABLE IF EXISTS `tenant_ticket_settings`;

CREATE TABLE `tenant_ticket_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `ticket_automation_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `ticket_automation_default_customer_id` longtext COLLATE utf8mb4_unicode_ci,
    `ticket_automation_default_assignee_id` longtext COLLATE utf8mb4_unicode_ci,
    `ticket_automation_dedup_window_minutes` longtext COLLATE utf8mb4_unicode_ci,
    `ticket_automation_frequency_threshold` longtext COLLATE utf8mb4_unicode_ci,
    `ticket_automation_system_user_id` longtext COLLATE utf8mb4_unicode_ci,
    `ticket_automation_poll_interval_minutes` longtext COLLATE utf8mb4_unicode_ci,
    `ticket_automation_global_watcher_user_ids` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    CONSTRAINT `fk_tenant_ticket_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Aliyun balance alert + commodity map JSON (migrated from `system_settings` `aliyun_*` keys)
DROP TABLE IF EXISTS `tenant_aliyun_balance_settings`;

CREATE TABLE `tenant_aliyun_balance_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `aliyun_balance_alert_rules_json` longtext COLLATE utf8mb4_unicode_ci,
    `aliyun_balance_alert_state_json` longtext COLLATE utf8mb4_unicode_ci,
    `aliyun_balance_alert_schedule_json` longtext COLLATE utf8mb4_unicode_ci,
    `aliyun_balance_alert_last_run_json` longtext COLLATE utf8mb4_unicode_ci,
    `aliyun_commodity_map_json` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    CONSTRAINT `fk_tenant_aliyun_balance_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- MCP HTTP settings (migrated from `system_settings` `mcp_*` keys; mcp_token = v1 tenant ciphertext)
DROP TABLE IF EXISTS `tenant_mcp_settings`;

CREATE TABLE `tenant_mcp_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `mcp_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `mcp_token` longtext COLLATE utf8mb4_unicode_ci,
    `mcp_permission` longtext COLLATE utf8mb4_unicode_ci,
    `mcp_endpoint` longtext COLLATE utf8mb4_unicode_ci,
    `mcp_ip_whitelist` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    CONSTRAINT `fk_tenant_mcp_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Customer registration IMAP settings (tenant-scoped; `cust_reg_imap_pass` = v1 ciphertext)
DROP TABLE IF EXISTS `tenant_email_settings`;

CREATE TABLE `tenant_email_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `cust_reg_content_keywords` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_host` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_pass` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_port` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_user` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_mail_folder` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_subject_filter` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    CONSTRAINT `fk_tenant_email_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Customer registration mail configs (multi-row, tenant-scoped; `cust_reg_imap_pass` = v1 ciphertext)
DROP TABLE IF EXISTS `tenant_customer_registration_mail_configs`;

CREATE TABLE `tenant_customer_registration_mail_configs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `cust_reg_content_keywords` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_host` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_pass` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_port` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_imap_user` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_mail_folder` longtext COLLATE utf8mb4_unicode_ci,
    `cust_reg_subject_filter` longtext COLLATE utf8mb4_unicode_ci,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_tenant_customer_mail_configs_tenant_id` (`tenant_id`),
    KEY `idx_tenant_customer_mail_configs_product_line_id` (`product_line_id`),
    KEY `idx_tenant_customer_mail_configs_tenant_enabled` (`tenant_id`, `is_enabled`),
    CONSTRAINT `fk_tenant_customer_mail_configs_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_tenant_customer_mail_configs_product_line_id` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `tenant_customer_registration_mail_configs`
LOCK TABLES `tenant_customer_registration_mail_configs` WRITE;

UNLOCK TABLES;

-- OSS mode / platform bucket / temp OSS (migrated from `system_settings`; temp key columns = v1 ciphertext)
DROP TABLE IF EXISTS `tenant_oss_settings`;

CREATE TABLE `tenant_oss_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `oss_storage_mode` longtext COLLATE utf8mb4_unicode_ci,
    `oss_platform_bucket_id` longtext COLLATE utf8mb4_unicode_ci,
    `temp_oss_access_key_id` longtext COLLATE utf8mb4_unicode_ci,
    `temp_oss_access_key_secret` longtext COLLATE utf8mb4_unicode_ci,
    `temp_oss_bucket` longtext COLLATE utf8mb4_unicode_ci,
    `temp_oss_region` longtext COLLATE utf8mb4_unicode_ci,
    `temp_oss_endpoint` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    CONSTRAINT `fk_tenant_oss_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Per-tenant AI module model assignments (migrated from system_settings `ai_module_model.*` keys)
DROP TABLE IF EXISTS `ai_module_model_assignments`;

CREATE TABLE `ai_module_model_assignments` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `module_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `assignment_value` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_ai_module_model_assign_tenant_module` (`tenant_id`, `module_key`),
    KEY `idx_ai_module_model_assign_tenant_id` (`tenant_id`),
    CONSTRAINT `fk_ai_module_model_assign_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `ai_module_model_assignments`
LOCK TABLES `ai_module_model_assignments` WRITE;

UNLOCK TABLES;

-- Per-tenant AI assistant component access flags (default deny when row is absent)
DROP TABLE IF EXISTS `ai_assistant_component_access`;

CREATE TABLE `ai_assistant_component_access` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `component_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `can_read` tinyint(1) NOT NULL DEFAULT '0',
    `can_update` tinyint(1) NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_ai_assistant_component_access_tenant_component` (`tenant_id`, `component_key`),
    KEY `idx_ai_assistant_component_access_tenant_id` (`tenant_id`),
    CONSTRAINT `fk_ai_assistant_component_access_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `ai_assistant_component_access`
LOCK TABLES `ai_assistant_component_access` WRITE;

UNLOCK TABLES;

-- Per-tenant Feishu parameters: one row per tenant (migrated from system_settings / former EAV `feishu_%` keys)
DROP TABLE IF EXISTS `feishu_tenant_settings`;

CREATE TABLE `feishu_tenant_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `feishu_app_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `feishu_app_secret` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_encrypt_key` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_verification_token` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_card_template_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_progress_template_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_bot_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_qr_login_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_use_long_connection` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_bot_user_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reminder_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reminder_times` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reminder_text` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reminder_active_hours` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_button_card_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_as_followup_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_send_welcome_card` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_no_ticket_missing_chat_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_no_ticket_group_not_linked` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_assign_owner_success` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_assign_owner_no_target` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_add_watchers_success` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_add_watchers_no_target` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_followup_success` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_reply_followup_no_content` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_sales_group_chat_ids` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_iteration_group_reply` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_sales_group_reply` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_unknown_group_reply` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_automation_project_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_automation_iteration_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_automation_personal_digest_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_automation_health_snapshot_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_automation_realtime_alerts_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_project_progress_interval_default` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_automation_timezone` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_personal_digest_channel` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_rd_digest_group_chat_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_project_progress_template_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_project_start_template_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_project_push_time` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_iteration_push_time` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_personal_digest_push_time` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_personal_digest_template_id` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_project_ai_weekly_enabled` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_project_ai_weekly_cooldown_sec` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_project_ai_weekly_push_time` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_ai_encrypt_key` longtext COLLATE utf8mb4_unicode_ci,
    `feishu_ai_verification_token` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    UNIQUE KEY `idx_feishu_tenant_settings_app_id` (`feishu_app_id`),
    CONSTRAINT `fk_feishu_tenant_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `feishu_tenant_settings`
LOCK TABLES `feishu_tenant_settings` WRITE;

UNLOCK TABLES;

-- Table structure for table `team_members`
DROP TABLE IF EXISTS `team_members`;

CREATE TABLE `team_members` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `team_id` int NOT NULL,
    `user_id` int NOT NULL,
    `role` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Member',
    `joined_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_team_members_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `unique_team_user` (`team_id`, `user_id`),
    KEY `user_id` (`user_id`),
    CONSTRAINT `team_members_ibfk_1` FOREIGN KEY (`team_id`) REFERENCES `teams` (`id`) ON DELETE CASCADE,
    CONSTRAINT `team_members_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `team_members`
LOCK TABLES `team_members` WRITE;

UNLOCK TABLES;

-- Table structure for table `teams`
DROP TABLE IF EXISTS `teams`;

CREATE TABLE `teams` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `parent_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `preferred_language` varchar(10) DEFAULT 'en',
    `manager_id` int DEFAULT NULL,
    KEY `idx_teams_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `parent_id` (`parent_id`),
    KEY `fk_team_manager` (`manager_id`),
    CONSTRAINT `fk_team_manager` FOREIGN KEY (`manager_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `teams_ibfk_1` FOREIGN KEY (`parent_id`) REFERENCES `teams` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `teams`
LOCK TABLES `teams` WRITE;

UNLOCK TABLES;

-- Table structure for table `ticket_attachments`
DROP TABLE IF EXISTS `ticket_attachments`;

CREATE TABLE `ticket_attachments` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `ticket_id` int NOT NULL,
    `file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_size` int NOT NULL,
    `file_type` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_ticket_attachments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `uploaded_by` (`uploaded_by`),
    KEY `idx_ticket_id` (`ticket_id`),
    CONSTRAINT `ticket_attachments_ibfk_1` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
    CONSTRAINT `ticket_attachments_ibfk_2` FOREIGN KEY (`uploaded_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `ticket_attachments`
LOCK TABLES `ticket_attachments` WRITE;

UNLOCK TABLES;

-- Table structure for table `ticket_comments`
DROP TABLE IF EXISTS `ticket_comments`;

CREATE TABLE `ticket_comments` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `ticket_id` int NOT NULL,
    `user_id` int NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_ticket_comments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `user_id` (`user_id`),
    KEY `idx_ticket_id` (`ticket_id`),
    KEY `idx_created_at` (`created_at`),
    CONSTRAINT `ticket_comments_ibfk_1` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
    CONSTRAINT `ticket_comments_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `ticket_comments`
LOCK TABLES `ticket_comments` WRITE;

UNLOCK TABLES;

-- Table structure for table `ticket_events`
DROP TABLE IF EXISTS `ticket_events`;
CREATE TABLE `ticket_events` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `ticket_id` int NOT NULL,
    `event_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `actor_id` int DEFAULT NULL,
    `payload` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_ticket_events_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_ticket_events_ticket_created` (`ticket_id`,`created_at`),
    KEY `idx_ticket_events_type` (`event_type`),
    KEY `idx_ticket_events_actor` (`actor_id`),
    CONSTRAINT `ticket_events_ibfk_1` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
    CONSTRAINT `ticket_events_ibfk_2` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table structure for table `tickets`
DROP TABLE IF EXISTS `tickets`;

CREATE TABLE `tickets` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `project_id` int DEFAULT NULL COMMENT 'Optional sales project (same customer; app validates)',
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'Open',
        'In Progress',
        'Pending Customer',
        'Paused',
        'Resolved',
        'Closed'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Open',
    `priority` enum(
        'Low',
        'Medium',
        'High',
        'Urgent'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `category` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `assigned_to` int DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `resolved_at` timestamp NULL DEFAULT NULL,
    `closed_at` timestamp NULL DEFAULT NULL,
    `linked_task_ids` json DEFAULT NULL COMMENT 'Array of linked R&D task IDs',
    `created_via` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'e.g. automation',
    KEY `idx_tickets_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `created_by` (`created_by`),
    KEY `idx_customer` (`customer_id`),
    KEY `idx_tickets_project_id` (`project_id`),
    KEY `idx_tickets_project_id_status` (`project_id`, `status`),
    KEY `idx_tickets_customer_project_id` (`customer_id`, `project_id`),
    KEY `idx_status` (`status`),
    KEY `idx_priority` (`priority`),
    KEY `idx_assigned` (`assigned_to`),
    CONSTRAINT `tickets_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `tickets_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE SET NULL,
    CONSTRAINT `tickets_ibfk_2` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `tickets_ibfk_3` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `tickets`
LOCK TABLES `tickets` WRITE;

UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: ticket_requirements — per-ticket requirement rows (links to product_requirements in app layer)
-- -------------------------------------------------------------------
DROP TABLE IF EXISTS `ticket_requirements`;

CREATE TABLE `ticket_requirements` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `ticket_id` int NOT NULL,
    `title` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `priority` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Medium',
    `status` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Pending',
    `customer_ids` json DEFAULT NULL,
    `expected_delivery_date` date DEFAULT NULL,
    `product_line_ids` json DEFAULT NULL,
    `product_requirement_ids` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_by_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_ticket_requirements_ticket_id` (`ticket_id`),
    KEY `idx_ticket_requirements_status` (`status`),
    KEY `idx_ticket_requirements_priority` (`priority`),
    KEY `idx_ticket_requirements_created_at` (`created_at`),
    CONSTRAINT `ticket_requirements_ticket_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- -------------------------------------------------------------------
-- Table: deployment_records — deployment environment log per sales project (legacy UI)
-- -------------------------------------------------------------------
DROP TABLE IF EXISTS `deployment_records`;

CREATE TABLE `deployment_records` (
    `id` int NOT NULL AUTO_INCREMENT,
    `project_id` int NOT NULL,
    `environment` enum(
        'Customized_IDC',
        'Aliyun',
        'AWS',
        'Tencent_Cloud',
        'Baidu_Cloud'
    ) COLLATE utf8mb4_unicode_ci NOT NULL,
    `date` date DEFAULT NULL,
    `members` json DEFAULT NULL,
    `comments` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_deployment_records_project_id` (`project_id`),
    KEY `idx_deployment_records_environment` (`environment`),
    KEY `idx_deployment_records_date` (`date`),
    CONSTRAINT `deployment_records_sales_project_fk` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `ticket_watchers`
DROP TABLE IF EXISTS `ticket_watchers`;

CREATE TABLE `ticket_watchers` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `ticket_id` int NOT NULL,
    `user_id` int NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_ticket_watchers_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_ticket_watchers_ticket_user` (`ticket_id`, `user_id`),
    KEY `idx_ticket_watchers_user` (`user_id`),
    CONSTRAINT `ticket_watchers_ibfk_1` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
    CONSTRAINT `ticket_watchers_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `ticket_watchers`
LOCK TABLES `ticket_watchers` WRITE;

UNLOCK TABLES;

-- Table structure for table `feishu_group_chat_activity`
DROP TABLE IF EXISTS `feishu_group_chat_activity`;

CREATE TABLE `feishu_group_chat_activity` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `chat_id` varchar(64) NOT NULL,
    `sender_open_id` varchar(64) NOT NULL,
    `sent_at` timestamp NOT NULL,
    KEY `idx_feishu_group_chat_activity_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `feishu_group_chat_activity_chat_sender_sent` (`chat_id`, `sender_open_id`, `sent_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `feishu_group_chat_activity` WRITE;

UNLOCK TABLES;

-- Table structure for table `qa_test_cases`
DROP TABLE IF EXISTS `qa_test_cases`;

CREATE TABLE `qa_test_cases` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `case_no` int unsigned DEFAULT NULL,
    `title` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `expections` text COLLATE utf8mb4_unicode_ci,
    `priority` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Level 3',
    `case_status` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT 'PendingReview',
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_page` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `feature_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `qa_module_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `test_case_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Unit Testing',
    `applicable_phase` text COLLATE utf8mb4_unicode_ci,
    `product_requirement_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `preconditions` text COLLATE utf8mb4_unicode_ci,
    `case_notes` text COLLATE utf8mb4_unicode_ci,
    `test_steps` json DEFAULT NULL,
    `automation_script` json DEFAULT NULL,
    `tags` json DEFAULT NULL,
    `linked_product_requirement_ids` json DEFAULT NULL,
    `linked_rd_task_ids` json DEFAULT NULL,
    `linked_ticket_ids` json DEFAULT NULL,
    `qa_resource_menu_ref` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `owner_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_qa_test_cases_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_test_cases_created_at` (`created_at`),
    KEY `idx_qa_test_cases_owner_id` (`owner_id`),
    KEY `idx_qa_test_cases_created_by` (`created_by`),
    KEY `idx_qa_test_cases_product_line_id` (`product_line_id`),
    KEY `idx_qa_test_cases_product_page` (`product_page`),
    KEY `idx_qa_test_cases_feature_name` (`feature_name`),
    KEY `idx_qa_test_cases_product_requirement_id` (`product_requirement_id`),
    KEY `idx_qa_test_cases_priority` (`priority`),
    KEY `idx_qa_test_cases_test_case_type` (`test_case_type`),
    KEY `idx_qa_test_cases_qa_module_id` (`qa_module_id`),
    CONSTRAINT `qa_test_cases_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `qa_test_cases_ibfk_2` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `qa_test_cases_ibfk_3` FOREIGN KEY (`qa_module_id`) REFERENCES `qa_modules` (`id`) ON DELETE SET NULL,
    UNIQUE KEY `uk_qa_test_cases_case_no` (`case_no`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_cases`
LOCK TABLES `qa_test_cases` WRITE;

UNLOCK TABLES;

-- Table structure for table `qa_test_case_archives`
DROP TABLE IF EXISTS `qa_test_case_archives`;

CREATE TABLE `qa_test_case_archives` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `iteration_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `remark` text COLLATE utf8mb4_unicode_ci,
    `archived_by` int DEFAULT NULL,
    `archived_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `case_count` int unsigned DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_qa_test_case_archives_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_archives_product_line_id` (`product_line_id`),
    KEY `idx_qa_archives_iteration_id` (`iteration_id`),
    KEY `idx_qa_archives_archived_at` (`archived_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_case_archives`
LOCK TABLES `qa_test_case_archives` WRITE;

UNLOCK TABLES;

-- Table structure for table `qa_test_case_archive_items`
DROP TABLE IF EXISTS `qa_test_case_archive_items`;

CREATE TABLE `qa_test_case_archive_items` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `archive_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `original_case_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `case_no` int unsigned DEFAULT NULL,
    `title` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `expections` text COLLATE utf8mb4_unicode_ci,
    `priority` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Level 3',
    `case_status` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT 'PendingReview',
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `qa_module_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `qa_module_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `qa_module_path` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `test_case_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Unit Testing',
    `applicable_phase` text COLLATE utf8mb4_unicode_ci,
    `preconditions` text COLLATE utf8mb4_unicode_ci,
    `case_notes` text COLLATE utf8mb4_unicode_ci,
    `test_steps` json DEFAULT NULL,
    `automation_script` json DEFAULT NULL,
    `tags` json DEFAULT NULL,
    `linked_product_requirement_ids` json DEFAULT NULL,
    `linked_rd_task_ids` json DEFAULT NULL,
    `linked_ticket_ids` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `owner_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT NULL,
    `updated_at` timestamp NULL DEFAULT NULL,
    KEY `idx_qa_test_case_archive_items_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_archive_items_archive_id` (`archive_id`),
    KEY `idx_qa_archive_items_original_case_id` (`original_case_id`),
    CONSTRAINT `qa_archive_items_ibfk_1` FOREIGN KEY (`archive_id`) REFERENCES `qa_test_case_archives` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_case_archive_items`
LOCK TABLES `qa_test_case_archive_items` WRITE;

UNLOCK TABLES;

-- Table structure for table `qa_test_case_archive_modules`
DROP TABLE IF EXISTS `qa_test_case_archive_modules`;

CREATE TABLE `qa_test_case_archive_modules` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `archive_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `module_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `module_uid` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `module_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `module_path` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
    `parent_module_key` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `depth` int unsigned NOT NULL DEFAULT '0',
    `sort_order` int NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_qa_archive_modules_archive_id` (`archive_id`),
    KEY `idx_qa_archive_modules_module_key` (`module_key`),
    KEY `idx_qa_archive_modules_parent_key` (`parent_module_key`),
    CONSTRAINT `qa_archive_modules_ibfk_1` FOREIGN KEY (`archive_id`) REFERENCES `qa_test_case_archives` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_case_archive_modules`
LOCK TABLES `qa_test_case_archive_modules` WRITE;

UNLOCK TABLES;

-- Table structure for table `qa_test_inventories`
DROP TABLE IF EXISTS `qa_test_inventories`;

CREATE TABLE `qa_test_inventories` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `environment_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `iteration` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Draft',
    `owner_id` int DEFAULT NULL,
    `involved_member_ids` json DEFAULT NULL,
    `linked_test_case_ids` json DEFAULT NULL,
    `test_case_execution_times` json DEFAULT NULL,
    `test_case_results` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_qa_test_inventories_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_test_inventories_created_at` (`created_at`),
    KEY `idx_qa_test_inventories_owner_id` (`owner_id`),
    KEY `idx_qa_test_inventories_product_line_id` (`product_line_id`),
    KEY `idx_qa_test_inventories_environment_id` (`environment_id`),
    CONSTRAINT `qa_test_inventories_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `qa_test_inventories_ibfk_2` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_inventories`
LOCK TABLES `qa_test_inventories` WRITE;

UNLOCK TABLES;

-- Table structure for table `dsphere_cli_runtime`
DROP TABLE IF EXISTS `dsphere_cli_runtime`;

CREATE TABLE `dsphere_cli_runtime` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int DEFAULT NULL,

    `machine_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `mac_address` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `os_type` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `os_version` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `runner_version` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT 'online',
    `capabilities` json DEFAULT NULL,
    `last_heartbeat_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_dsphere_cli_runtime_tenant_id` (`tenant_id`),
    KEY `idx_dsphere_cli_runtime_user_id` (`user_id`),
    KEY `idx_dsphere_cli_runtime_mac_address` (`mac_address`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_dsphere_cli_runtime_tenant_mac_address` (`tenant_id`,`mac_address`),
    KEY `idx_dsphere_cli_runtime_status` (`status`),
    KEY `idx_dsphere_cli_runtime_heartbeat` (`last_heartbeat_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `dsphere_cli_runtime`
LOCK TABLES `dsphere_cli_runtime` WRITE;
UNLOCK TABLES;

ALTER TABLE `ao_tasks`
    ADD CONSTRAINT `fk_ao_tasks_cli_runtime_id`
    FOREIGN KEY (`cli_runtime_id`) REFERENCES `dsphere_cli_runtime` (`id`) ON DELETE SET NULL;

-- Table structure for table `runner_web_cli_relay_jobs`
DROP TABLE IF EXISTS `runner_web_cli_relay_jobs`;

CREATE TABLE `runner_web_cli_relay_jobs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `client_request_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `message_text` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'queued',
    `runner_agent_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `exit_code` int DEFAULT NULL,
    `result_stdout` mediumtext COLLATE utf8mb4_unicode_ci,
    `result_stderr` mediumtext COLLATE utf8mb4_unicode_ci,
    `error_message` text COLLATE utf8mb4_unicode_ci,
    `running_log` longtext COLLATE utf8mb4_unicode_ci,
    `confirmation_status` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `confirmation_prompt` mediumtext COLLATE utf8mb4_unicode_ci,
    `confirmation_context` json DEFAULT NULL,
    `confirmation_response` text COLLATE utf8mb4_unicode_ci,
    `confirmation_responded_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_runner_web_cli_relay_jobs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_runner_web_cli_relay_client` (`user_id`, `client_request_id`),
    KEY `idx_runner_web_cli_relay_lease` (`user_id`, `status`, `created_at`),
    KEY `idx_runner_web_cli_relay_confirmation` (`id`, `confirmation_status`),
    CONSTRAINT `fk_runner_web_cli_relay_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `runner_web_cli_relay_jobs` WRITE;
UNLOCK TABLES;

-- Table structure for table `dsphere_cli_user_configs`
DROP TABLE IF EXISTS `dsphere_cli_user_configs`;

CREATE TABLE `dsphere_cli_user_configs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `host_os` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'windows',
    `job_folder_path` varchar(1024) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_role` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'developer',
    `runner_settings_json` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_dsphere_cli_user_configs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_dsphere_cli_user_configs_user_host_os` (`user_id`, `host_os`),
    KEY `idx_dsphere_cli_user_configs_user_role` (`user_role`),
    KEY `idx_dsphere_cli_user_configs_updated_at` (`updated_at`),
    CONSTRAINT `fk_dsphere_cli_user_configs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `dsphere_cli_user_configs`
LOCK TABLES `dsphere_cli_user_configs` WRITE;
UNLOCK TABLES;

-- Table structure for table `local_source_projects`
DROP TABLE IF EXISTS `local_source_projects`;

CREATE TABLE `local_source_projects` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `product_line` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `project_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `project_path` varchar(1024) COLLATE utf8mb4_unicode_ci NOT NULL,
    `cursor_cli_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `runner_agent_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `git_repo` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `system_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'windows',
    `user_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_local_source_projects_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_local_source_projects_user_id` (`user_id`),
    KEY `idx_local_source_projects_runner_agent_id` (`runner_agent_id`),
    KEY `idx_local_source_projects_system_type` (`system_type`),
    KEY `idx_local_source_projects_updated_at` (`updated_at`),
    CONSTRAINT `fk_local_source_projects_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_local_source_projects_runner_agent` FOREIGN KEY (`runner_agent_id`) REFERENCES `dsphere_cli_runtime` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_local_source_projects_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_local_source_projects_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `local_source_projects`
LOCK TABLES `local_source_projects` WRITE;
UNLOCK TABLES;

-- Table structure for table `dsphere_cli_client_configs`
DROP TABLE IF EXISTS `dsphere_cli_client_configs`;

CREATE TABLE `dsphere_cli_client_configs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `system_type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `runner_file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `runner_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci NOT NULL,
    `runner_file_url` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size_bytes` bigint DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_dsphere_cli_client_configs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_dsphere_cli_client_configs_user_id` (`user_id`),
    KEY `idx_dsphere_cli_client_configs_system_type` (`system_type`),
    KEY `idx_dsphere_cli_client_configs_updated_at` (`updated_at`),
    CONSTRAINT `fk_dsphere_cli_client_configs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_dsphere_cli_client_configs_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `dsphere_cli_client_configs`
LOCK TABLES `dsphere_cli_client_configs` WRITE;
UNLOCK TABLES;

-- Table structure for table `dsphere_browser_extension_configs`
DROP TABLE IF EXISTS `dsphere_browser_extension_configs`;

CREATE TABLE `dsphere_browser_extension_configs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `browser_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `version` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `extension_file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `extension_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci NOT NULL,
    `extension_file_url` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size_bytes` bigint DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_dsphere_browser_extension_configs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_dsphere_browser_extension_configs_user_id` (`user_id`),
    KEY `idx_dsphere_browser_extension_configs_browser_type` (`browser_type`),
    KEY `idx_dsphere_browser_extension_configs_updated_at` (`updated_at`),
    CONSTRAINT `fk_dsphere_browser_extension_configs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_dsphere_browser_extension_configs_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `dsphere_browser_extension_configs`
LOCK TABLES `dsphere_browser_extension_configs` WRITE;
UNLOCK TABLES;

-- Table structure for table `browser_workflow_recordings`
DROP TABLE IF EXISTS `browser_workflow_steps`;
DROP TABLE IF EXISTS `browser_workflow_recordings`;

CREATE TABLE `browser_workflow_recordings` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `workspace_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `extension_session_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `task_description` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_browser_workflow_recordings_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_browser_workflow_recordings_user_id` (`user_id`),
    KEY `idx_browser_workflow_recordings_created_at` (`created_at`),
    CONSTRAINT `fk_browser_workflow_recordings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE `browser_workflow_steps` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `recording_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `step_order` int NOT NULL,
    `page_url` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `step_description` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `screenshot_oss_key` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `payload_json` json DEFAULT NULL,
    `recorded_at` timestamp NULL DEFAULT NULL,
    KEY `idx_browser_workflow_steps_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_browser_workflow_steps_recording_order` (`recording_id`, `step_order`),
    CONSTRAINT `fk_browser_workflow_steps_recording` FOREIGN KEY (`recording_id`) REFERENCES `browser_workflow_recordings` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `browser_workflow_recordings` WRITE;
UNLOCK TABLES;
LOCK TABLES `browser_workflow_steps` WRITE;
UNLOCK TABLES;

-- Table structure for table `skill_marketplace_skills`
DROP TABLE IF EXISTS `skill_marketplace_skills`;

CREATE TABLE `skill_marketplace_skills` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `version` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1.0.0',
    `tags_json` json DEFAULT NULL,
    `runtime_skill_ids_json` json NOT NULL,
    `manifest_json` json DEFAULT NULL,
    `package_file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `package_path` varchar(1024) COLLATE utf8mb4_unicode_ci NOT NULL,
    `package_url` varchar(2048) COLLATE utf8mb4_unicode_ci NOT NULL,
    `storage_type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'oss',
    `created_by` int NOT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_skill_marketplace_skills_tenant_id` (`tenant_id`),
    KEY `idx_skill_marketplace_skills_name` (`name`),
    KEY `idx_skill_marketplace_skills_created_by` (`created_by`),
    KEY `idx_skill_marketplace_skills_updated_at` (`updated_at`),
    CONSTRAINT `fk_skill_marketplace_skills_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_skill_marketplace_skills_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `skill_marketplace_skills`
LOCK TABLES `skill_marketplace_skills` WRITE;
UNLOCK TABLES;

-- Table structure for table `skill_marketplace_user_installs`
DROP TABLE IF EXISTS `skill_marketplace_user_installs`;

CREATE TABLE `skill_marketplace_user_installs` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `skill_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `installed_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_skill_marketplace_user_installs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_skill_marketplace_user_install` (`user_id`, `skill_id`),
    KEY `idx_skill_marketplace_user_installs_skill_id` (`skill_id`),
    KEY `idx_skill_marketplace_user_installs_updated_at` (`updated_at`),
    CONSTRAINT `fk_skill_marketplace_user_installs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_skill_marketplace_user_installs_skill` FOREIGN KEY (`skill_id`) REFERENCES `skill_marketplace_skills` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `skill_marketplace_user_installs`
LOCK TABLES `skill_marketplace_user_installs` WRITE;
UNLOCK TABLES;

-- Table structure for table `vibe_coding_user_configs`
DROP TABLE IF EXISTS `vibe_coding_user_configs`;

CREATE TABLE `vibe_coding_user_configs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `rules_json` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_vibe_coding_user_configs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_vibe_coding_user_configs_user_id` (`user_id`),
    KEY `idx_vibe_coding_user_configs_updated_at` (`updated_at`),
    CONSTRAINT `fk_vibe_coding_user_configs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `vibe_coding_user_configs`
LOCK TABLES `vibe_coding_user_configs` WRITE;
UNLOCK TABLES;

-- Table structure for table `vibe_code_agents`
DROP TABLE IF EXISTS `vibe_code_agents`;

CREATE TABLE `vibe_code_agents` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `agent_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agent_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `platform` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agent_path` varchar(2048) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `agent_cli_path` varchar(2048) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `runtime_mode` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'local',
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'offline',
    `last_seen_at` timestamp NULL DEFAULT NULL,
    `device_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `device_version` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `daemon_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `cli_version` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `cli_version_latest` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `metadata_json` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_vibe_code_agents_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_vibe_code_agents_user_type_platform` (`user_id`, `agent_type`, `platform`),
    KEY `idx_vibe_code_agents_user_id` (`user_id`),
    CONSTRAINT `fk_vibe_code_agents_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `vibe_code_agents` WRITE;
UNLOCK TABLES;

-- Table structure for table `vibe_coding_global_rules`
DROP TABLE IF EXISTS `vibe_coding_global_rules`;

CREATE TABLE `vibe_coding_global_rules` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `agent_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `rule_name` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_by_user_id` int DEFAULT NULL,
    `rule_description` text COLLATE utf8mb4_unicode_ci,
    `rule_file_name` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `rule_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `rule_file_url` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `rule_file_local_path` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `tags_json` json DEFAULT NULL,
    `is_active` tinyint(1) NOT NULL DEFAULT 1,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_vibe_coding_global_rules_agent_type` (`agent_type`),
    KEY `idx_vibe_coding_global_rules_updated_at` (`updated_at`),
    CONSTRAINT `fk_vibe_coding_global_rules_creator` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `vibe_coding_global_rules` WRITE;
UNLOCK TABLES;

-- Table structure for table `qa_test_runs`
DROP TABLE IF EXISTS `qa_test_runs`;

CREATE TABLE `qa_test_runs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `test_case_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `inventory_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `script_source_type` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT 'case',
    `script_step_number` int DEFAULT NULL,
    `script_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT 'queued',
    `result_summary` text COLLATE utf8mb4_unicode_ci,
    `runner_agent_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `started_at` timestamp NULL DEFAULT NULL,
    `ended_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_qa_test_runs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_test_runs_status` (`status`),
    KEY `idx_qa_test_runs_test_case_id` (`test_case_id`),
    KEY `idx_qa_test_runs_inventory_id` (`inventory_id`),
    KEY `idx_qa_test_runs_runner_agent_id` (`runner_agent_id`),
    KEY `idx_qa_test_runs_created_at` (`created_at`),
    CONSTRAINT `fk_qa_test_runs_test_case` FOREIGN KEY (`test_case_id`) REFERENCES `qa_test_cases` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_qa_test_runs_inventory` FOREIGN KEY (`inventory_id`) REFERENCES `qa_test_inventories` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_qa_test_runs_runner_agent` FOREIGN KEY (`runner_agent_id`) REFERENCES `dsphere_cli_runtime` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_runs`
LOCK TABLES `qa_test_runs` WRITE;
UNLOCK TABLES;

-- Table structure for table `qa_test_run_artifacts`
DROP TABLE IF EXISTS `qa_test_run_artifacts`;

CREATE TABLE `qa_test_run_artifacts` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `run_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `artifact_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_url` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `size_bytes` bigint DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_qa_test_run_artifacts_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_test_run_artifacts_run_id` (`run_id`),
    KEY `idx_qa_test_run_artifacts_type` (`artifact_type`),
    CONSTRAINT `fk_qa_test_run_artifacts_run` FOREIGN KEY (`run_id`) REFERENCES `qa_test_runs` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_run_artifacts`
LOCK TABLES `qa_test_run_artifacts` WRITE;
UNLOCK TABLES;

-- Table structure for table `qa_test_environments`
DROP TABLE IF EXISTS `qa_test_environments`;

CREATE TABLE `qa_test_environments` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'dsphere workspace',
    `address` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'usable',
    `description` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_qa_test_environments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_test_environments_name` (`name`),
    KEY `idx_qa_test_environments_status` (`status`),
    KEY `idx_qa_test_environments_updated_at` (`updated_at`),
    CONSTRAINT `qa_test_environments_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `qa_test_environments_ibfk_2` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_environments`
LOCK TABLES `qa_test_environments` WRITE;

UNLOCK TABLES;

-- Table structure for table `qa_test_environment_accounts`
DROP TABLE IF EXISTS `qa_test_environment_accounts`;

CREATE TABLE `qa_test_environment_accounts` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `environment_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `account_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `account_password` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_qa_test_environment_accounts_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_qa_env_accounts_environment_id` (`environment_id`),
    KEY `idx_qa_env_accounts_account_name` (`account_name`),
    KEY `idx_qa_env_accounts_updated_at` (`updated_at`),
    CONSTRAINT `qa_test_environment_accounts_ibfk_1` FOREIGN KEY (`environment_id`) REFERENCES `qa_test_environments` (`id`) ON DELETE CASCADE,
    CONSTRAINT `qa_test_environment_accounts_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `qa_test_environment_accounts_ibfk_3` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `qa_test_environment_accounts`
LOCK TABLES `qa_test_environment_accounts` WRITE;

UNLOCK TABLES;

ALTER TABLE `qa_test_inventories`
    ADD CONSTRAINT `qa_test_inventories_ibfk_3`
    FOREIGN KEY (`environment_id`) REFERENCES `qa_test_environments` (`id`) ON DELETE SET NULL;

-- Table structure for table `customer_requirements`
DROP TABLE IF EXISTS `customer_requirements`;

CREATE TABLE `customer_requirements` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `title` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `priority` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
    `customer_ids` json DEFAULT NULL,
    `expected_delivery_date` date DEFAULT NULL,
    `product_line_ids` json DEFAULT NULL,
    `product_requirement_ids` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_by_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_customer_requirements_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_customer_requirements_status` (`status`),
    KEY `idx_customer_requirements_priority` (`priority`),
    KEY `idx_customer_requirements_created_at` (`created_at`),
    CONSTRAINT `customer_requirements_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customer_requirements`
LOCK TABLES `customer_requirements` WRITE;

UNLOCK TABLES;

-- Table structure for table `todos`
DROP TABLE IF EXISTS `todos`;

CREATE TABLE `todos` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int DEFAULT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum('Pending', 'Completed') COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
    `is_important` tinyint(1) DEFAULT '0',
    `due_date` date DEFAULT NULL,
    `customer_ids` json DEFAULT NULL,
    `linked_rd_task_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `linked_rd_task_title` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `linked_rd_task_category` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `linked_rd_project_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `linked_rd_project_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `assigned_to` int DEFAULT NULL,
    KEY `idx_todos_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `project_id` (`project_id`),
    KEY `assigned_to` (`assigned_to`),
    KEY `idx_todos_linked_rd_task_id` (`linked_rd_task_id`),
    KEY `idx_todos_linked_rd_project_id` (`linked_rd_project_id`),
    CONSTRAINT `todos_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE,
    CONSTRAINT `todos_ibfk_2` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `todos`
LOCK TABLES `todos` WRITE;

UNLOCK TABLES;

-- Table structure for table `todo_followups`
DROP TABLE IF EXISTS `todo_followups`;

CREATE TABLE `todo_followups` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `todo_id` int NOT NULL,
    `user_id` int NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_todo_followups_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_todo_followups_todo_id` (`todo_id`),
    KEY `idx_todo_followups_user_id` (`user_id`),
    CONSTRAINT `todo_followups_ibfk_1` FOREIGN KEY (`todo_id`) REFERENCES `todos` (`id`) ON DELETE CASCADE,
    CONSTRAINT `todo_followups_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `todo_followups` WRITE;

UNLOCK TABLES;

-- Table structure for table `users`
DROP TABLE IF EXISTS `users`;

CREATE TABLE `users` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `role_id` int DEFAULT NULL,
    `title` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `phone` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `location` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `avatar_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `feishu_open_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `feishu_union_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `signature` text COLLATE utf8mb4_unicode_ci,
    `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `salt` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `preferred_language` varchar(10) DEFAULT 'en',
    `preferences` json DEFAULT NULL,
    `manager_id` int DEFAULT NULL,
    `team_id` int DEFAULT NULL,
    `personal_email` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `employment_type` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `registered_residence_city` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `registered_residence_full_address` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `nation` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `chinese_nationality` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `politics_status` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `marital_status` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `degree` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `id_expiry_date` date DEFAULT NULL,
    KEY `idx_users_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `email` (`email`),
    UNIQUE KEY `users_feishu_open_id_unique` (`feishu_open_id`),
    UNIQUE KEY `users_feishu_union_id_unique` (`feishu_union_id`),
    KEY `fk_user_manager` (`manager_id`),
    KEY `fk_user_team` (`team_id`),
    CONSTRAINT `fk_user_manager` FOREIGN KEY (`manager_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_user_team` FOREIGN KEY (`team_id`) REFERENCES `teams` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_users_role_id` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB AUTO_INCREMENT = 6 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `users`
LOCK TABLES `users` WRITE;

UNLOCK TABLES;

-- Table structure for table `employee_labor_contracts`
DROP TABLE IF EXISTS `employee_labor_contracts`;

CREATE TABLE `employee_labor_contracts` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `signed_date` date DEFAULT NULL,
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `expiration_reminder_days` int DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `contract_file_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_employee_labor_contracts_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `employee_labor_contracts_user_id_index` (`user_id`),
    CONSTRAINT `employee_labor_contracts_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `employee_labor_contracts`
LOCK TABLES `employee_labor_contracts` WRITE;

UNLOCK TABLES;

-- Table structure for table `forum_posts`
DROP TABLE IF EXISTS `forum_posts`;

CREATE TABLE `forum_posts` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `author_id` int NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `summary` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `content_html` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
    `status` enum('draft', 'published') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
    `published_at` timestamp NULL DEFAULT NULL,
    `like_count` int NOT NULL DEFAULT '0',
    `comment_count` int NOT NULL DEFAULT '0',
    `view_count` int NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted_at` timestamp NULL DEFAULT NULL,
    KEY `idx_forum_posts_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_forum_posts_status_published` (`status`, `published_at`),
    KEY `idx_forum_posts_author_created` (`author_id`, `created_at`),
    KEY `idx_forum_posts_deleted` (`deleted_at`),
    KEY `idx_forum_posts_view_count` (`view_count`),
    CONSTRAINT `forum_posts_ibfk_1` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `forum_posts`
LOCK TABLES `forum_posts` WRITE;

UNLOCK TABLES;

-- Table structure for table `forum_post_tags`
DROP TABLE IF EXISTS `forum_post_tags`;

CREATE TABLE `forum_post_tags` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `post_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tag` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    KEY `idx_forum_post_tags_tenant_id` (`tenant_id`),
    PRIMARY KEY (`post_id`, `tag`),
    KEY `idx_forum_post_tags_tag_post` (`tag`, `post_id`),
    CONSTRAINT `forum_post_tags_ibfk_1` FOREIGN KEY (`post_id`) REFERENCES `forum_posts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `forum_post_tags`
LOCK TABLES `forum_post_tags` WRITE;

UNLOCK TABLES;

-- Table structure for table `forum_comments`
DROP TABLE IF EXISTS `forum_comments`;

CREATE TABLE `forum_comments` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `post_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `author_id` int NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `like_count` int NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted_at` timestamp NULL DEFAULT NULL,
    KEY `idx_forum_comments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_forum_comments_post_created` (`post_id`, `created_at`),
    KEY `idx_forum_comments_deleted` (`deleted_at`),
    CONSTRAINT `forum_comments_ibfk_1` FOREIGN KEY (`post_id`) REFERENCES `forum_posts` (`id`) ON DELETE CASCADE,
    CONSTRAINT `forum_comments_ibfk_2` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `forum_comments`
LOCK TABLES `forum_comments` WRITE;

UNLOCK TABLES;

-- Table structure for table `forum_likes`
DROP TABLE IF EXISTS `forum_likes`;

CREATE TABLE `forum_likes` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `target_type` enum('post', 'comment') COLLATE utf8mb4_unicode_ci NOT NULL,
    `target_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `member_id` int NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_forum_likes_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_forum_likes_target_member` (`target_type`, `target_id`, `member_id`),
    KEY `idx_forum_likes_target` (`target_type`, `target_id`),
    KEY `idx_forum_likes_member` (`member_id`),
    CONSTRAINT `forum_likes_ibfk_1` FOREIGN KEY (`member_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `forum_likes`
LOCK TABLES `forum_likes` WRITE;

UNLOCK TABLES;

-- Table structure for table `announcements`
DROP TABLE IF EXISTS `announcements`;

CREATE TABLE `announcements` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum(
        'info',
        'warning',
        'success',
        'error'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'info',
    `isActive` tinyint(1) DEFAULT '1',
    `startDate` timestamp NULL DEFAULT NULL,
    `endDate` timestamp NULL DEFAULT NULL,
    `createdBy` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_announcements_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_isActive` (`isActive`),
    KEY `idx_startDate` (`startDate`),
    KEY `idx_endDate` (`endDate`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `announcements`
LOCK TABLES `announcements` WRITE;

UNLOCK TABLES;

SET FOREIGN_KEY_CHECKS = 1;
-- Table structure for table `user_email_configs`
DROP TABLE IF EXISTS `user_email_configs`;

CREATE TABLE `user_email_configs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `profile_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Default',
    `is_default` tinyint(1) NOT NULL DEFAULT '0',
    `imap_host` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `imap_port` int DEFAULT '993',
    `imap_user` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `imap_password` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `imap_tls` tinyint(1) DEFAULT '1',
    `smtp_host` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `smtp_port` int DEFAULT '465',
    `smtp_user` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `smtp_password` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `smtp_tls` tinyint(1) DEFAULT '1',
    `email_address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `sender_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `invoice_folder_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_user_email_configs_tenant_id` (`tenant_id`),
    KEY `idx_user_email_configs_tenant_user` (`tenant_id`, `user_id`),
    KEY `idx_user_email_configs_tenant_user_default` (`tenant_id`, `user_id`, `is_default`),
    PRIMARY KEY (`id`),
    CONSTRAINT `fk_user_email` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `user_email_configs`
LOCK TABLES `user_email_configs` WRITE;

UNLOCK TABLES;

-- Table structure for table `notifications`
DROP TABLE IF EXISTS `notifications`;

CREATE TABLE `notifications` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'info',
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `link` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `metadata` json DEFAULT NULL,
    `is_read` tinyint(1) DEFAULT '0',
    `read_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_notifications_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `user_id` (`user_id`),
    KEY `is_read` (`is_read`),
    KEY `created_at` (`created_at`),
    CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `notifications`
LOCK TABLES `notifications` WRITE;

UNLOCK TABLES;

-- Table structure for table `device_push_tokens`
DROP TABLE IF EXISTS `device_push_tokens`;

CREATE TABLE `device_push_tokens` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `device_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `push_token` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `platform` enum('ios','android') COLLATE utf8mb4_unicode_ci NOT NULL,
    `app_version` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_device_push_tokens_device` (`tenant_id`, `user_id`, `device_id`),
    KEY `idx_device_push_tokens_tenant_user` (`tenant_id`, `user_id`),
    CONSTRAINT `fk_device_push_tokens_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_device_push_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `device_push_tokens`
LOCK TABLES `device_push_tokens` WRITE;

UNLOCK TABLES;

-- Table structure for table `email_threads`
DROP TABLE IF EXISTS `email_threads`;

CREATE TABLE `email_threads` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `provider_thread_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `subject` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `snippet` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `last_email_date` timestamp NULL DEFAULT NULL,
    `unread_count` int NOT NULL DEFAULT '0',
    `message_count` int NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_email_threads_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uniq_email_threads_user_provider_thread` (`user_id`, `provider_thread_id`),
    KEY `idx_email_threads_user_last_email_date` (`user_id`, `last_email_date`),
    CONSTRAINT `email_threads_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `email_threads`
LOCK TABLES `email_threads` WRITE;

UNLOCK TABLES;

-- Table structure for table `emails`
DROP TABLE IF EXISTS `emails`;

CREATE TABLE `emails` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `uid` int NOT NULL COMMENT 'IMAP UID',
    `message_id` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `from_address` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `to_address` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `subject` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `body` longtext COLLATE utf8mb4_unicode_ci,
    `email_date` timestamp NULL DEFAULT NULL,
    `is_read` tinyint(1) DEFAULT '0',
    `has_attachments` tinyint(1) DEFAULT '0',
    `flags` json DEFAULT NULL,
    `folder_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT 'INBOX',
    `snippet` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `provider_thread_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `category_key` enum('primary', 'social', 'promotions', 'updates', 'forums', 'other') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'primary',
    `thread_id` int DEFAULT NULL,
    `fetched_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_emails_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `user_uid_folder_unique` (
        `user_id`,
        `uid`,
        `folder_path`
    ),
    KEY `user_id` (`user_id`),
    KEY `is_read` (`is_read`),
    KEY `email_date` (`email_date`),
    KEY `idx_folder_path` (`folder_path`),
    KEY `idx_user_folder` (`user_id`, `folder_path`),
    KEY `idx_emails_provider_thread_id` (`provider_thread_id`),
    KEY `idx_emails_thread_id` (`thread_id`),
    KEY `idx_emails_user_category` (`user_id`, `category_key`),
    CONSTRAINT `emails_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `emails_ibfk_2` FOREIGN KEY (`thread_id`) REFERENCES `email_threads` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `emails`
LOCK TABLES `emails` WRITE;

UNLOCK TABLES;

-- Table structure for table `email_attachments`
DROP TABLE IF EXISTS `email_attachments`;

CREATE TABLE `email_attachments` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `email_id` int NOT NULL,
    `filename` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `content_type` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `size` bigint DEFAULT NULL,
    `oss_path` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Path in OSS',
    `oss_url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Public URL',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_email_attachments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `email_id` (`email_id`),
    CONSTRAINT `email_attachments_ibfk_1` FOREIGN KEY (`email_id`) REFERENCES `emails` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `email_attachments`
LOCK TABLES `email_attachments` WRITE;

UNLOCK TABLES;

-- Table structure for table `email_provider_labels`
DROP TABLE IF EXISTS `email_provider_labels`;

CREATE TABLE `email_provider_labels` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `provider_label_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `display_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `label_type` enum('system', 'user') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'system',
    `category_key` enum('primary', 'social', 'promotions', 'updates', 'forums', 'other') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `color_hex` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `is_visible` tinyint(1) NOT NULL DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_email_provider_labels_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uniq_email_provider_labels_user_provider_label` (`user_id`, `provider_label_id`),
    KEY `idx_email_provider_labels_user_category` (`user_id`, `category_key`),
    KEY `idx_email_provider_labels_user_display_name` (`user_id`, `display_name`),
    CONSTRAINT `email_provider_labels_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `email_provider_labels`
LOCK TABLES `email_provider_labels` WRITE;

UNLOCK TABLES;

-- Table structure for table `email_message_labels`
DROP TABLE IF EXISTS `email_message_labels`;

CREATE TABLE `email_message_labels` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `email_id` int NOT NULL,
    `label_id` int NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_email_message_labels_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uniq_email_message_label` (`email_id`, `label_id`),
    KEY `idx_email_message_labels_label_id` (`label_id`),
    CONSTRAINT `email_message_labels_ibfk_1` FOREIGN KEY (`email_id`) REFERENCES `emails` (`id`) ON DELETE CASCADE,
    CONSTRAINT `email_message_labels_ibfk_2` FOREIGN KEY (`label_id`) REFERENCES `email_provider_labels` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `email_message_labels`
LOCK TABLES `email_message_labels` WRITE;

UNLOCK TABLES;

-- Table structure for table `user_email_folders`
DROP TABLE IF EXISTS `user_email_folders`;

CREATE TABLE `user_email_folders` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `folder_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `folder_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `folder_type` enum(
        'inbox',
        'sent',
        'drafts',
        'trash',
        'spam',
        'archive',
        'custom'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'custom',
    `delimiter` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT '/',
    `attributes` text COLLATE utf8mb4_unicode_ci,
    `has_children` tinyint(1) DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_user_email_folders_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_user_id` (`user_id`),
    KEY `idx_folder_type` (`folder_type`),
    UNIQUE KEY `unique_user_folder` (`user_id`, `folder_path`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `user_email_folders`
LOCK TABLES `user_email_folders` WRITE;

UNLOCK TABLES;

-- Table structure for table `email_folder_sync_state`
DROP TABLE IF EXISTS `email_folder_sync_state`;

CREATE TABLE `email_folder_sync_state` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `folder_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `last_synced_uid` int DEFAULT '0',
    `last_sync_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `email_count` int DEFAULT '0',
    KEY `idx_email_folder_sync_state_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `unique_user_folder_sync` (`user_id`, `folder_path`),
    KEY `idx_last_sync` (`last_sync_time`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `email_folder_sync_state`
LOCK TABLES `email_folder_sync_state` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_asset_hardware`
DROP TABLE IF EXISTS `hr_asset_hardware`;

CREATE TABLE `hr_asset_hardware` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `asset_no` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `status` enum('IN_USE', 'SOLD', 'UNUSED', 'FOR_SALE', 'SCRAP') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'UNUSED',
    `asset_type` enum('FIXED_ASSET', 'CONSUMABLE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'FIXED_ASSET',
    `category` enum(
        'LAPTOP',
        'DISPLAYER',
        'MAINFRAME_BOX',
        'MOUSE',
        'MOBILE_PHONE',
        'DOCKING_STATION',
        'HARDDISK',
        'PRINTER',
        'PAPER_SHREDDER',
        'TV_SET',
        'SERVER',
        'ROUTER',
        'BALER'
    ) COLLATE utf8mb4_unicode_ci NOT NULL,
    `model` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `color` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `screen_size` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `operation_system` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `chip_type` enum(
        'INTEL',
        'ARMS',
        'APPLE_M1',
        'APPLE_M2',
        'APPLE_M3',
        'APPLE_M4',
        'APPLE_M5',
        'APPLE_M6',
        'APPLE_M7'
    ) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `cost_currency` enum('CNY', 'USD', 'EUR') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `purchase_date` date DEFAULT NULL,
    `vendor` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `cost_amount` decimal(12, 2) DEFAULT NULL,
    `serial_number` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `specification` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `remark` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `owner` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `location` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `password` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `notes` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_hr_asset_hardware_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `hr_asset_hardware_asset_no_unique` (`asset_no`),
    KEY `idx_hr_asset_hardware_status` (`status`),
    KEY `idx_hr_asset_hardware_asset_type` (`asset_type`),
    KEY `idx_hr_asset_hardware_category` (`category`),
    KEY `idx_hr_asset_hardware_chip_type` (`chip_type`),
    KEY `idx_hr_asset_hardware_purchase_date` (`purchase_date`),
    KEY `idx_hr_asset_hardware_created_by` (`created_by`),
    KEY `idx_hr_asset_hardware_updated_by` (`updated_by`),
    CONSTRAINT `hr_asset_hardware_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`),
    CONSTRAINT `hr_asset_hardware_ibfk_2` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_asset_hardware`
LOCK TABLES `hr_asset_hardware` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_asset_software`
DROP TABLE IF EXISTS `hr_asset_software`;

CREATE TABLE `hr_asset_software` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum('SERVICE', 'SOFTWARE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SOFTWARE',
    `owner` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `password_enc` text COLLATE utf8mb4_unicode_ci,
    `url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `vendor` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `cost_currency` enum('CNY', 'USD', 'EUR') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `cost_amount` decimal(12, 2) DEFAULT NULL,
    `remark` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `usage_description` text COLLATE utf8mb4_unicode_ci,
    `access_holder_ids` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_hr_asset_software_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_hr_asset_software_type` (`type`),
    KEY `idx_hr_asset_software_owner` (`owner`),
    KEY `idx_hr_asset_software_expiration_date` (`end_date`),
    KEY `idx_hr_asset_software_created_by` (`created_by`),
    KEY `idx_hr_asset_software_updated_by` (`updated_by`),
    CONSTRAINT `hr_asset_software_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`),
    CONSTRAINT `hr_asset_software_ibfk_2` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_asset_software`
LOCK TABLES `hr_asset_software` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_asset_certificate`
DROP TABLE IF EXISTS `hr_asset_certificate`;

CREATE TABLE `hr_asset_certificate` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum('IDENTITY', 'PATENT', 'SOFTWARE_COPYRIGHT', 'AUTHENTICATION', 'GOVERNMENT') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'IDENTITY',
    `owner_entity` enum('DSPHERE', 'WEBSPHERE', 'DSPHERE_LIMITED_PARTNERSHIP') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'DSPHERE',
    `certified_date` date DEFAULT NULL,
    `effective_date` date DEFAULT NULL,
    `certificate_no` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `register_no` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `original_file_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `original_file_url` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `original_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `notes` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_hr_asset_certificate_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_hr_asset_certificate_type` (`type`),
    KEY `idx_hr_asset_certificate_owner_entity` (`owner_entity`),
    KEY `idx_hr_asset_certificate_effective_date` (`effective_date`),
    KEY `idx_hr_asset_certificate_no` (`certificate_no`),
    KEY `idx_hr_asset_certificate_register_no` (`register_no`),
    KEY `idx_hr_asset_certificate_created_by` (`created_by`),
    KEY `idx_hr_asset_certificate_updated_by` (`updated_by`),
    CONSTRAINT `hr_asset_certificate_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`),
    CONSTRAINT `hr_asset_certificate_ibfk_2` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_asset_certificate`
LOCK TABLES `hr_asset_certificate` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_asset_purchase_contract`
DROP TABLE IF EXISTS `hr_asset_purchase_contract`;

CREATE TABLE `hr_asset_purchase_contract` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `seller_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum('RENT', 'AGENCY_ACCOUNTING', 'FINANCIAL_SUBSIDY', 'LEGAL', 'COUNSEL', 'PRODUCT_DESIGN', 'TRADEMARK_SERVICE', 'PATENT_SERVICE', 'SECURITY_CERTIFICATE_APPLICATION_SERVICE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'RENT',
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `cost_currency` enum('CNY', 'USD', 'EUR') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `cost` decimal(12, 2) DEFAULT NULL,
    `requirement_fulfilled` tinyint(1) NOT NULL DEFAULT '0',
    `contract_file_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `contract_file_url` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `contract_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `following_member` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `notes` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_hr_asset_purchase_contract_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_hr_asset_purchase_contract_type` (`type`),
    KEY `idx_hr_asset_purchase_contract_start_date` (`start_date`),
    KEY `idx_hr_asset_purchase_contract_end_date` (`end_date`),
    KEY `idx_hr_asset_purchase_contract_fulfilled` (`requirement_fulfilled`),
    KEY `idx_hr_asset_purchase_contract_following_member` (`following_member`),
    KEY `idx_hr_asset_purchase_contract_created_by` (`created_by`),
    KEY `idx_hr_asset_purchase_contract_updated_by` (`updated_by`),
    CONSTRAINT `hr_asset_purchase_contract_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`),
    CONSTRAINT `hr_asset_purchase_contract_ibfk_2` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_asset_purchase_contract`
LOCK TABLES `hr_asset_purchase_contract` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_asset_report`
DROP TABLE IF EXISTS `hr_asset_report`;

CREATE TABLE `hr_asset_report` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum('RECEIVED', 'SEND_OUT') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'RECEIVED',
    `file_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `date` date DEFAULT NULL,
    `file_url` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `following_member` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `updated_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_hr_asset_report_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_hr_asset_report_type` (`type`),
    KEY `idx_hr_asset_report_date` (`date`),
    KEY `idx_hr_asset_report_following_member` (`following_member`),
    KEY `idx_hr_asset_report_created_by` (`created_by`),
    KEY `idx_hr_asset_report_updated_by` (`updated_by`),
    CONSTRAINT `hr_asset_report_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`),
    CONSTRAINT `hr_asset_report_ibfk_2` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_asset_report`
LOCK TABLES `hr_asset_report` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_okr_objectives`
DROP TABLE IF EXISTS `hr_okr_objectives`;

CREATE TABLE `hr_okr_objectives` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `level` enum('COMPANY', 'TEAM', 'MEMBER') COLLATE utf8mb4_unicode_ci NOT NULL,
    `parent_objective_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `linked_key_result_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `owner_user_id` int NOT NULL,
    `team_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `period_start` date NOT NULL,
    `period_end` date NOT NULL,
    `status` enum(
        'Draft',
        'Active',
        'At Risk',
        'Completed',
        'Archived'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Draft',
    `progress` decimal(5, 2) NOT NULL DEFAULT '0.00',
    `sort_order` int NOT NULL DEFAULT '0',
    `created_by` int DEFAULT NULL,
    `archived_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_hr_okr_obj_level_status_period` (`level`, `status`, `period_start`, `period_end`),
    KEY `idx_hr_okr_obj_owner_team` (`owner_user_id`, `team_id`),
    KEY `idx_hr_okr_obj_parent` (`parent_objective_id`),
    KEY `idx_hr_okr_obj_linked_kr` (`linked_key_result_id`),
    KEY `idx_hr_okr_objectives_tenant_id` (`tenant_id`),
    CONSTRAINT `hr_okr_objectives_ibfk_1` FOREIGN KEY (`parent_objective_id`) REFERENCES `hr_okr_objectives` (`id`) ON DELETE SET NULL,
    CONSTRAINT `hr_okr_objectives_ibfk_2` FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`),
    CONSTRAINT `hr_okr_objectives_ibfk_3` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_okr_objectives`
LOCK TABLES `hr_okr_objectives` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_okr_key_results`
DROP TABLE IF EXISTS `hr_okr_key_results`;

CREATE TABLE `hr_okr_key_results` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `objective_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `unit` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '%',
    `start_value` decimal(14, 4) NOT NULL DEFAULT '0.0000',
    `current_value` decimal(14, 4) NOT NULL DEFAULT '0.0000',
    `target_value` decimal(14, 4) NOT NULL,
    `weight` decimal(8, 4) NOT NULL DEFAULT '1.0000',
    `status` enum(
        'Not Started',
        'On Track',
        'At Risk',
        'Completed'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Not Started',
    `confidence` int DEFAULT NULL,
    `sort_order` int NOT NULL DEFAULT '0',
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_hr_okr_kr_objective_status` (`objective_id`, `status`),
    KEY `idx_hr_okr_key_results_tenant_id` (`tenant_id`),
    CONSTRAINT `hr_okr_key_results_ibfk_1` FOREIGN KEY (`objective_id`) REFERENCES `hr_okr_objectives` (`id`) ON DELETE CASCADE,
    CONSTRAINT `hr_okr_key_results_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_okr_key_results`
LOCK TABLES `hr_okr_key_results` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_okr_kr_progress_followups`
DROP TABLE IF EXISTS `hr_okr_kr_progress_followups`;

CREATE TABLE `hr_okr_kr_progress_followups` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `key_result_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `follow_up_date` date NOT NULL,
    `comment` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_hr_okr_kr_progress_followups_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_hr_okr_kr_followups_key_result_date` (`key_result_id`, `follow_up_date`),
    CONSTRAINT `hr_okr_kr_progress_followups_ibfk_1` FOREIGN KEY (`key_result_id`) REFERENCES `hr_okr_key_results` (`id`) ON DELETE CASCADE,
    CONSTRAINT `hr_okr_kr_progress_followups_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_okr_kr_progress_followups`
LOCK TABLES `hr_okr_kr_progress_followups` WRITE;

UNLOCK TABLES;

-- Table structure for table `hr_okr_objective_linked_key_results`
DROP TABLE IF EXISTS `hr_okr_objective_linked_key_results`;

CREATE TABLE `hr_okr_objective_linked_key_results` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `objective_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `key_result_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_hr_okr_objective_linked_key_results_tenant_id` (`tenant_id`),
    PRIMARY KEY (`objective_id`, `key_result_id`),
    KEY `idx_hr_okr_obj_linked_krs_objective` (`objective_id`),
    KEY `idx_hr_okr_obj_linked_krs_kr` (`key_result_id`),
    CONSTRAINT `fk_hr_okr_obj_linked_krs_objective` FOREIGN KEY (`objective_id`) REFERENCES `hr_okr_objectives` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_hr_okr_obj_linked_krs_kr` FOREIGN KEY (`key_result_id`) REFERENCES `hr_okr_key_results` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `hr_okr_objective_linked_key_results`
LOCK TABLES `hr_okr_objective_linked_key_results` WRITE;

UNLOCK TABLES;

ALTER TABLE `hr_okr_objectives`
ADD CONSTRAINT `hr_okr_objectives_ibfk_4`
FOREIGN KEY (`linked_key_result_id`) REFERENCES `hr_okr_key_results` (`id`)
ON DELETE SET NULL;

-- Table structure for table `recruitment_settings`
DROP TABLE IF EXISTS `recruitment_settings`;

CREATE TABLE `recruitment_settings` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `imap_host` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `imap_port` int DEFAULT NULL,
    `imap_user` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `imap_password` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `imap_tls` tinyint(1) DEFAULT '1',
    `is_active` tinyint(1) DEFAULT '0',
    `max_emails_per_cycle` int DEFAULT '20',
    `mail_monitor_enabled` tinyint(1) DEFAULT '0',
    `folder_config` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_recruitment_settings_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `recruitment_settings`
LOCK TABLES `recruitment_settings` WRITE;

UNLOCK TABLES;

-- Table structure for table `poc_trials`
DROP TABLE IF EXISTS `poc_trials`;

CREATE TABLE `poc_trials` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `stage` enum(
        'Product Introduction',
        'User Onboarding',
        'Deployment',
        'Evaluation Review',
        'Commercial Discussion'
    ) COLLATE utf8mb4_unicode_ci NOT NULL,
    `date` date DEFAULT NULL,
    `members` json DEFAULT NULL COMMENT 'Array of user IDs assigned to this POC trial stage',
    `comments` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Rich text editor content for detailed notes',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_poc_trials_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_poc_trials_project_id` (`project_id`),
    KEY `idx_poc_trials_stage` (`stage`),
    KEY `idx_poc_trials_date` (`date`),
    CONSTRAINT `poc_trials_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `poc_trials`
LOCK TABLES `poc_trials` WRITE;

UNLOCK TABLES;

-- Table structure for table `deployment_histories`
DROP TABLE IF EXISTS `deployment_histories`;

CREATE TABLE `deployment_histories` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `sales_project_id` int DEFAULT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `environment` enum('Customer_IDC', 'Dsphere_Cloud') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Customer_IDC',
    `status` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'In Progress',
    `date` date NOT NULL,
    `member_ids` json DEFAULT NULL,
    `resource_ids` json DEFAULT NULL,
    `description` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `resources` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `credentials` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_deployment_histories_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_deployment_histories_date` (`date`),
    KEY `idx_deployment_histories_customer_id` (`customer_id`),
    KEY `idx_deployment_histories_sales_project_id` (`sales_project_id`),
    KEY `idx_deployment_histories_product_line_id` (`product_line_id`),
    KEY `idx_deployment_histories_environment` (`environment`),
    KEY `idx_deployment_histories_status` (`status`),
    CONSTRAINT `deployment_histories_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `deployment_histories_ibfk_2` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE,
    CONSTRAINT `deployment_histories_ibfk_3` FOREIGN KEY (`sales_project_id`) REFERENCES `sales_project` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `deployment_histories`
LOCK TABLES `deployment_histories` WRITE;

UNLOCK TABLES;

-- Table structure for table `deployment_resources`
DROP TABLE IF EXISTS `deployment_resources`;

CREATE TABLE `deployment_resources` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `customer_id` int NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `environment` enum('Customer_IDC', 'Dsphere_Cloud') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Customer_IDC',
    `resource_category` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `required_level` enum('Required', 'Optional') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Required',
    `category_purpose` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `item_no` int DEFAULT NULL,
    `resource_type` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `database_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `quantity` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `configuration` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `resource_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `usage_description` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_deployment_resources_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_deployment_resources_customer_id` (`customer_id`),
    KEY `idx_deployment_resources_product_line_id` (`product_line_id`),
    KEY `idx_deployment_resources_environment` (`environment`),
    KEY `idx_deployment_resources_resource_category` (`resource_category`),
    KEY `idx_deployment_resources_resource_type` (`resource_type`),
    CONSTRAINT `deployment_resources_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `deployment_resources_ibfk_2` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `deployment_resources`
LOCK TABLES `deployment_resources` WRITE;

UNLOCK TABLES;

-- Table structure for table `meeting_minutes`
DROP TABLE IF EXISTS `meeting_minutes`;

CREATE TABLE `meeting_minutes` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `subject` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `meeting_date` date NOT NULL,
    `attendee_member_ids` json DEFAULT NULL,
    `customer_contact_ids` json DEFAULT NULL,
    `summary` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `todo_items` json DEFAULT NULL,
    `audio_url` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `audio_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `audio_duration_sec` int DEFAULT NULL,
    `audio_size_bytes` bigint DEFAULT NULL,
    `audio_mime_type` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_meeting_minutes_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_meeting_minutes_project_id` (`project_id`),
    KEY `idx_meeting_minutes_meeting_date` (`meeting_date`),
    CONSTRAINT `meeting_minutes_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `meeting_minutes`
LOCK TABLES `meeting_minutes` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_checklists`
DROP TABLE IF EXISTS `project_checklists`;

CREATE TABLE `project_checklists` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `requirements_description` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_line_ids` json DEFAULT NULL,
    `product_feature_ids` json DEFAULT NULL,
    `deployment_mode` enum('SaaS', 'Semi-SaaS', 'On-Premises') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_quantity` int DEFAULT NULL,
    `expected_delivery_date` date DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_checklists_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `project_id` (`project_id`),
    KEY `idx_project_checklists_project_id` (`project_id`),
    KEY `idx_project_checklists_expected_delivery_date` (`expected_delivery_date`),
    CONSTRAINT `project_checklists_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_checklists`
LOCK TABLES `project_checklists` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_delivery_function_lists` (migration 20260306120000)
DROP TABLE IF EXISTS `project_delivery_function_lists`;

CREATE TABLE `project_delivery_function_lists` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL COMMENT 'Sales project (sales_project.id)',
    `delivery_mode_id` int NOT NULL COMMENT 'quotation_delivery_modes.id',
    `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Optional label for this list',
    `function_item_ids` json DEFAULT NULL COMMENT 'Selected quotation_function_items ids',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_delivery_function_lists_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `project_delivery_function_lists_project_id` (`project_id`),
    KEY `project_delivery_function_lists_delivery_mode_id` (`delivery_mode_id`),
    CONSTRAINT `project_delivery_function_lists_project_id_foreign` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `project_delivery_function_lists` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_delivery_phase` (migration 20260305100000)
DROP TABLE IF EXISTS `project_delivery_phase`;

CREATE TABLE `project_delivery_phase` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `current_stage` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pre_poc',
    `phase_completed_at` datetime DEFAULT NULL,
    `pre_poc_entered_at` datetime DEFAULT NULL,
    `poc_entered_at` datetime DEFAULT NULL,
    `pre_prod_entered_at` datetime DEFAULT NULL,
    `prod_entered_at` datetime DEFAULT NULL,
    `pre_poc_updated_at` datetime DEFAULT NULL,
    `poc_updated_at` datetime DEFAULT NULL,
    `pre_prod_updated_at` datetime DEFAULT NULL,
    `prod_updated_at` datetime DEFAULT NULL,
    `maintenance_entered_at` datetime DEFAULT NULL,
    `maintenance_updated_at` datetime DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_delivery_phase_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `project_id` (`project_id`),
    KEY `idx_project_delivery_phase_project_id` (`project_id`),
    KEY `idx_project_delivery_phase_current_stage` (`current_stage`),
    CONSTRAINT `project_delivery_phase_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `project_delivery_phase` WRITE;
UNLOCK TABLES;

-- Table structure for table `project_delivery_phase_outputs`
DROP TABLE IF EXISTS `project_delivery_phase_outputs`;

CREATE TABLE `project_delivery_phase_outputs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `stage` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `output_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `content_text` longtext COLLATE utf8mb4_unicode_ci,
    `content_json` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_delivery_phase_outputs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_delivery_phase_outputs_project_stage_key` (`project_id`,`stage`,`output_key`),
    KEY `idx_delivery_phase_outputs_project_stage` (`project_id`,`stage`),
    CONSTRAINT `project_delivery_phase_outputs_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `project_delivery_phase_outputs` WRITE;
UNLOCK TABLES;

-- Table structure for table `project_delivery_phase_checklist`
DROP TABLE IF EXISTS `project_delivery_phase_checklist`;

CREATE TABLE `project_delivery_phase_checklist` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `stage` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `sort_order` int NOT NULL DEFAULT '0',
    `title` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `is_required` tinyint(1) DEFAULT '1',
    `is_completed` tinyint(1) DEFAULT '0',
    `completed_at` datetime DEFAULT NULL,
    `note` longtext COLLATE utf8mb4_unicode_ci,
    `is_system` tinyint(1) DEFAULT '1',
    `parent_id` int unsigned DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_delivery_phase_checklist_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_delivery_phase_checklist_project_stage` (`project_id`,`stage`),
    KEY `idx_delivery_phase_checklist_sort_order` (`sort_order`),
    CONSTRAINT `project_delivery_phase_checklist_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `project_delivery_phase_checklist` WRITE;
UNLOCK TABLES;

-- Table structure for table `project_delivery_phase_checklist_templates` (migration 20260308120000)
DROP TABLE IF EXISTS `project_delivery_phase_checklist_templates`;

CREATE TABLE `project_delivery_phase_checklist_templates` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `stage` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `sort_order` int NOT NULL DEFAULT '0',
    `title` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `is_required` tinyint(1) NOT NULL DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_delivery_phase_checklist_templates_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_delivery_phase_templates_stage_order` (`stage`,`sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `project_delivery_phase_checklist_templates` WRITE;
UNLOCK TABLES;

-- Table structure for table `project_delivery_phase_transitions`
DROP TABLE IF EXISTS `project_delivery_phase_transitions`;

CREATE TABLE `project_delivery_phase_transitions` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `from_stage` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `to_stage` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int DEFAULT NULL,
    `note` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_project_delivery_phase_transitions_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_delivery_phase_transitions_project_created` (`project_id`,`created_at`),
    CONSTRAINT `project_delivery_phase_transitions_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `project_delivery_phase_transitions` WRITE;
UNLOCK TABLES;

-- Table structure for table `project_delivery_phase_attachments` (migration 20260305140000)
DROP TABLE IF EXISTS `project_delivery_phase_attachments`;

CREATE TABLE `project_delivery_phase_attachments` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `stage` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size` bigint DEFAULT NULL,
    `note` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_delivery_phase_attachments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_delivery_phase_attachments_project_stage` (`project_id`,`stage`),
    CONSTRAINT `project_delivery_phase_attachments_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `project_delivery_phase_attachments` WRITE;
UNLOCK TABLES;

-- Table structure for table `project_schedule_events`
DROP TABLE IF EXISTS `project_schedule_events`;

CREATE TABLE `project_schedule_events` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum(
        'Meeting',
        'Milestone',
        'Deadline',
        'Deployment',
        'Other'
    ) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other',
    `start_date` date NOT NULL,
    `end_date` date DEFAULT NULL,
    `description` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_schedule_events_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_project_schedule_events_project_id` (`project_id`),
    KEY `idx_project_schedule_events_type` (`type`),
    KEY `idx_project_schedule_events_start_date` (`start_date`),
    CONSTRAINT `project_schedule_events_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_schedule_events`
LOCK TABLES `project_schedule_events` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_documents`
DROP TABLE IF EXISTS `project_documents`;

CREATE TABLE `project_documents` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum(
        'Contract',
        'Proposal',
        'Technical',
        'Report',
        'Product',
        'Changelog',
        'User_Manual',
        'Software',
        'Customer_Confirmed',
        'Other'
    ) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other',
    `software_subtype` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `source_type` enum('Upload', 'URL') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Upload',
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size` bigint DEFAULT NULL,
    `comments` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `confirmed_contact_ids` json DEFAULT NULL COMMENT 'Linked customer contacts for customer-confirmed documents',
    `confirmed_member_ids` json DEFAULT NULL COMMENT 'Linked internal members for customer-confirmed documents',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_documents_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_project_documents_project_id` (`project_id`),
    KEY `idx_project_documents_type` (`type`),
    KEY `idx_project_documents_source_type` (`source_type`),
    CONSTRAINT `project_documents_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_documents`
LOCK TABLES `project_documents` WRITE;

UNLOCK TABLES;

-- Table structure for table `order_documents`
CREATE TABLE `order_documents` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `order_id` int NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum(
        'Quote',
        'Invoice',
        'Contract',
        'License',
        'Other'
    ) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other',
    `source_type` enum('Upload', 'URL') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Upload',
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size` bigint DEFAULT NULL,
    `comments` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `encrypted` tinyint(1) NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_order_documents_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_order_documents_order_id` (`order_id`),
    KEY `idx_order_documents_type` (`type`),
    CONSTRAINT `order_documents_ibfk_1` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `order_documents`
LOCK TABLES `order_documents` WRITE;

UNLOCK TABLES;

-- Table structure for table `business_plan_records`
CREATE TABLE `business_plan_records` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `stage` enum(
        'Proposing',
        'Sending_Quotes',
        'Finalization_Order',
        'Signing_Contract',
        'Closed'
    ) COLLATE utf8mb4_unicode_ci NOT NULL,
    `date` date NOT NULL,
    `member` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `comments` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_business_plan_records_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_business_plan_records_project_id` (`project_id`),
    CONSTRAINT `business_plan_records_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `business_plan_records`
LOCK TABLES `business_plan_records` WRITE;

UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Roadmap dependency chain (must precede roadmap_meetings): repaired corrupt dump block.
-- -------------------------------------------------------------------
DROP TABLE IF EXISTS `product_roadmaps`;

CREATE TABLE `product_roadmaps` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `version` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'Planning',
        'In Progress',
        'Completed',
        'On Hold',
        'Cancelled'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Planning',
    `priority` enum(
        'Low',
        'Medium',
        'High',
        'Critical'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `owner_id` int DEFAULT NULL,
    `engineer_owner_id` int DEFAULT NULL,
    `project_owner_id` int DEFAULT NULL,
    `tags` json DEFAULT NULL,
    `linked_ticket_ids` json DEFAULT NULL,
    `linked_rd_task_ids` json DEFAULT NULL,
    `attachments` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `product_roadmaps_product_line_id_index` (`product_line_id`),
    KEY `product_roadmaps_owner_id_index` (`owner_id`),
    KEY `product_roadmaps_status_index` (`status`),
    KEY `product_roadmaps_updated_at_index` (`updated_at`),
    KEY `idx_product_roadmaps_tenant_id` (`tenant_id`),
    KEY `product_roadmaps_created_by_foreign` (`created_by`),
    KEY `product_roadmaps_engineer_owner_id_foreign` (`engineer_owner_id`),
    KEY `product_roadmaps_project_owner_id_foreign` (`project_owner_id`),
    CONSTRAINT `product_roadmaps_ibfk_1` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL,
    CONSTRAINT `product_roadmaps_ibfk_2` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `product_roadmaps_ibfk_3` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `product_roadmaps_engineer_owner_id_foreign` FOREIGN KEY (`engineer_owner_id`) REFERENCES `users` (`id`) ON DELETE NO ACTION,
    CONSTRAINT `product_roadmaps_project_owner_id_foreign` FOREIGN KEY (`project_owner_id`) REFERENCES `users` (`id`) ON DELETE NO ACTION
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `roadmap_features`;

CREATE TABLE `roadmap_features` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `roadmap_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'Planned',
        'In Progress',
        'Completed',
        'Delayed',
        'Cancelled'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Planned',
    `priority` enum(
        'Low',
        'Medium',
        'High',
        'Critical'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `target_date` date DEFAULT NULL,
    `assignee_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_roadmap_id` (`roadmap_id`),
    KEY `idx_assignee_id` (`assignee_id`),
    CONSTRAINT `roadmap_features_ibfk_1` FOREIGN KEY (`roadmap_id`) REFERENCES `product_roadmaps` (`id`) ON DELETE CASCADE,
    CONSTRAINT `roadmap_features_ibfk_2` FOREIGN KEY (`assignee_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `roadmap_meetings`
DROP TABLE IF EXISTS `roadmap_meetings`;
CREATE TABLE `roadmap_meetings` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `roadmap_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `date` date NOT NULL,
    `attendees` json DEFAULT NULL,
    `summary` text COLLATE utf8mb4_unicode_ci,
    `decisions` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `roadmap_meetings_roadmap_id_index` (`roadmap_id`),
    KEY `idx_roadmap_meetings_tenant_id` (`tenant_id`),
    CONSTRAINT `roadmap_meetings_ibfk_1` FOREIGN KEY (`roadmap_id`) REFERENCES `product_roadmaps` (`id`) ON DELETE CASCADE,
    CONSTRAINT `roadmap_meetings_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping data for table `roadmap_meetings`
LOCK TABLES `roadmap_meetings` WRITE;
UNLOCK TABLES;
-- Table structure for table `roadmap_knowledge_urls`
DROP TABLE IF EXISTS `roadmap_knowledge_urls`;
CREATE TABLE `roadmap_knowledge_urls` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `roadmap_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `url` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `roadmap_knowledge_urls_roadmap_id_index` (`roadmap_id`),
    KEY `idx_roadmap_knowledge_urls_tenant_id` (`tenant_id`),
    CONSTRAINT `roadmap_knowledge_urls_ibfk_1` FOREIGN KEY (`roadmap_id`) REFERENCES `product_roadmaps` (`id`) ON DELETE CASCADE,
    CONSTRAINT `roadmap_knowledge_urls_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping data for table `roadmap_knowledge_urls`
LOCK TABLES `roadmap_knowledge_urls` WRITE;
UNLOCK TABLES;

-- Table structure for table `roadmap_tasks`
DROP TABLE IF EXISTS `roadmap_tasks`;

CREATE TABLE `roadmap_tasks` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `roadmap_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `status` enum('Pending', 'Completed') COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
    `assigned_to` int DEFAULT NULL,
    `due_date` date DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_roadmap_id` (`roadmap_id`),
    KEY `idx_assigned_to` (`assigned_to`),
    CONSTRAINT `roadmap_tasks_ibfk_1` FOREIGN KEY (`roadmap_id`) REFERENCES `product_roadmaps` (`id`) ON DELETE CASCADE,
    CONSTRAINT `roadmap_tasks_ibfk_2` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `roadmap_attachments`
DROP TABLE IF EXISTS `roadmap_attachments`;

CREATE TABLE `roadmap_attachments` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `roadmap_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_size` int DEFAULT NULL,
    `file_type` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_roadmap_attachments_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_roadmap_id` (`roadmap_id`),
    CONSTRAINT `roadmap_attachments_ibfk_1` FOREIGN KEY (`roadmap_id`) REFERENCES `product_roadmaps` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `roadmap_attachments`
LOCK TABLES `roadmap_attachments` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_line_git_repos`
DROP TABLE IF EXISTS `product_line_git_repos`;

CREATE TABLE `product_line_git_repos` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `git_repo` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `sort_order` int NOT NULL DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_line_git_repos_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_product_line_git_repos_product_line_id` (`product_line_id`),
    KEY `idx_product_line_git_repos_sort_order` (`product_line_id`, `sort_order`),
    CONSTRAINT `product_line_git_repos_product_line_fk` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_line_git_repos`
LOCK TABLES `product_line_git_repos` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_line_api_nodes`
DROP TABLE IF EXISTS `product_line_api_nodes`;

CREATE TABLE `product_line_api_nodes` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `parent_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `node_type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `sort_order` int NOT NULL DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_line_api_nodes_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_product_line_api_nodes_product_line_id` (`product_line_id`),
    KEY `idx_product_line_api_nodes_parent_id` (`parent_id`),
    KEY `idx_product_line_api_nodes_node_type` (`node_type`),
    KEY `idx_product_line_api_nodes_sort_order` (`product_line_id`, `sort_order`),
    CONSTRAINT `product_line_api_nodes_product_line_fk` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `product_line_api_nodes_parent_fk` FOREIGN KEY (`parent_id`) REFERENCES `product_line_api_nodes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_line_api_nodes`
LOCK TABLES `product_line_api_nodes` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_line_api_requests`
DROP TABLE IF EXISTS `product_line_api_requests`;

CREATE TABLE `product_line_api_requests` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `node_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `protocol` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `http_method` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `request_url` text COLLATE utf8mb4_unicode_ci,
    `source_page_urls` json DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `query_params` json DEFAULT NULL,
    `request_headers` json DEFAULT NULL,
    `http_body` json DEFAULT NULL,
    `ws_connect_payload` text COLLATE utf8mb4_unicode_ci,
    `ws_message_template` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_line_api_requests_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `product_line_api_requests_node_unique` (`node_id`),
    KEY `idx_product_line_api_requests_protocol` (`protocol`),
    CONSTRAINT `product_line_api_requests_node_fk` FOREIGN KEY (`node_id`) REFERENCES `product_line_api_nodes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_line_api_requests`
LOCK TABLES `product_line_api_requests` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_manual_documents`
DROP TABLE IF EXISTS `product_manual_documents`;

CREATE TABLE `product_manual_documents` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `product_line_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `manual_markdown` longtext COLLATE utf8mb4_unicode_ci,
    `manual_context_json` json DEFAULT NULL,
    `manual_markdown_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `manual_markdown_file_url` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `manual_context_file_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `manual_context_file_url` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
    `version` int NOT NULL DEFAULT 1,
    `source_project_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `source_project_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `generated_by` int DEFAULT NULL,
    `generated_by_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `generated_at` timestamp NULL DEFAULT NULL,
    `approved_at` timestamp NULL DEFAULT NULL,
    `approved_by` int DEFAULT NULL,
    `approved_by_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_manual_documents_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_product_manual_documents_product_line_id` (`product_line_id`),
    KEY `idx_product_manual_documents_status` (`status`),
    KEY `idx_product_manual_documents_updated_at` (`updated_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_manual_documents`
LOCK TABLES `product_manual_documents` WRITE;
UNLOCK TABLES;

-- Table structure for table `product_manual_jobs`
DROP TABLE IF EXISTS `product_manual_jobs`;

CREATE TABLE `product_manual_jobs` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `product_line_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `project_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `project_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'queued',
    `mode` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'queue',
    `triggered_by` int DEFAULT NULL,
    `triggered_by_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `runner_agent_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `runner_machine_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `progress_percent` int NOT NULL DEFAULT 0,
    `message` text COLLATE utf8mb4_unicode_ci,
    `manual_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `result_markdown_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `result_context_path` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `cursor_pid` int DEFAULT NULL,
    `cursor_command` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `started_at` timestamp NULL DEFAULT NULL,
    `finished_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_manual_jobs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_product_manual_jobs_status` (`status`),
    KEY `idx_product_manual_jobs_product_line_id` (`product_line_id`),
    KEY `idx_product_manual_jobs_created_at` (`created_at`),
    KEY `idx_product_manual_jobs_updated_at` (`updated_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_manual_jobs`
LOCK TABLES `product_manual_jobs` WRITE;
UNLOCK TABLES;

-- Table structure for table `deployment_resource_types` (migration 20260311120000)
DROP TABLE IF EXISTS `deployment_checklist_resources`;
DROP TABLE IF EXISTS `deployment_checklists`;
DROP TABLE IF EXISTS `deployment_resource_types`;

CREATE TABLE `deployment_resource_types` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `sort_order` int NOT NULL DEFAULT '0',
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `deployment_resource_types_product_line_id` (`product_line_id`),
    KEY `idx_deployment_resource_types_tenant_id` (`tenant_id`),
    CONSTRAINT `deployment_resource_types_ibfk_1` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `deployment_checklists`
CREATE TABLE `deployment_checklists` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `internal_remark` text COLLATE utf8mb4_unicode_ci,
    `topology_richtext` text COLLATE utf8mb4_unicode_ci,
    `topology_image_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `server_os_richtext` text COLLATE utf8mb4_unicode_ci,
    `desktop_os_richtext` text COLLATE utf8mb4_unicode_ci,
    `deployment_methods_richtext` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_deployment_checklists_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `deployment_checklists_product_line_id` (`product_line_id`),
    CONSTRAINT `deployment_checklists_ibfk_1` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `deployment_checklist_resources`
CREATE TABLE `deployment_checklist_resources` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `checklist_id` int NOT NULL,
    `resource_type_id` int NOT NULL,
    `sort_order` int NOT NULL DEFAULT '0',
    `content_richtext` text COLLATE utf8mb4_unicode_ci,
    `required_type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Required',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_deployment_checklist_resources_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `deployment_checklist_resources_checklist_id` (`checklist_id`),
    KEY `deployment_checklist_resources_resource_type_id` (`resource_type_id`),
    KEY `deployment_checklist_resources_checklist_type_sort` (`checklist_id`, `resource_type_id`, `sort_order`),
    CONSTRAINT `deployment_checklist_resources_ibfk_1` FOREIGN KEY (`checklist_id`) REFERENCES `deployment_checklists` (`id`) ON DELETE CASCADE,
    CONSTRAINT `deployment_checklist_resources_ibfk_2` FOREIGN KEY (`resource_type_id`) REFERENCES `deployment_resource_types` (`id`) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `project_requirements`
DROP TABLE IF EXISTS `project_requirements`;

CREATE TABLE `project_requirements` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `project_id` int NOT NULL,
    `title` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `priority` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
    `customer_ids` json DEFAULT NULL,
    `expected_delivery_date` date DEFAULT NULL,
    `product_line_ids` json DEFAULT NULL,
    `product_requirement_ids` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_by_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_requirements_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `project_id` (`project_id`),
    KEY `status` (`status`),
    KEY `priority` (`priority`),
    KEY `created_at` (`created_at`),
    CONSTRAINT `project_requirements_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE,
    CONSTRAINT `project_requirements_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_requirements`
LOCK TABLES `project_requirements` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_requirements`
DROP TABLE IF EXISTS `product_requirements`;

CREATE TABLE `product_requirements` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `priority` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `status` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
    `source` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT 'Internal',
    `expected_delivery_date` date DEFAULT NULL,
    `product_manager_id` int DEFAULT NULL,
    `requirement_field` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `project_requirement_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `prd_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `roadmap_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `project_ids` json DEFAULT NULL,
    `ticket_ids` json DEFAULT NULL,
    `customer_ids` json DEFAULT NULL,
    `product_line_ids` json DEFAULT NULL,
    `iteration_ids` json DEFAULT NULL,
    `feature_ids` json DEFAULT NULL,
    `cursor_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `prd_link` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `prd_status` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_by` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `updated_by` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_product_requirements_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `product_requirements_source_index` (`source`),
    KEY `product_requirements_status_index` (`status`),
    KEY `product_requirements_priority_index` (`priority`),
    KEY `product_requirements_created_at_index` (`created_at`),
    KEY `product_requirements_product_manager_id_index` (`product_manager_id`),
    KEY `product_requirements_project_requirement_id_index` (`project_requirement_id`),
    KEY `product_requirements_prd_id_index` (`prd_id`),
    KEY `product_requirements_roadmap_id_index` (`roadmap_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_requirements`
LOCK TABLES `product_requirements` WRITE;

UNLOCK TABLES;

-- Table structure for table `prd_documents`
DROP TABLE IF EXISTS `prd_documents`;

CREATE TABLE `prd_documents` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `content` text COLLATE utf8mb4_unicode_ci,
    `version` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `owner_id` int DEFAULT NULL,
    `risk_evaluation` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'Draft',
        'Evaluating',
        'Approved',
        'Rejected'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Draft',
    `created_by` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `updated_by` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_prd_documents_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `prd_documents_owner_id_index` (`owner_id`),
    KEY `prd_documents_status_index` (`status`),
    KEY `prd_documents_created_at_index` (`created_at`),
    CONSTRAINT `prd_documents_owner_id_foreign` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE NO ACTION
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `prd_documents`
LOCK TABLES `prd_documents` WRITE;

UNLOCK TABLES;

ALTER TABLE `product_requirements`
ADD CONSTRAINT `product_requirements_prd_id_foreign`
FOREIGN KEY (`prd_id`) REFERENCES `prd_documents` (`id`)
ON DELETE SET NULL ON UPDATE NO ACTION;

-- Table structure for table `release_history`
DROP TABLE IF EXISTS `release_history`;

CREATE TABLE `release_history` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `release_date` date NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_ids` json DEFAULT NULL,
    `module_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `release_notes` text COLLATE utf8mb4_unicode_ci,
    `prd_link` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `prd_ids` json DEFAULT NULL,
    `legacy_issue_task_ids` json DEFAULT NULL,
    `technical_details` json DEFAULT NULL,
    `browser_clients` json DEFAULT NULL,
    `extensions` json DEFAULT NULL,
    `deployment_nacos_config` longtext COLLATE utf8mb4_unicode_ci,
    `deployment_nginx_config` longtext COLLATE utf8mb4_unicode_ci,
    `manager_id` int DEFAULT NULL,
    `manager_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `release_team` json DEFAULT NULL,
    `iteration_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `release_environment` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'planned',
    `notification_sent_at` datetime DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_release_history_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_release_date` (`release_date`),
    KEY `idx_product_line_id` (`product_line_id`),
    KEY `idx_manager_id` (`manager_id`),
    KEY `idx_release_history_iteration_id` (`iteration_id`),
    KEY `idx_release_history_status` (`status`),
    CONSTRAINT `release_history_ibfk_1` FOREIGN KEY (`manager_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `release_history`
LOCK TABLES `release_history` WRITE;

UNLOCK TABLES;

-- Table structure for table `release_documents`
DROP TABLE IF EXISTS `release_documents`;

CREATE TABLE `release_documents` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `release_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` enum(
        'Contract',
        'Proposal',
        'Technical',
        'Report',
        'Product',
        'Changelog',
        'User_Manual',
        'Software',
        'Customer_Confirmed',
        'Other'
    ) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other',
    `software_subtype` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `source_type` enum('Upload', 'URL') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Upload',
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size` bigint DEFAULT NULL,
    `comments` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `confirmed_contact_ids` json DEFAULT NULL,
    `confirmed_member_ids` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_release_documents_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_release_documents_release_id` (`release_id`),
    KEY `idx_release_documents_type` (`type`),
    KEY `idx_release_documents_software_subtype` (`software_subtype`),
    KEY `idx_release_documents_source_type` (`source_type`),
    CONSTRAINT `release_documents_ibfk_1` FOREIGN KEY (`release_id`) REFERENCES `release_history` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `release_documents`
LOCK TABLES `release_documents` WRITE;

UNLOCK TABLES;

-- Table structure for table `crew_duty`
DROP TABLE IF EXISTS `crew_duty`;

CREATE TABLE `crew_duty` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `date` date NOT NULL,
    `member_id` int NOT NULL,
    `type` enum('duty','day_off') COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_crew_duty_date_member` (`date`, `member_id`),
    KEY `idx_crew_duty_date` (`date`),
    KEY `idx_crew_duty_tenant_id` (`tenant_id`),
    CONSTRAINT `crew_duty_ibfk_1` FOREIGN KEY (`member_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `crew_duty`
LOCK TABLES `crew_duty` WRITE;

UNLOCK TABLES;

-- Table structure for table `quotation_delivery_modes`
DROP TABLE IF EXISTS `quotation_function_selections`;
DROP TABLE IF EXISTS `quotation_lines`;
DROP TABLE IF EXISTS `quotations`;
DROP TABLE IF EXISTS `quotation_template_lines`;
DROP TABLE IF EXISTS `quotation_templates`;
DROP TABLE IF EXISTS `quotation_tier_rules`;
DROP TABLE IF EXISTS `quotation_function_item_resources`;
DROP TABLE IF EXISTS `quotation_function_items`;
DROP TABLE IF EXISTS `quotation_amount_rules`;
DROP TABLE IF EXISTS `quotation_selling_units`;
DROP TABLE IF EXISTS `quotation_delivery_modes`;

CREATE TABLE `quotation_delivery_modes` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `sort_order` int DEFAULT 0,
    `is_active` tinyint(1) DEFAULT 1,
    `remark` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_delivery_modes_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `qdm_pl_code_uniq` (`product_line_id`,`code`),
    KEY `idx_quotation_delivery_modes_is_active` (`is_active`),
    KEY `idx_quotation_delivery_modes_product_line_id` (`product_line_id`),
    CONSTRAINT `quotation_delivery_modes_product_line_id_foreign` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_delivery_modes` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_selling_units` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `unit_symbol` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `is_active` tinyint(1) DEFAULT 1,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_selling_units_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_quotation_selling_units_is_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_selling_units` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_amount_rules` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `rule_type` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
    `config` json DEFAULT NULL,
    `is_builtin` tinyint(1) DEFAULT 0,
    `sort_order` int DEFAULT 0,
    `is_active` tinyint(1) DEFAULT 1,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_amount_rules_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `quotation_amount_rules_code_unique` (`code`),
    KEY `idx_quotation_amount_rules_rule_type` (`rule_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_amount_rules` WRITE;
UNLOCK TABLES;

-- product_iterations must exist before license_resource_versions (FK)
DROP TABLE IF EXISTS `product_iterations`;

CREATE TABLE `product_iterations` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `project_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'DEPRECATED: legacy rd_projects link; do not use for new features. See PRD 057 iteration workbench model.',
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_ids` json DEFAULT NULL,
    `customer_names` json DEFAULT NULL,
    `start_date` date DEFAULT NULL,
    `end_date` date DEFAULT NULL,
    `member_ids` json DEFAULT NULL,
    `member_names` json DEFAULT NULL,
    `goal_description` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `created_by_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `product_line_ids` json DEFAULT NULL,
    `customer_requirements` text COLLATE utf8mb4_unicode_ci,
    `requirement_ids` json DEFAULT NULL,
    `priority` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'NotStarted' COMMENT 'NotStarted | InProgress | Paused | PendingRelease | Completed | Closed',
    `version` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bugfix_only` tinyint(1) NOT NULL DEFAULT '0',
    `notification_sent_at` datetime DEFAULT NULL,
    `in_progress_at` datetime DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `idx_product_iterations_tenant_id` (`tenant_id`),
    KEY `idx_iterations_created_at` (`created_at`),
    KEY `idx_iterations_project_id` (`project_id`),
    KEY `idx_iterations_status_created_at` (`status`, `created_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `license_resource_versions` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `iteration_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `menu_json` json DEFAULT NULL,
    `strategy_json` json DEFAULT NULL,
    `feature_json` json DEFAULT NULL,
    `all_feature_json` json DEFAULT NULL,
    `feature_group_json` json DEFAULT NULL,
    `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `synced_to_baseline` tinyint(1) DEFAULT NULL,
    `is_active` tinyint(1) NOT NULL DEFAULT '0',
    PRIMARY KEY (`id`),
    KEY `idx_license_resource_versions_product_line_id` (`product_line_id`),
    KEY `idx_lrv_active_product_line` (`product_line_id`, `is_active`),
    KEY `idx_lrv_iteration_id` (`iteration_id`),
    CONSTRAINT `license_resource_versions_product_line_id_foreign` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL,
    CONSTRAINT `license_resource_versions_iteration_id_foreign` FOREIGN KEY (`iteration_id`) REFERENCES `product_iterations` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `license_resource_versions` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_function_items` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `delivery_mode_id` int NOT NULL,
    `resource_version_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `sort_order` int DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_function_items_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_quotation_function_items_delivery_mode_id` (`delivery_mode_id`),
    KEY `idx_quotation_function_items_resource_version_id` (`resource_version_id`),
    CONSTRAINT `quotation_function_items_delivery_mode_id_foreign` FOREIGN KEY (`delivery_mode_id`) REFERENCES `quotation_delivery_modes` (`id`) ON DELETE CASCADE,
    CONSTRAINT `quotation_function_items_resource_version_id_foreign` FOREIGN KEY (`resource_version_id`) REFERENCES `license_resource_versions` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_function_items` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_function_item_resources` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `function_item_id` int NOT NULL,
    `resource_type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `resource_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `sort_order` int DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_quotation_function_item_resources_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `quotation_function_item_resources_function_item_resource` (`function_item_id`,`resource_type`,`resource_id`),
    KEY `idx_quotation_function_item_resources_function_item_id` (`function_item_id`),
    CONSTRAINT `quotation_function_item_resources_function_item_id_foreign` FOREIGN KEY (`function_item_id`) REFERENCES `quotation_function_items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_function_item_resources` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_tier_rules` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `rule_id` int NOT NULL,
    `min_count` int NOT NULL,
    `max_count` int DEFAULT NULL,
    `unit_price` decimal(15,4) DEFAULT NULL,
    `discount_rate` decimal(5,4) DEFAULT NULL,
    `sort_order` int DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_tier_rules_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_quotation_tier_rules_rule_id` (`rule_id`),
    CONSTRAINT `quotation_tier_rules_rule_id_foreign` FOREIGN KEY (`rule_id`) REFERENCES `quotation_amount_rules` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_tier_rules` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_templates` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `delivery_mode_id` int NOT NULL,
    `tiered_rule_id` int DEFAULT NULL,
    `remark` text COLLATE utf8mb4_unicode_ci,
    `sort_order` int DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_templates_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_quotation_templates_delivery_mode_id` (`delivery_mode_id`),
    CONSTRAINT `quotation_templates_delivery_mode_id_foreign` FOREIGN KEY (`delivery_mode_id`) REFERENCES `quotation_delivery_modes` (`id`) ON DELETE CASCADE,
    CONSTRAINT `quotation_templates_tiered_rule_id_foreign` FOREIGN KEY (`tiered_rule_id`) REFERENCES `quotation_amount_rules` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_templates` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_template_lines` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `template_id` int NOT NULL,
    `function_item_id` int NOT NULL,
    `selling_unit_id` int NOT NULL,
    `default_quantity` decimal(15,4) DEFAULT 0,
    `unit_price` decimal(15,4) NOT NULL,
    `sort_order` int DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_template_lines_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_quotation_template_lines_template_id` (`template_id`),
    CONSTRAINT `quotation_template_lines_template_id_foreign` FOREIGN KEY (`template_id`) REFERENCES `quotation_templates` (`id`) ON DELETE CASCADE,
    CONSTRAINT `quotation_template_lines_function_item_id_foreign` FOREIGN KEY (`function_item_id`) REFERENCES `quotation_function_items` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `quotation_template_lines_selling_unit_id_foreign` FOREIGN KEY (`selling_unit_id`) REFERENCES `quotation_selling_units` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_template_lines` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotations` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `customer_id` int NOT NULL,
    `delivery_mode_id` int NOT NULL,
    `template_id` int NOT NULL,
    `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
    `head_count` int DEFAULT NULL,
    `total_before_discount` decimal(15,2) DEFAULT NULL,
    `total_discount_rate` decimal(5,4) DEFAULT NULL,
    `total_amount` decimal(15,2) DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_quotations_customer_id` (`customer_id`),
    KEY `idx_quotations_delivery_mode_id` (`delivery_mode_id`),
    KEY `idx_quotations_status` (`status`),
    KEY `idx_quotations_created_at` (`created_at`),
    KEY `idx_quotations_tenant_id` (`tenant_id`),
    CONSTRAINT `quotations_customer_id_foreign` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `quotations_delivery_mode_id_foreign` FOREIGN KEY (`delivery_mode_id`) REFERENCES `quotation_delivery_modes` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `quotations_template_id_foreign` FOREIGN KEY (`template_id`) REFERENCES `quotation_templates` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotations` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_lines` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `quotation_id` int NOT NULL,
    `function_item_id` int NOT NULL,
    `selling_unit_id` int NOT NULL,
    `quantity` decimal(15,4) NOT NULL,
    `unit_price` decimal(15,4) NOT NULL,
    `line_total_before_discount` decimal(15,2) DEFAULT NULL,
    `line_discount_rate` decimal(5,4) DEFAULT NULL,
    `line_total` decimal(15,2) NOT NULL,
    `sort_order` int DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_lines_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_quotation_lines_quotation_id` (`quotation_id`),
    CONSTRAINT `quotation_lines_quotation_id_foreign` FOREIGN KEY (`quotation_id`) REFERENCES `quotations` (`id`) ON DELETE CASCADE,
    CONSTRAINT `quotation_lines_function_item_id_foreign` FOREIGN KEY (`function_item_id`) REFERENCES `quotation_function_items` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `quotation_lines_selling_unit_id_foreign` FOREIGN KEY (`selling_unit_id`) REFERENCES `quotation_selling_units` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_lines` WRITE;
UNLOCK TABLES;

CREATE TABLE `quotation_function_selections` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `quotation_id` int NOT NULL,
    `function_item_id` int NOT NULL,
    `selected` tinyint(1) DEFAULT 1,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_quotation_function_selections_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `quotation_function_selections_quotation_function_unique` (`quotation_id`,`function_item_id`),
    KEY `idx_quotation_function_selections_quotation_id` (`quotation_id`),
    CONSTRAINT `quotation_function_selections_quotation_id_foreign` FOREIGN KEY (`quotation_id`) REFERENCES `quotations` (`id`) ON DELETE CASCADE,
    CONSTRAINT `quotation_function_selections_function_item_id_foreign` FOREIGN KEY (`function_item_id`) REFERENCES `quotation_function_items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `quotation_function_selections` WRITE;
UNLOCK TABLES;

--
-- Table structure for table `service_images`
--

DROP TABLE IF EXISTS `service_images`;
CREATE TABLE `service_images` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `service_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `image_tag` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `source_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `environments` json DEFAULT NULL,
    `registry_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_service_images_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_service_images_service_name` (`service_name`),
    KEY `idx_service_images_image_tag` (`image_tag`),
    KEY `idx_service_images_created_by` (`created_by`),
    CONSTRAINT `service_images_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `service_images` WRITE;
UNLOCK TABLES;

--
-- Table structure for table `client_packages`
--

DROP TABLE IF EXISTS `client_packages`;
CREATE TABLE `client_packages` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `asset_type` enum('Client','Extension') COLLATE utf8mb4_unicode_ci NOT NULL,
    `asset_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
    `category` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `gitlab_branch` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_url` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_name` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size` bigint DEFAULT NULL,
    `changelog` text COLLATE utf8mb4_unicode_ci,
    `status` enum('Active','Deprecated') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Active',
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_client_packages_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_client_packages_asset_type` (`asset_type`),
    KEY `idx_client_packages_version` (`version`),
    KEY `idx_client_packages_status` (`status`),
    KEY `idx_client_packages_created_by` (`created_by`),
    CONSTRAINT `client_packages_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `client_packages` WRITE;
UNLOCK TABLES;

--
-- Table structure for table `code_branches`
--

DROP TABLE IF EXISTS `code_branches`;
CREATE TABLE `code_branches` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `repo_type` enum('Frontend','Backend','Extension') COLLATE utf8mb4_unicode_ci NOT NULL,
    `repo_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
    `branch_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `status` enum('Active','Merged','Stale') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Active',
    `gitlab_url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_code_branches_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_code_branches_repo_type` (`repo_type`),
    KEY `idx_code_branches_status` (`status`),
    KEY `idx_code_branches_branch_name` (`branch_name`),
    KEY `idx_code_branches_created_by` (`created_by`),
    CONSTRAINT `code_branches_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `code_branches` WRITE;
UNLOCK TABLES;

--
-- Table structure for table `deployment_configs`
--

DROP TABLE IF EXISTS `deployment_configs`;
CREATE TABLE `deployment_configs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `config_type` enum('Nacos','Nginx') COLLATE utf8mb4_unicode_ci NOT NULL,
    `environment` enum('Test','UAT','Prod') COLLATE utf8mb4_unicode_ci NOT NULL,
    `config_name` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL,
    `syntax_format` enum('yaml','properties','json','nginx') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'yaml',
    `content` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
    `version` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` enum('Active','Archived') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Active',
    `remarks` text COLLATE utf8mb4_unicode_ci,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_deployment_configs_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_deploy_configs_config_type` (`config_type`),
    KEY `idx_deploy_configs_environment` (`environment`),
    KEY `idx_deploy_configs_status` (`status`),
    KEY `idx_deploy_configs_created_by` (`created_by`),
    CONSTRAINT `deployment_configs_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `deployment_configs` WRITE;
UNLOCK TABLES;

-- Table structure for table `iteration_deployments`
DROP TABLE IF EXISTS `iteration_deployments`;

CREATE TABLE `iteration_deployments` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `iteration_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `environment` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `application` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `external_job_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `monitor_url` text COLLATE utf8mb4_unicode_ci,
    `status` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending' COMMENT 'pending | deploying | success | failed',
    `triggered_by` int DEFAULT NULL,
    `triggered_by_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `triggered_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `completed_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_iteration_deployments_tenant_id` (`tenant_id`),
    KEY `idx_iter_deploy_iteration_id` (`iteration_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `iteration_deployments`
LOCK TABLES `iteration_deployments` WRITE;

UNLOCK TABLES;

-- Table structure for table `usage_events` (module/function usage statistics)
DROP TABLE IF EXISTS `usage_daily_user`;
DROP TABLE IF EXISTS `usage_daily_module`;
DROP TABLE IF EXISTS `usage_events`;

CREATE TABLE `usage_events` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `occurred_at` datetime(3) NOT NULL,
    `module` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `function` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `session_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_usage_events_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_usage_events_occurred_at` (`occurred_at`),
    KEY `idx_usage_events_user_occurred` (`user_id`, `occurred_at`),
    KEY `idx_usage_events_module_function_occurred` (`module`, `function`, `occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `usage_events` WRITE;
UNLOCK TABLES;

CREATE TABLE `usage_daily_module` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `date` date NOT NULL,
    `module` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `function` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `count` int NOT NULL DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_usage_daily_module_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_usage_daily_module_date_module_function` (`date`, `module`, `function`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `usage_daily_module` WRITE;
UNLOCK TABLES;

CREATE TABLE `usage_daily_user` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `date` date NOT NULL,
    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `module` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `function` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `count` int NOT NULL DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_usage_daily_user_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_usage_daily_user_date_user_module_function` (`date`, `user_id`, `module`, `function`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `usage_daily_user` WRITE;
UNLOCK TABLES;

-- Table structure for table `cli_memory_items`
DROP TABLE IF EXISTS `cli_memory_items`;

CREATE TABLE `cli_memory_items` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `interaction_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `workspace_id` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int DEFAULT NULL,
    `caller_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'human_cli',
    `caller_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `source_channel` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'terminal',
    `command_name` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `category` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `session_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `task_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `job_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `goal_key` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `intent_key` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `host` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `capability` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'started',
    `latency_ms` int DEFAULT NULL,
    `request_hash` char(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `response_hash` char(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `error_code` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `privacy_class` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'internal',
    `redaction_version` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'v1',
    `quality_score` decimal(5, 2) DEFAULT NULL,
    `importance_score` decimal(5, 2) DEFAULT NULL,
    `token_in` int DEFAULT NULL,
    `token_out` int DEFAULT NULL,
    `schema_version` int NOT NULL DEFAULT '1',
    `payload_json` json NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `expires_at` timestamp NULL DEFAULT NULL,
    KEY `idx_cli_memory_items_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_cli_memory_interaction` (`interaction_id`),
    KEY `idx_workspace_command_time` (`workspace_id`, `command_name`, `created_at`),
    KEY `idx_workspace_category_time` (`workspace_id`, `category`, `created_at`),
    KEY `idx_session_time` (`session_id`, `created_at`),
    KEY `idx_task_time` (`task_id`, `created_at`),
    KEY `idx_job_time` (`job_id`, `created_at`),
    KEY `idx_goal_status_time` (`goal_key`, `status`, `created_at`),
    KEY `idx_caller_time` (`caller_type`, `created_at`),
    KEY `idx_source_result_time` (`source_channel`, `status`, `created_at`),
    KEY `idx_expiry` (`expires_at`),
    KEY `idx_cli_memory_user_category_session_time` (`user_id`, `category`, `session_id`, `created_at`),
    CONSTRAINT `fk_cli_memory_items_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `cli_memory_items` WRITE;
UNLOCK TABLES;

-- Table structure for table `cli_memory_category_details`
DROP TABLE IF EXISTS `cli_memory_category_details`;

CREATE TABLE `cli_memory_category_details` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `memory_item_id` bigint unsigned NOT NULL,
    `model_provider` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `model_name` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `conversation_thread_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `step_count` int DEFAULT NULL,
    `completion_reason` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `state_transition` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `config_domain` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `config_key` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `event_type` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `feedback_type` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `score_delta` decimal(5, 2) DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_cli_memory_category_details_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_memory_item_detail` (`memory_item_id`),
    KEY `idx_thread_time` (`conversation_thread_id`, `created_at`),
    KEY `idx_config_key_time` (`config_domain`, `config_key`, `created_at`),
    KEY `idx_event_type_time` (`event_type`, `created_at`),
    CONSTRAINT `fk_cli_memory_detail_item` FOREIGN KEY (`memory_item_id`) REFERENCES `cli_memory_items` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `cli_memory_category_details` WRITE;
UNLOCK TABLES;

-- Table structure for table `cli_memory_embeddings`
DROP TABLE IF EXISTS `cli_memory_embeddings`;

CREATE TABLE `cli_memory_embeddings` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `memory_item_id` bigint unsigned NOT NULL,
    `workspace_id` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `embedding_model` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `embedding_version` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `vector_ref` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `indexed_text_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_cli_memory_embeddings_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_memory_embedding` (`memory_item_id`, `embedding_model`, `embedding_version`),
    KEY `idx_workspace_model` (`workspace_id`, `embedding_model`),
    KEY `idx_vector_ref` (`vector_ref`),
    CONSTRAINT `fk_cli_memory_embedding_item` FOREIGN KEY (`memory_item_id`) REFERENCES `cli_memory_items` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `cli_memory_embeddings` WRITE;
UNLOCK TABLES;

-- Table structure for table `cli_memory_links`
DROP TABLE IF EXISTS `cli_memory_links`;

CREATE TABLE `cli_memory_links` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `src_memory_item_id` bigint unsigned NOT NULL,
    `dst_memory_item_id` bigint unsigned NOT NULL,
    `link_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `weight` decimal(5, 2) NOT NULL DEFAULT '1.00',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_cli_memory_links_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_memory_link` (`src_memory_item_id`, `dst_memory_item_id`, `link_type`),
    KEY `idx_dst_link` (`dst_memory_item_id`, `link_type`),
    CONSTRAINT `fk_cli_memory_link_src` FOREIGN KEY (`src_memory_item_id`) REFERENCES `cli_memory_items` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_cli_memory_link_dst` FOREIGN KEY (`dst_memory_item_id`) REFERENCES `cli_memory_items` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `cli_memory_links` WRITE;
UNLOCK TABLES;

-- Table structure for table `cli_memory_sync_state`
DROP TABLE IF EXISTS `cli_memory_sync_state`;

CREATE TABLE `cli_memory_sync_state` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `workspace_id` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `caller_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `sync_scope` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'global',
    `last_ack_sequence` bigint unsigned NOT NULL DEFAULT '0',
    `last_ack_interaction_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `last_sync_at` timestamp NULL DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'idle',
    `error_message` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cli_memory_sync_state_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_workspace_caller_scope` (`workspace_id`, `caller_id`, `sync_scope`),
    KEY `idx_status_updated` (`status`, `updated_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `cli_memory_sync_state` WRITE;
UNLOCK TABLES;

-- Table structure for table `cli_memory_cache`
DROP TABLE IF EXISTS `cli_memory_cache`;

CREATE TABLE `cli_memory_cache` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int DEFAULT NULL,
    `workspace_id` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `cache_type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `cache_key` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `payload_json` json NOT NULL,
    `success_count` int NOT NULL DEFAULT '0',
    `fail_count` int NOT NULL DEFAULT '0',
    `source_url` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `target_label` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` bigint unsigned NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cli_memory_cache_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_cli_memory_cache_user_entry` (`user_id`, `workspace_id`, `cache_type`, `cache_key`),
    KEY `idx_cli_memory_cache_user_type` (`user_id`, `cache_type`, `updated_at`),
    KEY `idx_cli_memory_cache_version` (`version`),
    CONSTRAINT `fk_cli_memory_cache_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

LOCK TABLES `cli_memory_cache` WRITE;
UNLOCK TABLES;

-- Prod issue automation (migration 20260313190000, 20260313190100)
-- error_reports: server/client error reports, dedup/preprocess state
DROP TABLE IF EXISTS `error_reports`;
CREATE TABLE `error_reports` (
    `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `source` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `raw_message` mediumtext COLLATE utf8mb4_unicode_ci,
    `stack_trace` mediumtext COLLATE utf8mb4_unicode_ci,
    `stack_fingerprint` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `module_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `path_or_url` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `method` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` datetime DEFAULT NULL,
    `preprocessed_at` datetime DEFAULT NULL,
    `ticket_id` int DEFAULT NULL,
    `occurrence_count` int DEFAULT 1,
    `request_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
    `updated_at` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_error_reports_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_error_reports_fingerprint_created` (`stack_fingerprint`, `created_at`),
    KEY `idx_error_reports_source_created` (`source`, `created_at`),
    KEY `idx_error_reports_ticket` (`ticket_id`),
    KEY `idx_error_reports_preprocessed` (`preprocessed_at`),
    KEY `idx_error_reports_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `error_reports` WRITE;
UNLOCK TABLES;

DROP TABLE IF EXISTS `ticket_automation_module_watchers`;
CREATE TABLE `ticket_automation_module_watchers` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `module_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_ticket_automation_module_watchers_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_tamw_module_user` (`module_id`, `user_id`),
    KEY `idx_tamw_module` (`module_id`),
    CONSTRAINT `tamw_users_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `ticket_automation_module_watchers` WRITE;
UNLOCK TABLES;

DROP TABLE IF EXISTS `ticket_automation_skills`;
CREATE TABLE `ticket_automation_skills` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci,
    `sort_order` int NOT NULL DEFAULT 0,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_ticket_automation_skills_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_tas_sort` (`sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

LOCK TABLES `ticket_automation_skills` WRITE;
UNLOCK TABLES;

--
-- Table structure for table `qa_modules`
--
CREATE TABLE IF NOT EXISTS `qa_modules` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `parent_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `source_uid` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `module_no` int DEFAULT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `original_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `sort_order` int NOT NULL DEFAULT 0,
    `is_local` tinyint(1) NOT NULL DEFAULT 0,
    `is_deleted` tinyint(1) NOT NULL DEFAULT 0,
    `synced_version_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_qa_modules_product_line` (`product_line_id`),
    KEY `idx_qa_modules_parent` (`parent_id`),
    KEY `idx_qa_modules_source_uid` (`product_line_id`, `source_uid`),
    KEY `idx_qa_modules_pl_module_no` (`product_line_id`, `module_no`),
    CONSTRAINT `qa_modules_product_line_fk` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE,
    CONSTRAINT `qa_modules_parent_fk` FOREIGN KEY (`parent_id`) REFERENCES `qa_modules` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 20260329183000_create_approval_kernel_tables: unified approval kernel (P1)
CREATE TABLE IF NOT EXISTS `approval_instances` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `domain_type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `domain_id` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `applicant_user_id` int NOT NULL,
    `status` enum('RUNNING','APPROVED','REJECTED','CANCELLED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'RUNNING',
    `current_step_no` int unsigned NOT NULL DEFAULT '0',
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_approval_instances_domain` (`domain_type`,`domain_id`),
    KEY `idx_approval_instances_domain_status` (`domain_type`,`status`),
    KEY `idx_approval_instances_applicant` (`applicant_user_id`),
    CONSTRAINT `approval_instances_applicant_user_id_foreign` FOREIGN KEY (`applicant_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `approval_tasks` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `instance_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `step_no` int unsigned NOT NULL,
    `step_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `assignee_user_id` int DEFAULT NULL,
    `assignee_role` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` enum('PENDING','APPROVED','REJECTED','SKIPPED','WITHDRAWN') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
    `due_at` datetime DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_approval_tasks_instance` (`instance_id`),
    KEY `idx_approval_tasks_inbox` (`status`,`assignee_user_id`,`assignee_role`,`created_at`),
    CONSTRAINT `approval_tasks_instance_id_foreign` FOREIGN KEY (`instance_id`) REFERENCES `approval_instances` (`id`) ON DELETE CASCADE,
    CONSTRAINT `approval_tasks_assignee_user_id_foreign` FOREIGN KEY (`assignee_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `approval_task_actions` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `action_key` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `actor_user_id` int NOT NULL,
    `comment` text COLLATE utf8mb4_unicode_ci,
    `payload_json` json DEFAULT NULL,
    `idempotency_key` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_approval_task_actions_idempotent` (`task_id`,`idempotency_key`),
    KEY `idx_approval_task_actions_task_time` (`task_id`,`created_at`),
    CONSTRAINT `approval_task_actions_task_id_foreign` FOREIGN KEY (`task_id`) REFERENCES `approval_tasks` (`id`) ON DELETE CASCADE,
    CONSTRAINT `approval_task_actions_actor_user_id_foreign` FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `approval_domain_bindings` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `domain_type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `domain_status_pending` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `domain_status_approved` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `domain_status_rejected` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `finalize_hook` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_approval_domain_bindings_type` (`domain_type`),
    KEY `idx_approval_domain_bindings_tenant_id` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------
-- BPM (Business Process Management) Schema
-- Migration 20260524000000_create_bpm_schema
-- -----------------------------------------------------------

-- Table structure for table `bpm_definitions`
CREATE TABLE IF NOT EXISTS `bpm_definitions` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'UUID',
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Tenant scope',
    `flow_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Unique flow identifier (e.g., leave, expense)',
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Display name',
    `description` text COLLATE utf8mb4_unicode_ci COMMENT 'Flow description',
    `graph_json` json NOT NULL COMMENT 'BPM graph: { nodes: [...], edges: [...] }',
    `metadata` json DEFAULT NULL COMMENT 'Additional metadata',
    `is_template` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'Whether this is a reusable template',
    `created_by_user_id` int DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_bpm_definitions_tenant_flow_key` (`tenant_id`, `flow_key`),
    KEY `idx_bpm_definitions_tenant_template` (`tenant_id`, `is_template`),
    CONSTRAINT `bpm_definitions_created_by_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table structure for table `bpm_definition_versions`
CREATE TABLE IF NOT EXISTS `bpm_definition_versions` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'UUID',
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `definition_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `version` int NOT NULL COMMENT 'Monotonic version number',
    `graph_json` json NOT NULL COMMENT 'Immutable snapshot of graph at this version',
    `validation_result` json DEFAULT NULL COMMENT 'Validation errors/warnings at publish time',
    `status` enum('DRAFT','PUBLISHED','DEPRECATED','ARCHIVED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'DRAFT' COMMENT 'Version lifecycle status',
    `is_active` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'Whether this is the currently active version',
    `published_by_user_id` int DEFAULT NULL,
    `published_at` datetime DEFAULT NULL,
    `deprecated_at` datetime DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_bpm_def_versions_def_version` (`definition_id`, `version`),
    KEY `idx_bpm_def_versions_active` (`tenant_id`, `definition_id`, `is_active`),
    KEY `idx_bpm_def_versions_status` (`tenant_id`, `status`),
    CONSTRAINT `bpm_def_versions_definition_fk` FOREIGN KEY (`definition_id`) REFERENCES `bpm_definitions` (`id`) ON DELETE CASCADE,
    CONSTRAINT `bpm_def_versions_published_by_fk` FOREIGN KEY (`published_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table structure for table `bpm_instance_tokens`
CREATE TABLE IF NOT EXISTS `bpm_instance_tokens` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'UUID',
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `instance_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'approval_instances.id',
    `node_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Current node ID in the graph',
    `parent_token_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Parent token for nested/parallel flows',
    `state` enum('ACTIVE','WAITING','CONSUMED','TERMINATED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ACTIVE',
    `context` json DEFAULT NULL COMMENT 'Token-specific execution context',
    `entered_at` datetime DEFAULT CURRENT_TIMESTAMP COMMENT 'When token entered this node',
    `exited_at` datetime DEFAULT NULL COMMENT 'When token left this node',
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_bpm_tokens_instance_state` (`instance_id`, `state`),
    KEY `idx_bpm_tokens_tenant_node` (`tenant_id`, `node_id`),
    CONSTRAINT `bpm_tokens_instance_fk` FOREIGN KEY (`instance_id`) REFERENCES `approval_instances` (`id`) ON DELETE CASCADE,
    CONSTRAINT `bpm_tokens_parent_fk` FOREIGN KEY (`parent_token_id`) REFERENCES `bpm_instance_tokens` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table structure for table `bpm_instance_events`
CREATE TABLE IF NOT EXISTS `bpm_instance_events` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'UUID',
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `instance_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `token_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Associated token if applicable',
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Associated task if applicable',
    `event_type` enum('INSTANCE_CREATED','INSTANCE_STARTED','INSTANCE_COMPLETED','INSTANCE_CANCELLED','INSTANCE_SUSPENDED','INSTANCE_RESUMED','TOKEN_CREATED','TOKEN_MOVED','TOKEN_CONSUMED','TOKEN_TERMINATED','TASK_CREATED','TASK_ASSIGNED','TASK_DELEGATED','TASK_COMPLETED','TASK_REJECTED','TASK_SKIPPED','TASK_EXPIRED','GATEWAY_EVALUATED','TIMER_SCHEDULED','TIMER_FIRED','ESCALATION_TRIGGERED','CONDITION_EVALUATED','ERROR_OCCURRED') COLLATE utf8mb4_unicode_ci NOT NULL,
    `from_node_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `to_node_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `actor_user_id` int DEFAULT NULL,
    `payload` json DEFAULT NULL COMMENT 'Event-specific data',
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_bpm_events_instance_time` (`instance_id`, `created_at`),
    KEY `idx_bpm_events_tenant_type` (`tenant_id`, `event_type`, `created_at`),
    KEY `idx_bpm_events_task` (`task_id`),
    CONSTRAINT `bpm_events_instance_fk` FOREIGN KEY (`instance_id`) REFERENCES `approval_instances` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table structure for table `bpm_timers`
CREATE TABLE IF NOT EXISTS `bpm_timers` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'UUID',
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `instance_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `token_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `node_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Node that owns this timer',
    `timer_type` enum('DURATION','DATE','CYCLE','SLA','ESCALATION') COLLATE utf8mb4_unicode_ci NOT NULL,
    `due_at` datetime NOT NULL COMMENT 'When timer should fire',
    `cycle_count` int NOT NULL DEFAULT '0' COMMENT 'Current cycle iteration for repeating timers',
    `max_cycles` int DEFAULT NULL COMMENT 'Max cycles for repeating timers',
    `status` enum('PENDING','FIRED','CANCELLED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
    `action_config` json DEFAULT NULL COMMENT 'What to do when timer fires',
    `fired_at` datetime DEFAULT NULL,
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_bpm_timers_pending_due` (`status`, `due_at`),
    KEY `idx_bpm_timers_tenant_instance` (`tenant_id`, `instance_id`),
    CONSTRAINT `bpm_timers_instance_fk` FOREIGN KEY (`instance_id`) REFERENCES `approval_instances` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add definition_version_id and graph_context to approval_instances
-- ALTER TABLE `approval_instances` ADD COLUMN `definition_version_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `current_step_no`;
-- ALTER TABLE `approval_instances` ADD COLUMN `graph_context` json DEFAULT NULL AFTER `definition_version_id`;
-- ALTER TABLE `approval_instances` ADD KEY `idx_approval_instances_def_version` (`definition_version_id`);

-- Migration 20260327101000_add_manual_adjustment_to_leave_entitlements (requires leave_entitlements from 20260327100000)
-- ALTER TABLE `leave_entitlements` ADD COLUMN `manual_adjustment_amount` DECIMAL(8,2) NOT NULL DEFAULT 0 AFTER `frozen_amount`;

-- -----------------------------------------------------------
-- Feishu Automation Push tables (PRD 055/056/057)
-- -----------------------------------------------------------

-- Table structure for table `work_calendar_exceptions`
DROP TABLE IF EXISTS `work_calendar_exceptions`;

CREATE TABLE `work_calendar_exceptions` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

                                            `calendar_date` date NOT NULL,
                                            `is_workday` tinyint(1) NOT NULL DEFAULT '0',
                                            `label` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
                                            `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_work_calendar_exceptions_tenant_id` (`tenant_id`),
                                            PRIMARY KEY (`calendar_date`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `project_feishu_groups`
DROP TABLE IF EXISTS `project_feishu_groups`;

CREATE TABLE `project_feishu_groups` (
                                         `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

                                         `project_id` int NOT NULL,
                                         `feishu_group_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
                                         `group_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
                                         `group_url` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
                                         `automation_enabled` tinyint(1) NOT NULL DEFAULT '1',
                                         `created_by` int DEFAULT NULL,
                                         `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
                                         `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_project_feishu_groups_tenant_id` (`tenant_id`),
                                         PRIMARY KEY (`id`),
                                         UNIQUE KEY `uk_project_feishu_groups_project` (`project_id`),
                                         KEY `idx_project_feishu_group_id` (`feishu_group_id`),
                                         KEY `idx_project_feishu_created_by` (`created_by`),
                                         CONSTRAINT `project_feishu_groups_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `sales_project` (`id`) ON DELETE CASCADE,
                                         CONSTRAINT `project_feishu_groups_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `iteration_feishu_groups`
DROP TABLE IF EXISTS `iteration_feishu_groups`;

CREATE TABLE `iteration_feishu_groups` (
                                           `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

                                           `iteration_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
                                           `feishu_group_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
                                           `group_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
                                           `group_url` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
                                           `automation_enabled` tinyint(1) NOT NULL DEFAULT '1',
                                           `created_by` int DEFAULT NULL,
                                           `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
                                           `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_iteration_feishu_groups_tenant_id` (`tenant_id`),
                                           PRIMARY KEY (`id`),
                                           UNIQUE KEY `uk_iteration_feishu_groups_iteration` (`iteration_id`),
                                           KEY `idx_iteration_feishu_group_id` (`feishu_group_id`),
                                           KEY `idx_iteration_feishu_created_by` (`created_by`),
                                           CONSTRAINT `iteration_feishu_groups_ibfk_1` FOREIGN KEY (`iteration_id`) REFERENCES `product_iterations` (`id`) ON DELETE CASCADE,
                                           CONSTRAINT `iteration_feishu_groups_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Table structure for table `feishu_automation_push_state`
DROP TABLE IF EXISTS `feishu_automation_push_state`;

CREATE TABLE `feishu_automation_push_state` (
                                                `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

                                                `entity_type` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
                                                `entity_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
                                                `push_kind` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
                                                `last_pushed_at` datetime DEFAULT NULL,
                                                `last_push_slot_key` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
                                                `metadata` json DEFAULT NULL,
                                                `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
                                                `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_feishu_automation_push_state_tenant_id` (`tenant_id`),
                                                PRIMARY KEY (`id`),
                                                UNIQUE KEY `uk_push_state_entity_kind` (`entity_type`, `entity_id`, `push_kind`),
                                                KEY `idx_push_state_entity` (`entity_type`, `entity_id`),
                                                KEY `idx_push_state_kind` (`push_kind`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Capacity assessment (数影容量评估) — see migrations/20260402150000_create_capacity_assessment_tables.js
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `cap_config_versions`;
CREATE TABLE `cap_config_versions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `version_no` int NOT NULL,
  `snapshot` json DEFAULT NULL,
  `summary` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_cap_config_versions_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  KEY `cap_config_versions_version_no_index` (`version_no`),
  CONSTRAINT `cap_config_versions_created_by_foreign` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `cap_saved_assessments`;
CREATE TABLE `cap_saved_assessments` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `customer_id` int NOT NULL,
  `remark` varchar(2048) COLLATE utf8mb4_unicode_ci NOT NULL,
  `template_code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `evaluate_input` json NOT NULL,
  `evaluate_result` json NOT NULL,
  `created_by` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cap_saved_assessments_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  KEY `idx_cap_saved_assessments_customer_id` (`customer_id`),
  KEY `idx_cap_saved_assessments_created_at` (`created_at`),
  CONSTRAINT `cap_saved_assessments_customer_id_foreign` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`),
  CONSTRAINT `cap_saved_assessments_created_by_foreign` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `cap_calculation_rules`;
DROP TABLE IF EXISTS `cap_evaluation_templates`;
DROP TABLE IF EXISTS `cap_condition_branches`;
DROP TABLE IF EXISTS `cap_app_services`;
DROP TABLE IF EXISTS `cap_component_types`;
DROP TABLE IF EXISTS `cap_resource_specs`;

CREATE TABLE `cap_resource_specs` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cpu_cores` decimal(10,2) DEFAULT NULL,
  `memory_gb` decimal(10,2) DEFAULT NULL,
  `storage_gb` decimal(12,2) DEFAULT NULL,
  `is_default` tinyint(1) NOT NULL DEFAULT '0',
  `description` text COLLATE utf8mb4_unicode_ci,
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cap_resource_specs_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  UNIQUE KEY `cap_resource_specs_code_unique` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `cap_resource_specs`
  (`code`, `name`, `cpu_cores`, `memory_gb`, `storage_gb`, `is_default`, `description`, `is_enabled`, `created_at`, `updated_at`)
VALUES
  ('ecs_4c8g', 'ECS 4C8G（示例）', 4.00, 8.00, 100.00, 0, 'PRD §4.3.1 最小步长示例', 1, NOW(), NOW()),
  ('ecs_16c32g', 'ECS 16C32G（示例）', 16.00, 32.00, 500.00, 0, 'PRD §4.3.2 私有化应用服务器档示例', 1, NOW(), NOW()),
  ('ecs_private_middleware', '私有化中间件共享机（示例）', 16.00, 32.00, 500.00, 0, 'PRD §4.4 选项 B 共享规格示例', 1, NOW(), NOW());

CREATE TABLE `cap_app_services` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `code` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
  `display_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_required` tinyint(1) NOT NULL DEFAULT '1',
  `allow_colocation` tinyint(1) NOT NULL DEFAULT '0',
  `max_instances_per_host` int NOT NULL DEFAULT '2',
  `base_cpu` decimal(10,2) DEFAULT NULL,
  `base_memory` decimal(10,2) DEFAULT NULL,
  `base_storage` decimal(12,2) DEFAULT NULL,
  `step_cpu` decimal(10,2) DEFAULT NULL,
  `step_memory` decimal(10,2) DEFAULT NULL,
  `step_storage` decimal(12,2) DEFAULT NULL,
  `step_per_users` int NOT NULL DEFAULT '1000',
  `instance_increment_per_step` decimal(10,4) NOT NULL DEFAULT '0.0000',
  `round_up` tinyint(1) NOT NULL DEFAULT '1',
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `extra_config` json DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cap_app_services_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  UNIQUE KEY `cap_app_services_code_unique` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `cap_component_types` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `calc_mode` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
  `min_cpu` decimal(10,2) DEFAULT NULL,
  `min_memory` decimal(10,2) DEFAULT NULL,
  `min_storage` decimal(12,2) DEFAULT NULL,
  `min_count` decimal(10,2) DEFAULT NULL,
  `step_cpu` decimal(10,2) DEFAULT NULL,
  `step_memory` decimal(10,2) DEFAULT NULL,
  `step_storage` decimal(12,2) DEFAULT NULL,
  `step_count` decimal(10,2) DEFAULT NULL,
  `step_per_users` int DEFAULT NULL,
  `round_up` tinyint(1) NOT NULL DEFAULT '1',
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `extra_config` json DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cap_component_types_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  UNIQUE KEY `cap_component_types_code_unique` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `cap_condition_branches` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `options` json NOT NULL,
  `default_option_key` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_required` tinyint(1) NOT NULL DEFAULT '1',
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cap_condition_branches_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  UNIQUE KEY `cap_condition_branches_code_unique` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `cap_condition_branches`
  (`code`, `name`, `options`, `default_option_key`, `is_required`, `is_enabled`, `created_at`, `updated_at`)
VALUES
  (
    'deploy_mode',
    '部署形态（预置）',
    JSON_ARRAY(
      JSON_OBJECT('key', 'public_cloud', 'label', '公有云', 'description', '托管或公有云交付，资源按平台标准基线评估。'),
      JSON_OBJECT('key', 'private_cloud', 'label', '私有化', 'description', '客户机房或专有云，常需追加本地组件与网络规则。'),
      JSON_OBJECT('key', 'hybrid', 'label', '混合云', 'description', '多环境并存，容量按主力部署形态拆分。')
    ),
    NULL,
    1,
    1,
    NOW(),
    NOW()
  ),
  (
    'capacity_tier',
    '容量档位（预置）',
    JSON_ARRAY(
      JSON_OBJECT('key', 'standard', 'label', '标准', 'description', '常规业务负载，按默认阶梯计算。'),
      JSON_OBJECT('key', 'high_availability', 'label', '高可用', 'description', '双活/多副本等，可在规则中追加冗余组件。'),
      JSON_OBJECT('key', 'critical', 'label', '关键业务', 'description', '强 SLA，可结合资源池与规则单独上调。')
    ),
    NULL,
    1,
    1,
    NOW(),
    NOW()
  ),
  (
    'middleware_mode',
    '中间件部署方式（预置）',
    JSON_ARRAY(
      JSON_OBJECT('key', 'alicloud_hosted', 'label', '阿里云托管', 'description', 'PRD §4.4 选项 A：托管 MySQL/Redis 等'),
      JSON_OBJECT('key', 'private_only', 'label', '纯私有化', 'description', 'PRD §4.4 选项 B：自建中间件')
    ),
    NULL,
    1,
    1,
    NOW(),
    NOW()
  ),
  (
    'file_module',
    '文件与对象存储（预置）',
    JSON_ARRAY(
      JSON_OBJECT('key', 'imm_oss', 'label', '阿里云 IMM + OSS', 'description', 'PRD §4.5：按量计费为主'),
      JSON_OBJECT('key', 'onlyoffice', 'label', 'OnlyOffice', 'description', 'PRD §4.5：初始 4C8G100G，按人阶梯'),
      JSON_OBJECT('key', 'minio', 'label', 'MinIO', 'description', 'PRD §4.5：私有化对象存储')
    ),
    NULL,
    1,
    1,
    NOW(),
    NOW()
  );

CREATE TABLE `cap_calculation_rules` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `condition_branch_id` bigint unsigned NOT NULL,
  `branch_option_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `included_app_service_ids` json DEFAULT NULL,
  `included_component_ids` json DEFAULT NULL,
  `overrides` json DEFAULT NULL,
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cap_calculation_rules_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  KEY `idx_cap_calc_rules_branch` (`condition_branch_id`,`branch_option_key`),
  CONSTRAINT `cap_calculation_rules_condition_branch_id_foreign` FOREIGN KEY (`condition_branch_id`) REFERENCES `cap_condition_branches` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `cap_evaluation_templates` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

  `code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `condition_order` json NOT NULL,
  `default_app_service_ids` json DEFAULT NULL,
  `default_component_ids` json DEFAULT NULL,
  `is_default` tinyint(1) NOT NULL DEFAULT '0',
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_cap_evaluation_templates_tenant_id` (`tenant_id`),
  PRIMARY KEY (`id`),
  UNIQUE KEY `cap_evaluation_templates_code_unique` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `cap_evaluation_templates`
  (`code`, `name`, `description`, `condition_order`, `default_app_service_ids`, `default_component_ids`, `is_default`, `is_enabled`, `created_at`, `updated_at`)
VALUES
  ('private_standard', '私有化部署标准模板', '初始种子：后续由配置管理与规则引擎扩展（PRD §4）。', JSON_ARRAY(), JSON_ARRAY(), JSON_ARRAY(), 1, 1, NOW(), NOW());

INSERT INTO `cap_app_services`
  (`code`, `display_name`, `category`, `is_required`, `allow_colocation`, `max_instances_per_host`,
   `base_cpu`, `base_memory`, `base_storage`, `step_per_users`, `instance_increment_per_step`, `round_up`, `is_enabled`, `created_at`, `updated_at`)
VALUES
  ('api_gateway', 'API 网关（预置）', 'gateway', 1, 0, 2, 2.00, 4.00, 50.00, 1000, 0.0000, 1, 1, NOW(), NOW()),
  ('biz_worker', '业务 Worker（预置）', 'application', 1, 1, 4, 4.00, 8.00, 100.00, 1000, 0.0000, 1, 1, NOW(), NOW()),
  ('dsphere_gateway', 'dsphere-gateway（PRD §4.3.1）', 'gateway', 1, 0, 2, 4.00, 8.00, 100.00, 1000, 0.2000, 1, 1, NOW(), NOW()),
  ('ds_pangu_work', 'ds-pangu-work（PRD §4.3.1）', 'application', 1, 0, 2, 4.00, 8.00, 100.00, 1000, 1.0000, 1, 1, NOW(), NOW()),
  ('ds_pangu_auth', 'ds-pangu-auth（PRD §4.3.1）', 'application', 1, 0, 2, 4.00, 8.00, 100.00, 1000, 1.0000, 1, 1, NOW(), NOW()),
  ('ds_pangu_bizlog', 'ds-pangu-bizlog（PRD §4.3.1）', 'application', 1, 1, 2, 4.00, 8.00, 100.00, 1000, 0.5000, 1, 1, NOW(), NOW()),
  ('ds_pangu_dump', 'ds-pangu-dump（PRD §4.3.1）', 'application', 1, 1, 2, 4.00, 8.00, 100.00, 1000, 0.1000, 1, 1, NOW(), NOW()),
  ('ds_pangu_sell', 'ds-pangu-sell（PRD §4.3.1）', 'application', 1, 1, 2, 4.00, 8.00, 100.00, 1000, 0.0000, 1, 1, NOW(), NOW()),
  ('ds_pangu_operation', 'ds-pangu-operation（PRD §4.3.1）', 'application', 1, 1, 2, 4.00, 8.00, 100.00, 1000, 0.0000, 1, 1, NOW(), NOW()),
  ('ds_pangu_sensitive', 'ds-pangu-sensitive（PRD §4.3.1）', 'application', 1, 1, 2, 4.00, 8.00, 100.00, 1000, 0.5000, 1, 1, NOW(), NOW()),
  ('ds_pangu_console', 'ds-pangu-console（PRD §4.3.1）', 'application', 1, 0, 2, 4.00, 8.00, 100.00, 1000, 0.0000, 1, 1, NOW(), NOW());

INSERT INTO `cap_component_types`
  (`code`, `name`, `category`, `calc_mode`, `min_cpu`, `min_memory`, `min_storage`, `round_up`, `is_enabled`, `step_per_users`, `extra_config`, `created_at`, `updated_at`)
VALUES
  ('nginx', 'Nginx', 'network', 'step', 4.00, 8.00, 100.00, 1, 1, NULL, JSON_OBJECT('nginxLadder', JSON_OBJECT('thresholdUsers', 8000, 'stepUsers', 4000)), NOW(), NOW()),
  ('redis', 'Redis（PRD §4.4.1 托管·内存阶梯）', 'cache', 'step', NULL, 1.00, NULL, 1, 1, 4000, JSON_OBJECT('prd', JSON_OBJECT('section', '4.4.1', 'memoryGbBase', 1, 'memoryGbPerStep', 2, 'rwSplit', true, 'stepUsers', 4000)), NOW(), NOW()),
  ('mysql', 'MySQL（PRD §4.4.1 托管）', 'database', 'step', 4.00, 8.00, NULL, 1, 1, 4000, JSON_OBJECT('prd', JSON_OBJECT('section', '4.4.1', 'stepCpu', 4, 'stepMemoryGb', 8, 'stepUsers', 4000)), NOW(), NOW()),
  ('tunnel', '安全网关 TUNNEL（预置）', 'security', 'step', 2.00, 4.00, 50.00, 1, 1, 2000, NULL, NOW(), NOW()),
  ('minio', 'MinIO（预置·按量）', 'storage', 'payg', 8.00, 16.00, 1000.00, 1, 1, NULL, NULL, NOW(), NOW()),
  ('rocketmq', 'RocketMQ（PRD §4.4.1·按量）', 'messaging', 'payg', NULL, NULL, NULL, 1, 1, NULL, NULL, NOW(), NOW()),
  ('imm', '阿里云 IMM（PRD §4.4.1·按量）', 'media', 'payg', NULL, NULL, NULL, 1, 1, NULL, NULL, NOW(), NOW()),
  ('selectdb', 'SelectDB（PRD §4.4.1）', 'database', 'step', 8.00, 16.00, NULL, 1, 1, 4000, JSON_OBJECT('prd', JSON_OBJECT('section', '4.4.1', 'note', '后续支持', 'stepCpuPerStep', 8, 'stepUsers', 4000)), NOW(), NOW()),
  ('sls', '阿里云 SLS（PRD §4.4.1·按量）', 'logging', 'payg', NULL, NULL, NULL, 1, 1, NULL, NULL, NOW(), NOW());

INSERT INTO `cap_calculation_rules`
  (`name`, `condition_branch_id`, `branch_option_key`, `included_app_service_ids`, `included_component_ids`, `is_enabled`, `created_at`, `updated_at`)
SELECT
  'PRD 示例：私有化时合并网关与数据库组件',
  `id`,
  'private_cloud',
  JSON_ARRAY((SELECT `id` FROM `cap_app_services` WHERE `code` = 'api_gateway' LIMIT 1)),
  JSON_ARRAY(
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'redis' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'mysql' LIMIT 1)
  ),
  1,
  NOW(),
  NOW()
FROM `cap_condition_branches`
WHERE `code` = 'deploy_mode'
LIMIT 1;

INSERT INTO `cap_calculation_rules`
  (`name`, `condition_branch_id`, `branch_option_key`, `included_app_service_ids`, `included_component_ids`, `is_enabled`, `created_at`, `updated_at`)
SELECT
  'PRD §4.4.1：阿里云托管中间件（全量组件）',
  `id`,
  'alicloud_hosted',
  JSON_ARRAY(),
  JSON_ARRAY(
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'mysql' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'redis' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'rocketmq' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'imm' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'selectdb' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'sls' LIMIT 1)
  ),
  1,
  NOW(),
  NOW()
FROM `cap_condition_branches`
WHERE `code` = 'middleware_mode'
LIMIT 1;

INSERT INTO `cap_calculation_rules`
  (`name`, `condition_branch_id`, `branch_option_key`, `included_app_service_ids`, `included_component_ids`, `is_enabled`, `created_at`, `updated_at`)
SELECT
  'PRD §4.4.2：纯私有化中间件（自建栈）',
  `id`,
  'private_only',
  JSON_ARRAY(),
  JSON_ARRAY(
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'mysql' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'redis' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'rocketmq' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'minio' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'tunnel' LIMIT 1)
  ),
  1,
  NOW(),
  NOW()
FROM `cap_condition_branches`
WHERE `code` = 'middleware_mode'
LIMIT 1;

INSERT INTO `cap_calculation_rules`
  (`name`, `condition_branch_id`, `branch_option_key`, `included_app_service_ids`, `included_component_ids`, `is_enabled`, `created_at`, `updated_at`)
SELECT
  'PRD §4.5：文件模块 IMM+OSS',
  `id`,
  'imm_oss',
  JSON_ARRAY(),
  JSON_ARRAY(
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'imm' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'sls' LIMIT 1)
  ),
  1,
  NOW(),
  NOW()
FROM `cap_condition_branches`
WHERE `code` = 'file_module'
LIMIT 1;

INSERT INTO `cap_calculation_rules`
  (`name`, `condition_branch_id`, `branch_option_key`, `included_app_service_ids`, `included_component_ids`, `is_enabled`, `created_at`, `updated_at`)
SELECT
  'PRD §4.5：文件模块 MinIO',
  `id`,
  'minio',
  JSON_ARRAY(),
  JSON_ARRAY((SELECT `id` FROM `cap_component_types` WHERE `code` = 'minio' LIMIT 1)),
  1,
  NOW(),
  NOW()
FROM `cap_condition_branches`
WHERE `code` = 'file_module'
LIMIT 1;

INSERT INTO `cap_evaluation_templates`
  (`code`, `name`, `description`, `condition_order`, `default_app_service_ids`, `default_component_ids`, `is_default`, `is_enabled`, `created_at`, `updated_at`)
SELECT
  'prd_demo_full',
  'PRD 全流程示例（预置）',
  '预置：deploy_mode / capacity_tier / middleware_mode / file_module 四题顺序；默认含 API 网关、dsphere-gateway、Nginx、Redis；计算规则见「PRD 示例：私有化时合并网关与数据库组件」。评估时请选满四项条件。',
  JSON_ARRAY('deploy_mode', 'capacity_tier', 'middleware_mode', 'file_module'),
  JSON_ARRAY(
    (SELECT `id` FROM `cap_app_services` WHERE `code` = 'api_gateway' LIMIT 1),
    (SELECT `id` FROM `cap_app_services` WHERE `code` = 'dsphere_gateway' LIMIT 1)
  ),
  JSON_ARRAY(
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'nginx' LIMIT 1),
    (SELECT `id` FROM `cap_component_types` WHERE `code` = 'redis' LIMIT 1)
  ),
  0,
  1,
  NOW(),
  NOW()
FROM DUAL;

-- -------------------------------------------------------------------
-- Table: user_recent_items (Stream 1b: universal search recent items)
-- -------------------------------------------------------------------
CREATE TABLE `user_recent_items` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `entity_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `entity_id` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `url` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `visited_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_user_recent_items_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_recent_user_entity` (`user_id`, `entity_type`, `entity_id`),
    KEY `idx_recent_user_visited` (`user_id`, `visited_at`),
    CONSTRAINT `user_recent_items_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- -------------------------------------------------------------------
-- Table: saved_views (Stream 3b: generic saved filter views)
-- -------------------------------------------------------------------
CREATE TABLE `saved_views` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `page_key` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `label` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `filter_snapshot` json NOT NULL,
    `is_default` tinyint(1) NOT NULL DEFAULT '0',
    `position` int NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_saved_views_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_saved_views_user_page` (`user_id`, `page_key`),
    CONSTRAINT `saved_views_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ===================================================================
-- Multi-Tenant Foundation Tables (migrations 20260418100000-100700)
-- ===================================================================

-- -------------------------------------------------------------------
-- Table: tenant_plans — SaaS subscription tier definitions
-- -------------------------------------------------------------------
LOCK TABLES `tenant_plans` WRITE;
CREATE TABLE `tenant_plans` (
    `id` int NOT NULL AUTO_INCREMENT,
    `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'free | starter | pro | enterprise',
    `price_monthly` decimal(10,2) NOT NULL DEFAULT '0.00',
    `price_yearly` decimal(10,2) NOT NULL DEFAULT '0.00',
    `max_members` int DEFAULT NULL COMMENT 'Informational member cap; NULL = unlimited display',
    `unit_price_monthly` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT 'Per-seat monthly price',
    `unit_price_yearly` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT 'Per-seat yearly price',
    `storage_unit_price_monthly` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT 'CNY per GB per month for metered storage',
    `storage_unit_price_yearly` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT 'CNY per GB per year when billing_cycle is yearly',
    `yearly_discount_rate` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT 'Yearly billing discount rate percentage (0-100)',
    `description` text COLLATE utf8mb4_unicode_ci,
    `is_public` tinyint(1) NOT NULL DEFAULT '1',
    `trial_period_days` int DEFAULT NULL COMMENT 'Days of trial for new subscriptions; null/0 = no trial window',
    `trial_features_description` text COLLATE utf8mb4_unicode_ci COMMENT 'Marketing copy for trial/advanced features (subscription UI)',
    `included_storage_gb` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT 'GB included with plan; total quota adds purchased pool (seats × storage_per_seat_gb)',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_tenant_plans_name` (`name`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: tenants — top-level SaaS tenant entity
-- key_shard_1: first of two DB shards for per-tenant AES-256 key.
-- The actual key = key_shard_1 XOR tenant_key_shards.key_shard_2 XOR KEY_SHARD_PEPPER (env).
-- -------------------------------------------------------------------
LOCK TABLES `tenants` WRITE;
CREATE TABLE `tenants` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'UUID',
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `slug` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Subdomain: slug.dsphere.com',
    `status` enum('active','suspended','trial','cancelled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'trial',
    `custom_domain` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `plan_id` int DEFAULT NULL,
    `key_shard_1` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Hex-encoded 32-byte AES key shard 1',
    `key_rotation_version` tinyint NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_tenants_slug` (`slug`),
    UNIQUE KEY `uq_tenants_custom_domain` (`custom_domain`),
    KEY `idx_tenants_status` (`status`),
    KEY `idx_tenants_plan_id` (`plan_id`),
    CONSTRAINT `fk_tenants_plan_id` FOREIGN KEY (`plan_id`) REFERENCES `tenant_plans` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: user_starred_entities (ticket / RD task stars, tenant-scoped; requires `tenants` + `users`)
-- -------------------------------------------------------------------
CREATE TABLE `user_starred_entities` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `entity_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `entity_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_user_starred_entities_t_user_type_entity` (`tenant_id`, `user_id`, `entity_type`, `entity_id`),
    KEY `idx_user_starred_tenant_id` (`tenant_id`),
    KEY `idx_user_starred_tenant_user_type` (`tenant_id`, `user_id`, `entity_type`),
    KEY `idx_user_starred_entity` (`entity_type`, `entity_id`),
    CONSTRAINT `user_starred_entities_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `user_starred_entities_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- -------------------------------------------------------------------
-- Table: tenant_key_shards — second AES key shard, stored separately
-- so both shards never appear in the same query result set.
-- -------------------------------------------------------------------
LOCK TABLES `tenant_key_shards` WRITE;
CREATE TABLE `tenant_key_shards` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `rotation_version` tinyint NOT NULL DEFAULT '0',
    `key_shard_2` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Hex-encoded 32-byte AES key shard 2',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_tenant_key_shards_tenant_version` (`tenant_id`, `rotation_version`),
    CONSTRAINT `fk_tenant_key_shards_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: tenant_subscriptions — billing subscription per tenant
-- -------------------------------------------------------------------
LOCK TABLES `tenant_subscriptions` WRITE;
CREATE TABLE `tenant_subscriptions` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'UUID',
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `plan_id` int NOT NULL,
    `status` enum('active','past_due','cancelled','trial') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'trial',
    `billing_cycle` enum('monthly','yearly') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'monthly',
    `seat_count` int NOT NULL DEFAULT '1' COMMENT 'Number of billed seats',
    `storage_per_seat_gb` decimal(10, 2) NOT NULL DEFAULT '0.00' COMMENT 'GB per billed seat; billable storage is max(usage, seats × this) when > 0',
    `trial_ends_at` datetime DEFAULT NULL,
    `current_period_start` datetime DEFAULT NULL,
    `current_period_end` datetime DEFAULT NULL,
    `external_billing_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Stripe subscription ID',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_tenant_subscriptions_tenant_id` (`tenant_id`),
    KEY `idx_tenant_subscriptions_status` (`status`),
    KEY `idx_tenant_subscriptions_plan_id` (`plan_id`),
    CONSTRAINT `fk_tenant_subscriptions_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_tenant_subscriptions_plan_id` FOREIGN KEY (`plan_id`) REFERENCES `tenant_plans` (`id`) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: subscription_payment_history — tenant payment records
-- -------------------------------------------------------------------
LOCK TABLES `subscription_payment_history` WRITE;
CREATE TABLE `subscription_payment_history` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `subscription_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `plan_id` int DEFAULT NULL,
    `billing_cycle` enum('monthly','yearly') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'monthly',
    `seat_count` int NOT NULL DEFAULT '1',
    `storage_per_seat_gb` decimal(10,2) NOT NULL DEFAULT '0.00',
    `unit_price_monthly` decimal(10,2) NOT NULL DEFAULT '0.00',
    `unit_price_yearly` decimal(10,2) NOT NULL DEFAULT '0.00',
    `yearly_discount_rate` decimal(5,2) NOT NULL DEFAULT '0.00',
    `credit_recharge_millions` decimal(12,4) DEFAULT NULL COMMENT 'AI credits purchased in millions, bundled in subscription Alipay payment',
    `total_amount` decimal(12,2) NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CNY',
    `status` enum('pending','paid','failed','refunded') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'paid',
    `out_trade_no` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Alipay outTradeNo for pending/paid records',
    `change_type` enum('initial','renew','add_seats','add_storage','add_capacity','upgrade','downgrade','internal_adjustment') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'initial',
    `previous_seat_count` int DEFAULT NULL,
    `previous_storage_per_seat_gb` decimal(10,4) DEFAULT NULL,
    `previous_plan_id` int unsigned DEFAULT NULL,
    `proration_ratio` decimal(5,4) DEFAULT NULL,
    `proration_amount` decimal(12,2) DEFAULT NULL,
    `paid_at` datetime DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_sub_payment_tenant_id` (`tenant_id`),
    KEY `idx_sub_payment_subscription_id` (`subscription_id`),
    KEY `idx_sub_payment_status` (`status`),
    KEY `idx_sub_payment_out_trade_no` (`out_trade_no`),
    CONSTRAINT `fk_sub_payment_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: subscription_invoice_requests — tenant-initiated invoice requests
-- -------------------------------------------------------------------
LOCK TABLES `subscription_invoice_requests` WRITE;
CREATE TABLE `subscription_invoice_requests` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `subscription_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'tenant_subscriptions.id at request time',
    `purchase_id` int DEFAULT NULL COMMENT 'Linked payment history record',
    `wallet_topup_order_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Linked wallet top-up when invoicing a credit recharge',
    `invoice_title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Company/individual name for invoice header',
    `tax_number` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Tax registration number',
    `amount_snapshot` decimal(12,2) NOT NULL COMMENT 'Total amount at time of request; immutable',
    `notes` text COLLATE utf8mb4_unicode_ci,
    `status` enum('requested','approved','issued','rejected','void') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'requested',
    `invoice_file_key` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Storage key for admin-uploaded file',
    `invoice_file_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Original file name for download',
    `rejected_reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `handled_by` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Admin user id',
    `handled_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_invoice_req_tenant_id` (`tenant_id`),
    KEY `idx_invoice_req_status` (`status`),
    KEY `idx_invoice_req_purchase_id` (`purchase_id`),
    KEY `idx_invoice_req_wallet_topup_order_id` (`wallet_topup_order_id`),
    CONSTRAINT `fk_invoice_req_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_invoice_req_purchase_id` FOREIGN KEY (`purchase_id`) REFERENCES `subscription_payment_history` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: wallet_accounts — tenant-owned credit wallet balance cache
-- -------------------------------------------------------------------
LOCK TABLES `wallet_accounts` WRITE;
CREATE TABLE `wallet_accounts` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CREDIT',
    `balance_credits` int NOT NULL DEFAULT '0',
    `status` enum('active','disabled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
    `last_topup_at` datetime DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `tenant_id` (`tenant_id`),
    KEY `idx_wallet_accounts_status` (`status`),
    CONSTRAINT `fk_wallet_accounts_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: wallet_topup_orders — top-up payment intents and settlement rows
-- -------------------------------------------------------------------
LOCK TABLES `wallet_topup_orders` WRITE;
CREATE TABLE `wallet_topup_orders` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `wallet_account_id` int unsigned NOT NULL,
    `out_trade_no` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `amount_cny_minor` int NOT NULL,
    `credits_to_grant` int NOT NULL,
    `status` enum('pending','paid','failed','cancelled','refunded') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
    `payment_channel` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'alipay',
    `alipay_trade_no` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `notify_payload_json` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `paid_at` datetime DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `out_trade_no` (`out_trade_no`),
    KEY `idx_wallet_topup_orders_tenant_id` (`tenant_id`),
    KEY `idx_wallet_topup_orders_status` (`status`),
    KEY `idx_wallet_topup_orders_paid_at` (`paid_at`),
    CONSTRAINT `fk_wallet_topup_orders_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_wallet_topup_orders_wallet_account_id` FOREIGN KEY (`wallet_account_id`) REFERENCES `wallet_accounts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- FK: subscription_invoice_requests.wallet_topup_order_id (parent table created above)
LOCK TABLES `subscription_invoice_requests` WRITE, `wallet_topup_orders` WRITE;
ALTER TABLE `subscription_invoice_requests`
    ADD CONSTRAINT `fk_invoice_req_wallet_topup_order_id` FOREIGN KEY (`wallet_topup_order_id`) REFERENCES `wallet_topup_orders` (`id`) ON DELETE SET NULL;
UNLOCK TABLES;

-- Table: tenant_plan_features — feature flags/limits per plan
-- -------------------------------------------------------------------
LOCK TABLES `tenant_plan_features` WRITE;
CREATE TABLE `tenant_plan_features` (
    `id` int NOT NULL AUTO_INCREMENT,
    `plan_id` int NOT NULL,
    `feature_key` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `value` json NOT NULL COMMENT 'Boolean true/false or numeric limit',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_tenant_plan_features_plan_key` (`plan_id`, `feature_key`),
    CONSTRAINT `fk_tenant_plan_features_plan_id` FOREIGN KEY (`plan_id`) REFERENCES `tenant_plans` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: tenant_feature_overrides — per-tenant feature overrides
-- -------------------------------------------------------------------
LOCK TABLES `tenant_feature_overrides` WRITE;
CREATE TABLE `tenant_feature_overrides` (
    `id` int NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `feature_key` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `value` json NOT NULL COMMENT 'Boolean or numeric override',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_tenant_feature_overrides_tenant_key` (`tenant_id`, `feature_key`),
    CONSTRAINT `fk_tenant_feature_overrides_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: user_global_credentials — credential store decoupled from tenant membership.
-- One row per real-world person (keyed by email).
-- The users table retains password_hash/salt during transition (Phase 8 drops them).
-- -------------------------------------------------------------------
LOCK TABLES `user_global_credentials` WRITE;
CREATE TABLE `user_global_credentials` (    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `salt` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `login_otp` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `login_otp_expires_at` datetime DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_user_global_credentials_tenant_id` (`tenant_id`),
    PRIMARY KEY (`email`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- users table changes: add tenant_id column, replace global UNIQUE(email)
-- with composite UNIQUE(email, tenant_id) for multi-tenant membership.
-- -------------------------------------------------------------------
ALTER TABLE `users`
    ADD CONSTRAINT `fk_users_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE;

ALTER TABLE `users` DROP INDEX `email`;
ALTER TABLE `users` ADD UNIQUE KEY `uq_users_email_tenant` (`email`, `tenant_id`);

-- -------------------------------------------------------------------
-- Table: operation_platform_config — DB-backed config/key store for
-- the operation platform's independent auth system.
-- -------------------------------------------------------------------
LOCK TABLES `operation_platform_config` WRITE;
CREATE TABLE `operation_platform_config` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `key_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `value` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_operation_platform_config_key_name` (`key_name`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: platform_oss_buckets — Operation Platform OSS catalog (encrypted creds).
-- -------------------------------------------------------------------
LOCK TABLES `platform_oss_buckets` WRITE;
CREATE TABLE `platform_oss_buckets` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `display_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `region` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'oss-cn-hangzhou',
    `endpoint` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bucket` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_id_ciphertext` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_secret_ciphertext` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
    `sort_order` int NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_platform_oss_buckets_enabled_sort` (`is_enabled`, `sort_order`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: platform_ai_model_configs — Operation Platform AI catalog (global key ciphertext).
-- -------------------------------------------------------------------
LOCK TABLES `platform_ai_model_configs` WRITE;
CREATE TABLE `platform_ai_model_configs` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `display_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `model_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
    `base_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `api_key_ciphertext` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `billing_input_credits_per_1m` decimal(12,4) NOT NULL DEFAULT '0.0000',
    `billing_output_credits_per_1m` decimal(12,4) NOT NULL DEFAULT '0.0000',
    `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
    `sort_order` int NOT NULL DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_platform_ai_provider_model_name` (`provider`, `model_name`),
    KEY `idx_platform_ai_models_enabled_sort` (`is_enabled`, `sort_order`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: platform_billing_formula_config — singleton wallet billing formula config
-- -------------------------------------------------------------------
LOCK TABLES `platform_billing_formula_config` WRITE;
CREATE TABLE `platform_billing_formula_config` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `markup_multiplier` decimal(8,4) NOT NULL DEFAULT '1.0000',
    `minimum_charge_credits` int NOT NULL DEFAULT '0',
    `rounding_strategy` enum('ceil','round','floor') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ceil',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
INSERT INTO `platform_billing_formula_config`
    (`id`, `markup_multiplier`, `minimum_charge_credits`, `rounding_strategy`)
VALUES
    (1, 1.0000, 0, 'ceil');
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: wallet_ai_usage — billable platform-model AI usage snapshots
-- -------------------------------------------------------------------
LOCK TABLES `wallet_ai_usage` WRITE;
CREATE TABLE `wallet_ai_usage` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `wallet_account_id` int unsigned NOT NULL,
    `request_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
    `operation` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `model_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `model_source` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'platform',
    `platform_model_config_id` int unsigned DEFAULT NULL,
    `prompt_tokens` int NOT NULL DEFAULT '0',
    `completion_tokens` int NOT NULL DEFAULT '0',
    `total_tokens` int NOT NULL DEFAULT '0',
    `pricing_snapshot_json` json DEFAULT NULL,
    `charged_credits` int NOT NULL DEFAULT '0',
    `status` enum('estimated','charged','failed','skipped') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'charged',
    `user_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `request_id` (`request_id`),
    KEY `idx_wallet_ai_usage_tenant_id` (`tenant_id`),
    KEY `idx_wallet_ai_usage_model_source` (`model_source`),
    KEY `idx_wallet_ai_usage_created_at` (`created_at`),
    KEY `fk_wallet_ai_usage_platform_model_config_id` (`platform_model_config_id`),
    CONSTRAINT `fk_wallet_ai_usage_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_wallet_ai_usage_wallet_account_id` FOREIGN KEY (`wallet_account_id`) REFERENCES `wallet_accounts` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_wallet_ai_usage_platform_model_config_id` FOREIGN KEY (`platform_model_config_id`) REFERENCES `platform_ai_model_configs` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: wallet_transactions — append-only credit wallet ledger
-- -------------------------------------------------------------------
LOCK TABLES `wallet_transactions` WRITE;
CREATE TABLE `wallet_transactions` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `wallet_account_id` int unsigned NOT NULL,
    `topup_order_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `ai_usage_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `type` enum('topup','debit','refund','adjustment','reversal') COLLATE utf8mb4_unicode_ci NOT NULL,
    `direction` enum('credit','debit') COLLATE utf8mb4_unicode_ci NOT NULL,
    `amount_credits` int NOT NULL,
    `balance_after_credits` int NOT NULL,
    `reference_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `reference_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `metadata_json` json DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_wallet_transactions_tenant_id` (`tenant_id`),
    KEY `idx_wallet_transactions_wallet_account_created` (`wallet_account_id`,`created_at`),
    KEY `idx_wallet_transactions_direction_created` (`direction`,`created_at`),
    KEY `fk_wallet_transactions_topup_order_id` (`topup_order_id`),
    KEY `fk_wallet_transactions_ai_usage_id` (`ai_usage_id`),
    CONSTRAINT `fk_wallet_transactions_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_wallet_transactions_wallet_account_id` FOREIGN KEY (`wallet_account_id`) REFERENCES `wallet_accounts` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_wallet_transactions_topup_order_id` FOREIGN KEY (`topup_order_id`) REFERENCES `wallet_topup_orders` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_wallet_transactions_ai_usage_id` FOREIGN KEY (`ai_usage_id`) REFERENCES `wallet_ai_usage` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

ALTER TABLE `ai_model_configs`
    ADD CONSTRAINT `fk_ai_model_configs_platform_model_config_id`
        FOREIGN KEY (`platform_model_config_id`) REFERENCES `platform_ai_model_configs` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION;

-- -------------------------------------------------------------------
-- Table: tenant_ai_settings — per-tenant AI mode and platform catalog selection.
-- -------------------------------------------------------------------
LOCK TABLES `tenant_ai_settings` WRITE;
CREATE TABLE `tenant_ai_settings` (
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `ai_models_mode` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'custom',
    `ai_platform_model_ids` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`tenant_id`),
    CONSTRAINT `fk_tenant_ai_settings_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: tenant_custom_oss_storage — per-tenant BYOK OSS (not system_settings).
-- Access keys: v1 AES ciphertext (tenant key via tenant_key_shards).
-- -------------------------------------------------------------------
LOCK TABLES `tenant_custom_oss_storage` WRITE;
CREATE TABLE `tenant_custom_oss_storage` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `region` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'oss-cn-hangzhou',
    `endpoint` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bucket` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_id_ciphertext` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_secret_ciphertext` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_tenant_custom_oss_storage_tenant_id` (`tenant_id`),
    CONSTRAINT `tenant_custom_oss_storage_tenant_id_foreign` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: operation_platform_users — independent user store for the
-- operation platform. Emails are stored AES-256-CBC encrypted
-- (deterministic per installation key) to protect PII at rest.
-- -------------------------------------------------------------------
LOCK TABLES `operation_platform_users` WRITE;
CREATE TABLE `operation_platform_users` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `email_encrypted` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Deterministic AES-256-CBC encrypted normalized email',
    `display_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `is_admin` tinyint(1) NOT NULL DEFAULT '0',
    `status` enum('active','inactive') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_operation_platform_users_email_encrypted` (`email_encrypted`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: operation_platform_login_codes — transient email verification
-- codes for operation platform email-only login.
-- Keyed by deterministic encrypted email (one active code per user).
-- -------------------------------------------------------------------
LOCK TABLES `operation_platform_login_codes` WRITE;
CREATE TABLE `operation_platform_login_codes` (
    `email_encrypted` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
    `expires_at` datetime NOT NULL,
    PRIMARY KEY (`email_encrypted`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: operation_platform_admin_audit_log — platform admin behavior audit
-- -------------------------------------------------------------------
LOCK TABLES `operation_platform_admin_audit_log` WRITE;
CREATE TABLE `operation_platform_admin_audit_log` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `op_user_id` int unsigned DEFAULT NULL,
    `actor_display_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `source` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'http',
    `action_label` varchar(160) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `summary` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `http_method` varchar(8) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `path` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `query_string` longtext COLLATE utf8mb4_unicode_ci,
    `status_code` smallint unsigned DEFAULT NULL,
    `duration_ms` int unsigned DEFAULT NULL,
    `ip` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_agent` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `request_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `details_json` longtext COLLATE utf8mb4_unicode_ci,
    `created_at` datetime(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP(3)),
    PRIMARY KEY (`id`),
    KEY `idx_op_admin_audit_created_at` (`created_at`),
    KEY `idx_op_admin_audit_op_user_created` (`op_user_id`, `created_at`),
    CONSTRAINT `fk_op_admin_audit_op_user` FOREIGN KEY (`op_user_id`) REFERENCES `operation_platform_users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: operation_platform_action_confirm_codes — email OTP for DELETE / plan write
-- -------------------------------------------------------------------
LOCK TABLES `operation_platform_action_confirm_codes` WRITE;
CREATE TABLE `operation_platform_action_confirm_codes` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `op_user_id` int unsigned NOT NULL,
    `action_kind` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `target_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
    `target_id` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
    `code` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL,
    `remaining_uses` int unsigned NOT NULL DEFAULT '1',
    `expires_at` datetime(3) NOT NULL,
    `created_at` datetime(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP(3)),
    PRIMARY KEY (`id`),
    KEY `idx_op_action_confirm_lookup` (`op_user_id`, `action_kind`, `target_type`, `target_id`),
    CONSTRAINT `fk_op_action_confirm_op_user` FOREIGN KEY (`op_user_id`) REFERENCES `operation_platform_users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: agentic_workspaces — workspace definitions for agentic tasks
-- -------------------------------------------------------------------
LOCK TABLES `agentic_workspaces` WRITE;
CREATE TABLE `agentic_workspaces` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `user_id` int NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `workspace_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'generic',
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `runner_agent_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `code_agent_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_agentic_workspaces_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_agentic_workspaces_user_id` (`user_id`),
    KEY `idx_agentic_workspaces_user_status` (`user_id`, `status`),
    KEY `idx_agentic_workspaces_type` (`workspace_type`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: agentic_workspace_tasks — task definitions per workspace
-- -------------------------------------------------------------------
LOCK TABLES `agentic_workspace_tasks` WRITE;
CREATE TABLE `agentic_workspace_tasks` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `workspace_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `task_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'general',
    `rd_task_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `instruction` text COLLATE utf8mb4_unicode_ci,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_agentic_workspace_tasks_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_agentic_workspace_tasks_ws_status` (`workspace_id`, `status`),
    CONSTRAINT `agentic_workspace_tasks_workspace_fk` FOREIGN KEY (`workspace_id`) REFERENCES `agentic_workspaces` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: agentic_workspace_executions — each actual run of a task
-- -------------------------------------------------------------------
LOCK TABLES `agentic_workspace_executions` WRITE;
CREATE TABLE `agentic_workspace_executions` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,

    `workspace_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_id` int NOT NULL,
    `relay_job_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `client_request_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
    `running_log` mediumtext COLLATE utf8mb4_unicode_ci,
    `error_message` text COLLATE utf8mb4_unicode_ci,
    `notes` text COLLATE utf8mb4_unicode_ci,
    `started_at` timestamp NULL DEFAULT NULL,
    `completed_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_agentic_workspace_executions_tenant_id` (`tenant_id`),
    PRIMARY KEY (`id`),
    KEY `idx_agentic_workspace_executions_ws_status` (`workspace_id`, `status`),
    KEY `idx_agentic_workspace_executions_task_id` (`task_id`),
    KEY `idx_agentic_workspace_executions_ws_created` (`workspace_id`, `created_at`),
    KEY `idx_agentic_workspace_executions_task_created` (`task_id`, `created_at`),
    CONSTRAINT `agentic_workspace_executions_workspace_fk` FOREIGN KEY (`workspace_id`) REFERENCES `agentic_workspaces` (`id`) ON DELETE CASCADE,
    CONSTRAINT `agentic_workspace_executions_task_fk` FOREIGN KEY (`task_id`) REFERENCES `agentic_workspace_tasks` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: llm_gateway_policies — DLP and policy rules per tenant
-- -------------------------------------------------------------------
LOCK TABLES `llm_gateway_policies` WRITE;
CREATE TABLE `llm_gateway_policies` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `config` json NOT NULL,
    `priority` int DEFAULT 0,
    `enabled` tinyint(1) DEFAULT 1,
    `created_by` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_llm_gateway_policies_tenant_id` (`tenant_id`),
    KEY `idx_llm_gateway_policies_tenant_enabled` (`tenant_id`, `enabled`),
    KEY `idx_llm_gateway_policies_type` (`type`),
    CONSTRAINT `fk_llm_gateway_policies_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: llm_gateway_requests — Request logs with usage tracking
-- -------------------------------------------------------------------
LOCK TABLES `llm_gateway_requests` WRITE;
CREATE TABLE `llm_gateway_requests` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `request_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `model` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `operation` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `input_tokens` int DEFAULT 0,
    `output_tokens` int DEFAULT 0,
    `estimated_tokens` int DEFAULT NULL,
    `cost_usd` decimal(10,6) DEFAULT NULL,
    `latency_ms` int DEFAULT NULL,
    `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `error_code` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `dlp_findings` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_llm_gateway_requests_tenant_id` (`tenant_id`),
    KEY `idx_llm_gateway_requests_tenant_created` (`tenant_id`, `created_at`),
    KEY `idx_llm_gateway_requests_user_id` (`user_id`),
    KEY `idx_llm_gateway_requests_request_id` (`request_id`),
    KEY `idx_llm_gateway_requests_created_at` (`created_at`),
    KEY `idx_llm_gateway_requests_model` (`model`),
    KEY `idx_llm_gateway_requests_status` (`status`),
    CONSTRAINT `fk_llm_gateway_requests_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: llm_gateway_dlp_logs — DLP detection audit logs
-- -------------------------------------------------------------------
LOCK TABLES `llm_gateway_dlp_logs` WRITE;
CREATE TABLE `llm_gateway_dlp_logs` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `request_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `policy_id` int unsigned DEFAULT NULL,
    `detector_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `action_taken` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
    `findings_count` int DEFAULT 0,
    `sample_masked` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_llm_gateway_dlp_logs_tenant_id` (`tenant_id`),
    KEY `idx_llm_gateway_dlp_logs_tenant_created` (`tenant_id`, `created_at`),
    KEY `idx_llm_gateway_dlp_logs_request_id` (`request_id`),
    KEY `idx_llm_gateway_dlp_logs_policy_id` (`policy_id`),
    KEY `idx_llm_gateway_dlp_logs_created_at` (`created_at`),
    KEY `idx_llm_gateway_dlp_logs_detector_type` (`detector_type`),
    CONSTRAINT `fk_llm_gateway_dlp_logs_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_llm_gateway_dlp_logs_policy_id` FOREIGN KEY (`policy_id`) REFERENCES `llm_gateway_policies` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;

-- -------------------------------------------------------------------
-- Table: ai_tool_call_memory — Semantic tool selection memory/learning
-- -------------------------------------------------------------------
LOCK TABLES `ai_tool_call_memory` WRITE;
CREATE TABLE `ai_tool_call_memory` (
    `id` int unsigned NOT NULL AUTO_INCREMENT,
    `tenant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Tenant scope (UUID)',
    `user_id` int unsigned DEFAULT NULL COMMENT 'Optional user scope for user-specific memory',
    `query_hash` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'SHA256 hash of normalized query',
    `query_embedding_ref` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Reference to stored embedding for similarity search',
    `query_text` text COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Original query text for debugging',
    `selected_tools` json NOT NULL COMMENT 'Array of tool names that were selected',
    `success_count` int unsigned DEFAULT 0 COMMENT 'Number of successful tool calls',
    `failure_count` int unsigned DEFAULT 0 COMMENT 'Number of failed tool calls',
    `confidence_score` decimal(5,4) DEFAULT 0.5000 COMMENT 'Learned confidence score 0-1',
    `disabled_until` datetime DEFAULT NULL COMMENT 'Temporarily disabled until this timestamp',
    `disable_reason` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Reason for temporary disable',
    `last_used_at` datetime DEFAULT CURRENT_TIMESTAMP COMMENT 'Last time this memory was used',
    `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
    `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_ai_tool_memory_tenant_query` (`tenant_id`, `query_hash`),
    KEY `idx_ai_tool_memory_user_query` (`tenant_id`, `user_id`, `query_hash`),
    KEY `idx_ai_tool_memory_confidence` (`tenant_id`, `confidence_score`),
    KEY `idx_ai_tool_memory_last_used` (`last_used_at`),
    CONSTRAINT `fk_ai_tool_call_memory_tenant_id` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
UNLOCK TABLES;
