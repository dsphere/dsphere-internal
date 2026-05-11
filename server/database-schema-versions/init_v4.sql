-- Database Schema Version 4
-- Generated: 2026-02-04
-- Based on: init_v3.sql (all migrations through 2026-02-03)
-- This file serves as the new baseline schema for future database modifications
-- All new migrations from this point forward should be applied to this version
--
-- Included migrations from v3:
--   - candidate stability field (migration 20260130130000)
--   - candidate evaluations table (migration 20260130154200)
--   - purchase_requests table (migration 20260201124700)
--   - ticket/rd_task linking fields (migrations 20260202094500, 20260202094630)
--   - recruitment settings fields (migrations 20260131234451, 20260131233634, 20260201035500)
--   - user preferred_language field (migration 20260131112831)
--
-- New migrations in v4:
--   - users.role changed from ENUM to VARCHAR(50) for customizable roles (migration 20260204092700)
--   - roles.page_access added (migration 20260204101500)
--   - user_roles table dropped (migration 20260204104000)
--   - agencies.agent_level added (migration 20260204155300)
--   - agencies.logo added (migration 20260204185800)
--   - customers.status enum updated (migration 20260204190700)
--   - todos.customer_ids added (migration 20260205120000)
--   - poc_trials table added for POC trial tracking (migration 20260205134500)

SET time_zone = "+00:00";

-- Table structure for table `agencies`
DROP TABLE IF EXISTS `agencies`;

CREATE TABLE `agencies` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `agencies`
LOCK TABLES `agencies` WRITE;

UNLOCK TABLES;

-- Table structure for table `agency_contacts`
DROP TABLE IF EXISTS `agency_contacts`;

CREATE TABLE `agency_contacts` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    CONSTRAINT `agency_contacts_ibfk_1` FOREIGN KEY (`agency_id`) REFERENCES `agencies` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `agency_contacts`
LOCK TABLES `agency_contacts` WRITE;

UNLOCK TABLES;

-- Table structure for table `ai_model_configs`
DROP TABLE IF EXISTS `ai_model_configs`;

CREATE TABLE `ai_model_configs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `api_key` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `base_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `model_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `is_active` tinyint(1) DEFAULT '1',
    `is_multimodal` tinyint(1) DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `provider` (`provider`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `ai_model_configs`
LOCK TABLES `ai_model_configs` WRITE;

UNLOCK TABLES;

-- Table structure for table `audit_logs`
DROP TABLE IF EXISTS `audit_logs`;

CREATE TABLE `audit_logs` (
    `id` int NOT NULL AUTO_INCREMENT,
    `user_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `action` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `entity_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `entity_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `details` text COLLATE utf8mb4_unicode_ci,
    `ip_address` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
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

-- Table structure for table `bank_accounts`
DROP TABLE IF EXISTS `bank_accounts`;

