CREATE TABLE `onduty_oracle_sync_outbox` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `doc_id` VARCHAR(50) NOT NULL,
    `comp_code` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `payload` JSON NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `attempt_count` INTEGER NOT NULL DEFAULT 0,
    `next_retry_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_error` TEXT NULL,
    `synced_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `onduty_oracle_sync_outbox_status_next_retry_at_id_idx`(`status`, `next_retry_at`, `id`),
    INDEX `onduty_oracle_sync_outbox_doc_id_comp_code_id_idx`(`doc_id`, `comp_code`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