CREATE TABLE `bank_accounts` (
    `id` int NOT NULL AUTO_INCREMENT,
    `customer_id` int DEFAULT NULL,
    `bank_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_number` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `routing_number` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `swift_code` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'USD',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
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
    `session_id` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `user_id` int DEFAULT NULL,
    `user_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `role` enum('user', 'assistant', 'system') COLLATE utf8mb4_unicode_ci NOT NULL,
    `content` longtext COLLATE utf8mb4_unicode_ci,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `chat_history`
LOCK TABLES `chat_history` WRITE;

UNLOCK TABLES;

-- Table structure for table `cloud_credentials`
DROP TABLE IF EXISTS `cloud_credentials`;

CREATE TABLE `cloud_credentials` (
    `id` int NOT NULL AUTO_INCREMENT,
    `customer_id` int NOT NULL,
    `provider` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `access_key_secret` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
    `region` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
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
    `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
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
    `tax_number` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_number` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bank_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bank_address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `contact_phone` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `contact_address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `company_bank_accounts`
LOCK TABLES `company_bank_accounts` WRITE;

UNLOCK TABLES;

-- Table structure for table `contacts`
DROP TABLE IF EXISTS `contacts`;

CREATE TABLE `contacts` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    CONSTRAINT `contacts_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `contacts`
LOCK TABLES `contacts` WRITE;

UNLOCK TABLES;

-- Table structure for table `customer_addresses`
DROP TABLE IF EXISTS `customer_addresses`;

CREATE TABLE `customer_addresses` (
    `id` int NOT NULL AUTO_INCREMENT,
    `customer_id` int NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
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
    `account_manager` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `tags` json DEFAULT NULL,
    `import_background` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `agency_id` (`agency_id`),
    CONSTRAINT `customers_ibfk_1` FOREIGN KEY (`agency_id`) REFERENCES `agencies` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB AUTO_INCREMENT = 5 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `customers`
LOCK TABLES `customers` WRITE;

insert into
    `customers` (
        `account_manager`,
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
        'Sarah Jenkins',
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

-- Table structure for table `expense_categories`
DROP TABLE IF EXISTS `expense_categories`;

CREATE TABLE `expense_categories` (
    `id` int NOT NULL AUTO_INCREMENT,
    `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `is_active` tinyint(1) DEFAULT '1',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `name` (`name`)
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
    `user_id` int NOT NULL,
    `amount` decimal(15, 2) NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'USD',
    `category` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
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
    `role` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `category_id` int NOT NULL,
    `amount` decimal(15, 2) NOT NULL,
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'USD',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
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
    `parse_failed` tinyint(1) DEFAULT '0' COMMENT 'Whether parsing failed',
    `notes` text COLLATE utf8mb4_unicode_ci COMMENT 'User notes',
    `expense_claim_id` int DEFAULT NULL COMMENT 'Linked expense claim ID',
    `is_used` tinyint(1) DEFAULT '0' COMMENT 'Whether invoice is used in a claim',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_user_id` (`user_id`),
    KEY `idx_invoice_date` (`invoice_date`),
    KEY `idx_is_used` (`is_used`),
    KEY `idx_expense_claim_id` (`expense_claim_id`),
    KEY `idx_created_at` (`created_at`),
    CONSTRAINT `invoices_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `invoices`
LOCK TABLES `invoices` WRITE;

UNLOCK TABLES;

-- Table structure for table `purchase_requests`
DROP TABLE IF EXISTS `purchase_requests`;

CREATE TABLE `purchase_requests` (
    `id` int NOT NULL AUTO_INCREMENT,
    `product_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `purchase_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `quantity` int NOT NULL DEFAULT '1',
    `estimated_price` decimal(15, 2) NOT NULL DEFAULT '0.00',
    `currency` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT 'USD',
    `urgency` enum('Low', 'Medium', 'High') COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `status` enum(
        'Draft',
        'Pending',
        'Approved',
        'Rejected',
        'Purchased'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Draft',
    `notes` text COLLATE utf8mb4_unicode_ci,
    `attachments` json DEFAULT NULL,
    `supplier_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `bank_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_number` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `account_holder_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `requested_by` int unsigned NOT NULL,
    `request_date` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `approved_by` int unsigned DEFAULT NULL,
    `approved_by_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `approval_date` timestamp NULL DEFAULT NULL,
    `rejection_reason` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_requested_by` (`requested_by`),
    KEY `idx_status` (`status`),
    KEY `idx_urgency` (`urgency`),
    KEY `idx_request_date` (`request_date`),
    KEY `fk_approved_by` (`approved_by`),
    CONSTRAINT `purchase_requests_ibfk_1` FOREIGN KEY (`requested_by`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `purchase_requests_ibfk_2` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `purchase_requests`
LOCK TABLES `purchase_requests` WRITE;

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
    CONSTRAINT `candidates_ibfk_1` FOREIGN KEY (`job_id`) REFERENCES `job_postings` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `candidates`
LOCK TABLES `candidates` WRITE;

UNLOCK TABLES;

-- Table structure for table `interviews`
DROP TABLE IF EXISTS `interviews`;

CREATE TABLE `interviews` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `job_postings`
LOCK TABLES `job_postings` WRITE;

UNLOCK TABLES;

-- Table structure for table `login_codes`
DROP TABLE IF EXISTS `login_codes`;

CREATE TABLE `login_codes` (
    `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `code` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `expires_at` timestamp NULL DEFAULT NULL,
    PRIMARY KEY (`email`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `login_codes`
LOCK TABLES `login_codes` WRITE;

UNLOCK TABLES;

-- Table structure for table `orders`
DROP TABLE IF EXISTS `orders`;

CREATE TABLE `orders` (
    `id` int NOT NULL AUTO_INCREMENT,
    `customer_id` int NOT NULL,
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
    KEY `customer_id` (`customer_id`),
    CONSTRAINT `orders_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `orders`
LOCK TABLES `orders` WRITE;

UNLOCK TABLES;

-- Table structure for table `price_rules`
DROP TABLE IF EXISTS `price_rules`;

CREATE TABLE `price_rules` (
    `id` int NOT NULL AUTO_INCREMENT,
    `rule_type` enum('Agent', 'Tiered', 'OneTime') COLLATE utf8mb4_unicode_ci NOT NULL,
    `level_name` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `min_qty` int DEFAULT NULL,
    `max_qty` int DEFAULT NULL,
    `discount` decimal(5, 2) DEFAULT '0.00',
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `price_rules`
LOCK TABLES `price_rules` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_features`
DROP TABLE IF EXISTS `product_features`;

CREATE TABLE `product_features` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_features`
LOCK TABLES `product_features` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_events`
DROP TABLE IF EXISTS `project_events`;

CREATE TABLE `project_events` (
    `id` int NOT NULL AUTO_INCREMENT,
    `project_id` int NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Update',
    `description` longtext COLLATE utf8mb4_unicode_ci,
    `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `project_id` (`project_id`),
    CONSTRAINT `project_events_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_events`
LOCK TABLES `project_events` WRITE;

UNLOCK TABLES;

-- Table structure for table `projects`
DROP TABLE IF EXISTS `projects`;

CREATE TABLE `projects` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    `members` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `customer_id` (`customer_id`),
    CONSTRAINT `projects_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `projects`
LOCK TABLES `projects` WRITE;

UNLOCK TABLES;

-- Table structure for table `quote_items`
DROP TABLE IF EXISTS `quote_items`;

CREATE TABLE `quote_items` (
    `id` int NOT NULL AUTO_INCREMENT,
    `quote_id` int NOT NULL,
    `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `quantity` int DEFAULT '1',
    `unit_price` decimal(15, 2) DEFAULT '0.00',
    `amount` decimal(15, 2) DEFAULT '0.00',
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
    CONSTRAINT `quotes_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `quotes_ibfk_2` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `quotes`
LOCK TABLES `quotes` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_projects`
DROP TABLE IF EXISTS `rd_projects`;

CREATE TABLE `rd_projects` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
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
    `tags` json DEFAULT NULL,
    `progress` int DEFAULT '0',
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `team_lead_id` (`team_lead_id`),
    KEY `created_by` (`created_by`),
    CONSTRAINT `rd_projects_ibfk_1` FOREIGN KEY (`team_lead_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_projects_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_projects`
LOCK TABLES `rd_projects` WRITE;

UNLOCK TABLES;

-- Table structure for table `rd_task_followups`
DROP TABLE IF EXISTS `rd_task_followups`;

CREATE TABLE `rd_task_followups` (
    `id` int NOT NULL AUTO_INCREMENT,
    `task_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `user_id` int NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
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
    `project_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'New',
        'Under PRD',
        'Done PRD',
        'Developing',
        'Developed',
        'Ready for Testing',
        'Testing',
        'Tested',
        'Test Failed',
        'On Hold',
        'Rejected',
        'Online',
        'Deployed',
        'Closed'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'New',
    `priority` enum(
        'Low',
        'Medium',
        'High',
        'Critical'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
    `assigned_to` int DEFAULT NULL,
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
    `ticket_ids` json DEFAULT NULL COMMENT 'Array of linked ticket IDs',
    `ticket_titles` json DEFAULT NULL COMMENT 'Array of linked ticket titles',
    PRIMARY KEY (`id`),
    KEY `project_id` (`project_id`),
    KEY `assigned_to` (`assigned_to`),
    KEY `idx_rd_tasks_created_by` (`created_by`),
    CONSTRAINT `rd_tasks_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `rd_projects` (`id`) ON DELETE CASCADE,
    CONSTRAINT `rd_tasks_ibfk_2` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `rd_tasks_ibfk_3` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `rd_tasks`
LOCK TABLES `rd_tasks` WRITE;

UNLOCK TABLES;

-- Table structure for table `roles`
DROP TABLE IF EXISTS `roles`;

CREATE TABLE `roles` (
    `id` int NOT NULL AUTO_INCREMENT,
    `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `permissions` json DEFAULT NULL,
    `page_access` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `name` (`name`)
) ENGINE = InnoDB AUTO_INCREMENT = 6 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `roles`
LOCK TABLES `roles` WRITE;

insert into
    `roles` (
        `created_at`,
        `description`,
        `id`,
        `name`,
        `permissions`,
        `updated_at`
    )
values (
        '2026-01-26 07:13:35.000',
        'Full system access',
        1,
        'Admin',
        '["DASHBOARD", "LIST", "ORDERS", "PROJECTS", "COST_CONTROL", "DUN_PAYMENT", "MEMBERS", "AUDIT", "SETTINGS", "EXPENSE_CLAIM"]',
        '2026-01-26 07:13:35.000'
    ),
    (
        '2026-01-26 07:13:35.000',
        'Access to dashboard, customer lists, projects and orders',
        2,
        'Sales',
        '["DASHBOARD", "LIST", "ORDERS", "PROJECTS", "EXPENSE_CLAIM"]',
        '2026-01-26 07:13:35.000'
    ),
    (
        '2026-01-26 07:13:35.000',
        'Focus on orders and payments',
        3,
        'Accountant',
        '["DASHBOARD", "ORDERS", "DUN_PAYMENT", "EXPENSE_CLAIM"]',
        '2026-01-26 07:13:35.000'
    ),
    (
        '2026-01-26 07:13:35.000',
        'Basic access to dashboard and expense claims',
        4,
        'Employee',
        '["DASHBOARD", "EXPENSE_CLAIM"]',
        '2026-01-26 07:13:35.000'
    ),
    (
        '2026-01-27 10:45:00.000',
        'Human Resources - Access to team members, recruitment, and employee management',
        5,
        'HR',
        '["DASHBOARD", "MEMBERS", "RECRUITMENT", "EXPENSE_CLAIM"]',
        '2026-01-27 10:45:00.000'
    );

UNLOCK TABLES;

-- Table structure for table `system_settings`
DROP TABLE IF EXISTS `system_settings`;

CREATE TABLE `system_settings` (
    `setting_key` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `setting_value` text COLLATE utf8mb4_unicode_ci,
    PRIMARY KEY (`setting_key`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `system_settings`
LOCK TABLES `system_settings` WRITE;

UNLOCK TABLES;

-- Table structure for table `team_members`
DROP TABLE IF EXISTS `team_members`;

CREATE TABLE `team_members` (
    `id` int NOT NULL AUTO_INCREMENT,
    `team_id` int NOT NULL,
    `user_id` int NOT NULL,
    `role` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'Member',
    `joined_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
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
    `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
    `parent_id` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `preferred_language` varchar(10) DEFAULT 'en',
    `manager_id` int DEFAULT NULL,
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
    `ticket_id` int NOT NULL,
    `file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_size` int NOT NULL,
    `file_type` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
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
    `ticket_id` int NOT NULL,
    `user_id` int NOT NULL,
    `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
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

-- Table structure for table `tickets`
DROP TABLE IF EXISTS `tickets`;

CREATE TABLE `tickets` (
    `id` int NOT NULL AUTO_INCREMENT,
    `customer_id` int NOT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum(
        'Open',
        'In Progress',
        'Pending Customer',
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
    PRIMARY KEY (`id`),
    KEY `created_by` (`created_by`),
    KEY `idx_customer` (`customer_id`),
    KEY `idx_status` (`status`),
    KEY `idx_priority` (`priority`),
    KEY `idx_assigned` (`assigned_to`),
    CONSTRAINT `tickets_ibfk_1` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `tickets_ibfk_2` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `tickets_ibfk_3` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `tickets`
LOCK TABLES `tickets` WRITE;

UNLOCK TABLES;

-- Table structure for table `todos`
DROP TABLE IF EXISTS `todos`;

CREATE TABLE `todos` (
    `id` int NOT NULL AUTO_INCREMENT,
    `project_id` int DEFAULT NULL,
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `status` enum('Pending', 'Completed') COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
    `is_important` tinyint(1) DEFAULT '0',
    `due_date` date DEFAULT NULL,
    `customer_ids` json DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `assigned_to` int DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `project_id` (`project_id`),
    KEY `assigned_to` (`assigned_to`),
    CONSTRAINT `todos_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
    CONSTRAINT `todos_ibfk_2` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `todos`
LOCK TABLES `todos` WRITE;

UNLOCK TABLES;

-- Table structure for table `users`
DROP TABLE IF EXISTS `users`;

CREATE TABLE `users` (
    `id` int NOT NULL AUTO_INCREMENT,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `role_id` int DEFAULT NULL,
    `title` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `phone` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `location` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `avatar_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `signature` text COLLATE utf8mb4_unicode_ci,
    `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `salt` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `preferred_language` varchar(10) DEFAULT 'en',
    `manager_id` int DEFAULT NULL,
    `team_id` int DEFAULT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `email` (`email`),
    KEY `fk_user_manager` (`manager_id`),
    KEY `fk_user_team` (`team_id`),
    CONSTRAINT `fk_user_manager` FOREIGN KEY (`manager_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_user_team` FOREIGN KEY (`team_id`) REFERENCES `teams` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_users_role_id` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB AUTO_INCREMENT = 6 DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `users`
LOCK TABLES `users` WRITE;

UNLOCK TABLES;

-- Table structure for table `announcements`
DROP TABLE IF EXISTS `announcements`;

CREATE TABLE `announcements` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    `user_id` int NOT NULL,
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
    PRIMARY KEY (`id`),
    UNIQUE KEY `user_id` (`user_id`),
    CONSTRAINT `fk_user_email` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `user_email_configs`
LOCK TABLES `user_email_configs` WRITE;

UNLOCK TABLES;

-- Table structure for table `notifications`
DROP TABLE IF EXISTS `notifications`;

CREATE TABLE `notifications` (
    `id` int NOT NULL AUTO_INCREMENT,
    `user_id` int NOT NULL,
    `type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'info',
    `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
    `link` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `metadata` json DEFAULT NULL,
    `is_read` tinyint(1) DEFAULT '0',
    `read_at` timestamp NULL DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `user_id` (`user_id`),
    KEY `is_read` (`is_read`),
    KEY `created_at` (`created_at`),
    CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `notifications`
LOCK TABLES `notifications` WRITE;

UNLOCK TABLES;

-- Table structure for table `emails`
DROP TABLE IF EXISTS `emails`;

CREATE TABLE `emails` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    `fetched_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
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
    CONSTRAINT `emails_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `emails`
LOCK TABLES `emails` WRITE;

UNLOCK TABLES;

-- Table structure for table `email_attachments`
DROP TABLE IF EXISTS `email_attachments`;

CREATE TABLE `email_attachments` (
    `id` int NOT NULL AUTO_INCREMENT,
    `email_id` int NOT NULL,
    `filename` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `content_type` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `size` bigint DEFAULT NULL,
    `oss_path` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Path in OSS',
    `oss_url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Public URL',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `email_id` (`email_id`),
    CONSTRAINT `email_attachments_ibfk_1` FOREIGN KEY (`email_id`) REFERENCES `emails` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `email_attachments`
LOCK TABLES `email_attachments` WRITE;

UNLOCK TABLES;

-- Table structure for table `user_email_folders`
DROP TABLE IF EXISTS `user_email_folders`;

CREATE TABLE `user_email_folders` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    `user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `folder_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `last_synced_uid` int DEFAULT '0',
    `last_sync_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `email_count` int DEFAULT '0',
    PRIMARY KEY (`id`),
    UNIQUE KEY `unique_user_folder_sync` (`user_id`, `folder_path`),
    KEY `idx_last_sync` (`last_sync_time`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `email_folder_sync_state`
LOCK TABLES `email_folder_sync_state` WRITE;

UNLOCK TABLES;

-- Table structure for table `recruitment_settings`
DROP TABLE IF EXISTS `recruitment_settings`;

CREATE TABLE `recruitment_settings` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `recruitment_settings`
LOCK TABLES `recruitment_settings` WRITE;

UNLOCK TABLES;

-- Table structure for table `poc_trials`
DROP TABLE IF EXISTS `poc_trials`;

CREATE TABLE `poc_trials` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    PRIMARY KEY (`id`),
    KEY `idx_poc_trials_project_id` (`project_id`),
    KEY `idx_poc_trials_stage` (`stage`),
    KEY `idx_poc_trials_date` (`date`),
    CONSTRAINT `poc_trials_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `poc_trials`
LOCK TABLES `poc_trials` WRITE;

UNLOCK TABLES;

-- Table structure for table `deployment_records`
DROP TABLE IF EXISTS `deployment_records`;

CREATE TABLE `deployment_records` (
    `id` int NOT NULL AUTO_INCREMENT,
    `project_id` int NOT NULL,
    `environment` enum(
        'Customized IDC',
        'Aliyun',
        'AWS',
        'Tencent Cloud',
        'Baidu Cloud'
    ) COLLATE utf8mb4_unicode_ci NOT NULL,
    `date` date DEFAULT NULL,
    `members` json DEFAULT NULL COMMENT 'Array of user IDs assigned to this deployment',
    `comments` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Rich text editor content for deployment notes',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_deployment_records_project_id` (`project_id`),
    KEY `idx_deployment_records_environment` (`environment`),
    KEY `idx_deployment_records_date` (`date`),
    CONSTRAINT `deployment_records_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `deployment_records`
LOCK TABLES `deployment_records` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_schedule_events`
DROP TABLE IF EXISTS `project_schedule_events`;

CREATE TABLE `project_schedule_events` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    PRIMARY KEY (`id`),
    KEY `idx_project_schedule_events_project_id` (`project_id`),
    KEY `idx_project_schedule_events_type` (`type`),
    KEY `idx_project_schedule_events_start_date` (`start_date`),
    CONSTRAINT `project_schedule_events_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_schedule_events`
LOCK TABLES `project_schedule_events` WRITE;

UNLOCK TABLES;

-- Table structure for table `project_documents`
DROP TABLE IF EXISTS `project_documents`;

CREATE TABLE `project_documents` (
    `id` int NOT NULL AUTO_INCREMENT,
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
        'Other'
    ) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other',
    `source_type` enum('Upload', 'URL') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Upload',
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `file_size` bigint DEFAULT NULL,
    `comments` longtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_project_documents_project_id` (`project_id`),
    KEY `idx_project_documents_type` (`type`),
    KEY `idx_project_documents_source_type` (`source_type`),
    CONSTRAINT `project_documents_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `project_documents`
LOCK TABLES `project_documents` WRITE;

UNLOCK TABLES;

-- Table structure for table `business_plan_records`
CREATE TABLE `business_plan_records` (
    `id` int NOT NULL AUTO_INCREMENT,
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
    PRIMARY KEY (`id`),
    KEY `idx_business_plan_records_project_id` (`project_id`),
    CONSTRAINT `business_plan_records_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `business_plan_records`
LOCK TABLES `business_plan_records` WRITE;

UNLOCK TABLES;
-- Table structure for table \product_lines\
DROP TABLE IF EXISTS \product_lines\;

CREATE TABLE \product_lines\ (
  \id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \
ame\ varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \description\ text COLLATE utf8mb4_unicode_ci,
  \created_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \updated_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\id\)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table \product_lines\
LOCK TABLES \product_lines\ WRITE;

UNLOCK TABLES;

-- Table structure for table \product_roadmaps\
DROP TABLE IF EXISTS \product_roadmaps\;

CREATE TABLE \product_roadmaps\ (
  \id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \
ame\ varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \ersion\ varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \product_line_id\ varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \description\ text COLLATE utf8mb4_unicode_ci,
  \status\ enum('Planning','In Progress','Completed','On Hold','Cancelled') COLLATE utf8mb4_unicode_ci DEFAULT 'Planning',
  \priority\ enum('Low','Medium','High','Critical') COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
  \start_date\ date DEFAULT NULL,
  \end_date\ date DEFAULT NULL,
  \owner_id\ int DEFAULT NULL,
  \engineer_owner_id\ int DEFAULT NULL,
  \project_owner_id\ int DEFAULT NULL,
  \	ags\ json DEFAULT NULL,
  \linked_ticket_ids\ json DEFAULT NULL,
  \linked_rd_task_ids\ json DEFAULT NULL,
  \created_by\ int DEFAULT NULL,
  \created_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \updated_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\id\),
  KEY \idx_product_line_id\ (\product_line_id\),
  KEY \idx_owner_id\ (\owner_id\),
  KEY \idx_status\ (\status\),
  CONSTRAINT \product_roadmaps_ibfk_1\ FOREIGN KEY (\product_line_id\) REFERENCES \product_lines\ (\id\) ON DELETE SET NULL,
  CONSTRAINT \product_roadmaps_ibfk_2\ FOREIGN KEY (\owner_id\) REFERENCES \users\ (\id\) ON DELETE SET NULL,
  CONSTRAINT \product_roadmaps_ibfk_3\ FOREIGN KEY (\created_by\) REFERENCES \users\ (\id\) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table \product_roadmaps\
LOCK TABLES \product_roadmaps\ WRITE;

UNLOCK TABLES;

-- Table structure for table \
oadmap_features\ DROP TABLE IF EXISTS \ oadmap_features\;

CREATE TABLE \
oadmap_features\ (
  \id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \
oadmap_id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \
ame\ varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \description\ text COLLATE utf8mb4_unicode_ci,
  \status\ enum('Planned','In Progress','Completed','Delayed','Cancelled') COLLATE utf8mb4_unicode_ci DEFAULT 'Planned',
  \priority\ enum('Low','Medium','High','Critical') COLLATE utf8mb4_unicode_ci DEFAULT 'Medium',
  \	arget_date\ date DEFAULT NULL,
  \ssignee_id\ int DEFAULT NULL,
  \created_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \updated_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\id\),
  KEY \idx_roadmap_id\ (\
oadmap_id\),
  KEY \idx_assignee_id\ (\ssignee_id\),
  CONSTRAINT \
oadmap_features_ibfk_1\ FOREIGN KEY (\
oadmap_id\) REFERENCES \product_roadmaps\ (\id\) ON DELETE CASCADE,
  CONSTRAINT \
oadmap_features_ibfk_2\ FOREIGN KEY (\ssignee_id\) REFERENCES \users\ (\id\) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table \
oadmap_features\ LOCK TABLES \ oadmap_features\ WRITE;

UNLOCK TABLES;

-- Table structure for table \
oadmap_meetings\ DROP TABLE IF EXISTS \ oadmap_meetings\;

CREATE TABLE \
oadmap_meetings\ (
  \id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \
oadmap_id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \	itle\ varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \date\ date NOT NULL,
  \ttendees\ json DEFAULT NULL,
  \summary\ text COLLATE utf8mb4_unicode_ci,
  \decisions\ text COLLATE utf8mb4_unicode_ci,
  \created_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\id\),
  KEY \idx_roadmap_id\ (\
oadmap_id\),
  CONSTRAINT \
oadmap_meetings_ibfk_1\ FOREIGN KEY (\
oadmap_id\) REFERENCES \product_roadmaps\ (\id\) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table \
oadmap_meetings\ LOCK TABLES \ oadmap_meetings\ WRITE;

UNLOCK TABLES;

-- Table structure for table \
oadmap_knowledge_urls\ DROP TABLE IF EXISTS \ oadmap_knowledge_urls\;

CREATE TABLE \
oadmap_knowledge_urls\ (
  \id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \
oadmap_id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \	itle\ varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \url\ varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  \created_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\id\),
  KEY \idx_roadmap_id\ (\
oadmap_id\),
  CONSTRAINT \
oadmap_knowledge_urls_ibfk_1\ FOREIGN KEY (\
oadmap_id\) REFERENCES \product_roadmaps\ (\id\) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table \
oadmap_knowledge_urls\ LOCK TABLES \ oadmap_knowledge_urls\ WRITE;

UNLOCK TABLES;

-- Table structure for table \
oadmap_tasks\ DROP TABLE IF EXISTS \ oadmap_tasks\;

CREATE TABLE \
oadmap_tasks\ (
  \id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \
oadmap_id\ varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  \	itle\ varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \status\ enum('Pending','Completed') COLLATE utf8mb4_unicode_ci DEFAULT 'Pending',
  \ssigned_to\ int DEFAULT NULL,
  \due_date\ date DEFAULT NULL,
  \created_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \updated_at\ timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\id\),
  KEY \idx_roadmap_id\ (\
oadmap_id\),
  KEY \idx_assigned_to\ (\ssigned_to\),
  CONSTRAINT \
oadmap_tasks_ibfk_1\ FOREIGN KEY (\
oadmap_id\) REFERENCES \product_roadmaps\ (\id\) ON DELETE CASCADE,
  CONSTRAINT \
oadmap_tasks_ibfk_2\ FOREIGN KEY (\ssigned_to\ ) REFERENCES \users\ (\id\) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table \
oadmap_tasks\ LOCK TABLES \ oadmap_tasks\ WRITE;

UNLOCK TABLES;

-- Table structure for table `roadmap_attachments`
DROP TABLE IF EXISTS `roadmap_attachments`;

CREATE TABLE `roadmap_attachments` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `roadmap_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_path` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
    `file_size` int DEFAULT NULL,
    `file_type` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `uploaded_by_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_roadmap_id` (`roadmap_id`),
    CONSTRAINT `roadmap_attachments_ibfk_1` FOREIGN KEY (`roadmap_id`) REFERENCES `product_roadmaps` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `roadmap_attachments`
LOCK TABLES `roadmap_attachments` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_lines`
DROP TABLE IF EXISTS `product_lines`;

CREATE TABLE `product_lines` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `description` text COLLATE utf8mb4_unicode_ci,
    `logo_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `website` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_lines`
LOCK TABLES `product_lines` WRITE;

UNLOCK TABLES;

-- Table structure for table `product_line_features`
DROP TABLE IF EXISTS `product_line_features`;

CREATE TABLE `product_line_features` (
    `id` int NOT NULL AUTO_INCREMENT,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `page_menu` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `feature_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `feature_description` text COLLATE utf8mb4_unicode_ci,
    `sort_order` int DEFAULT '0',
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_product_features_product_line_id` (`product_line_id`),
    KEY `idx_product_features_page_menu` (`page_menu`),
    CONSTRAINT `product_line_features_ibfk_1` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `product_line_features`
LOCK TABLES `product_line_features` WRITE;

UNLOCK TABLES;

-- Table structure for table `release_history`
DROP TABLE IF EXISTS `release_history`;

CREATE TABLE `release_history` (
    `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
    `release_date` date NOT NULL,
    `product_line_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `product_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
    `module_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `version` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
    `release_notes` text COLLATE utf8mb4_unicode_ci,
    `prd_link` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `manager_id` int DEFAULT NULL,
    `manager_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    `created_by` int DEFAULT NULL,
    `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_release_date` (`release_date`),
    KEY `idx_product_line_id` (`product_line_id`),
    KEY `idx_manager_id` (`manager_id`),
    CONSTRAINT `release_history_ibfk_1` FOREIGN KEY (`manager_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Dumping data for table `release_history`
LOCK TABLES `release_history` WRITE;

UNLOCK TABLES;