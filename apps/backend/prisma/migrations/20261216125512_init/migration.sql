-- CreateTable
CREATE TABLE `settings` (
    `setting_id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` VARCHAR(191) NOT NULL,
    `notification` BOOLEAN NULL,
    `bio_matrics` BOOLEAN NULL,
    `comp_code` VARCHAR(191) NULL,

    UNIQUE INDEX `settings_user_id_key`(`user_id`),
    PRIMARY KEY (`setting_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_name` VARCHAR(191) NOT NULL,
    `pic` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `otp_email` VARCHAR(191) NULL,
    `approval` VARCHAR(191) NOT NULL DEFAULT 'HOD',
    `password` VARCHAR(191) NULL,
    `id_card` VARCHAR(191) NULL,
    `role_id` VARCHAR(191) NULL,
    `otp` VARCHAR(191) NULL,
    `hod` VARCHAR(191) NULL,
    `hr` VARCHAR(191) NULL,
    `level` VARCHAR(191) NOT NULL DEFAULT 'user',
    `created_at` DATETIME(3) NULL DEFAULT CURRENT_TIMESTAMP(3),
    `active` BOOLEAN NOT NULL DEFAULT true,
    `is_all_party` BOOLEAN NOT NULL DEFAULT false,
    `is_admin` BOOLEAN NOT NULL DEFAULT false,
    `fcm` VARCHAR(191) NULL DEFAULT '',

    UNIQUE INDEX `user_user_name_key`(`user_name`),
    UNIQUE INDEX `user_id_card_key`(`id_card`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `on_duty` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `doc_id` VARCHAR(50) NOT NULL,
    `doc_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `id_card` VARCHAR(200) NOT NULL,
    `emp_name` VARCHAR(100) NULL,
    `hod` VARCHAR(191) NULL,
    `hr` VARCHAR(191) NULL,
    `start_vehicle_km` VARCHAR(191) NULL,
    `end_vehicle_km` VARCHAR(191) NULL,
    `approval_status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `user_id` VARCHAR(191) NULL,
    `others` VARCHAR(191) NULL,
    `group` VARCHAR(191) NOT NULL DEFAULT 'onduty',
    `in_time` VARCHAR(191) NULL,
    `out_time` VARCHAR(191) NULL,
    `in_out` VARCHAR(191) NOT NULL DEFAULT 'IN',
    `photo` VARCHAR(191) NULL,
    `reject_reason` VARCHAR(191) NULL,
    `comp_code` VARCHAR(191) NOT NULL,
    `updated_on` DATETIME(3) NULL,
    `in_location` VARCHAR(191) NULL,
    `in_latitude` VARCHAR(191) NULL,
    `in_longtiude` VARCHAR(191) NULL,
    `in_address` TEXT NULL,
    `vehicle_no` VARCHAR(191) NULL,
    `bunk` VARCHAR(191) NULL,
    `start_km` VARCHAR(191) NULL,
    `end_km` VARCHAR(191) NULL,
    `out_location` VARCHAR(191) NULL,
    `out_latitude` VARCHAR(191) NULL,
    `out_longtiude` VARCHAR(191) NULL,
    `out_address` TEXT NULL,
    `to_onduty` BOOLEAN NOT NULL DEFAULT false,
    `created_by` VARCHAR(191) NULL,
    `modified_by` VARCHAR(191) NULL,
    `reject_by` VARCHAR(191) NULL DEFAULT '',
    `approved_by` VARCHAR(191) NULL DEFAULT '',
    `create` INTEGER NOT NULL DEFAULT 0,
    `update` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `category` INTEGER NULL DEFAULT 1,

    UNIQUE INDEX `on_duty_doc_id_key`(`doc_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_code` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `id_card` VARCHAR(191) NOT NULL,
    `company_code` VARCHAR(191) NOT NULL,
    `g_comp` VARCHAR(191) NULL,
    `company_id` VARCHAR(191) NOT NULL,

    INDEX `company_code_id_card_idx`(`id_card`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_log` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user` VARCHAR(191) NULL,
    `mobile_name` VARCHAR(191) NULL,
    `date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `mobile_ip` VARCHAR(191) NULL,
    `type` VARCHAR(191) NOT NULL,
    `id_card` VARCHAR(191) NULL,
    `comp_code` VARCHAR(191) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permission_doc_id` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `count` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permission_master` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `active` VARCHAR(191) NOT NULL,
    `p_type` VARCHAR(191) NULL,
    `comp_code` VARCHAR(191) NOT NULL DEFAULT 'null',

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `on_duty_master` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `active` VARCHAR(191) NOT NULL,
    `comp_code` VARCHAR(191) NOT NULL DEFAULT 'null',

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `location` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `time_stamp` BIGINT NOT NULL,
    `accuracy` DOUBLE NULL,
    `speed` DOUBLE NULL,
    `bearing` DOUBLE NULL,
    `altitude` DOUBLE NULL,
    `provider` VARCHAR(191) NULL,
    `comp_code` VARCHAR(191) NULL,
    `user_id` VARCHAR(191) NULL,
    `doc_id` VARCHAR(191) NULL,
    `address` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permission_entry` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `created_on` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by` VARCHAR(191) NOT NULL,
    `modified_by` VARCHAR(191) NOT NULL,
    `modified_on` DATETIME(3) NULL DEFAULT CURRENT_TIMESTAMP(3),
    `group` VARCHAR(191) NOT NULL DEFAULT 'Permission',
    `is_cancelled` BOOLEAN NOT NULL DEFAULT false,
    `user_id` VARCHAR(191) NOT NULL,
    `comp_code` VARCHAR(191) NOT NULL,
    `doc_id` VARCHAR(191) NOT NULL,
    `doc_date` DATETIME(3) NOT NULL,
    `f_time` VARCHAR(191) NOT NULL,
    `t_time` VARCHAR(191) NOT NULL,
    `total_hrs` VARCHAR(191) NOT NULL,
    `mobile` VARCHAR(191) NULL,
    `create` INTEGER NOT NULL DEFAULT 0,
    `update` INTEGER NOT NULL DEFAULT 0,
    `approved_by` VARCHAR(191) NULL DEFAULT '',
    `reject_by` VARCHAR(191) NULL DEFAULT '',
    `permission_id` VARCHAR(191) NOT NULL,
    `user_name` VARCHAR(191) NULL DEFAULT '',
    `reason` VARCHAR(191) NULL,
    `approval_status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `hod` VARCHAR(191) NOT NULL,
    `hr` VARCHAR(191) NULL,
    `category` INTEGER NOT NULL DEFAULT 1,
    `reject_reason` VARCHAR(191) NULL,

    UNIQUE INDEX `permission_entry_doc_id_key`(`doc_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trackers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` VARCHAR(191) NULL,
    `is_live` BOOLEAN NOT NULL DEFAULT false,
    `comp_code` VARCHAR(191) NULL,
    `doc_id` VARCHAR(191) NULL,
    `emp_name` VARCHAR(191) NULL,
    `end_doc_id` VARCHAR(191) NULL,

    UNIQUE INDEX `trackers_user_id_key`(`user_id`),
    UNIQUE INDEX `trackers_doc_id_key`(`doc_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vechile_km` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `vehicle_no` VARCHAR(191) NULL,
    `comp_code` VARCHAR(191) NULL,
    `km` VARCHAR(191) NULL,

    UNIQUE INDEX `vechile_km_vehicle_no_key`(`vehicle_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `leave_entry` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `created_on` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by` VARCHAR(191) NOT NULL,
    `modified_by` VARCHAR(191) NOT NULL,
    `modified_on` DATETIME(3) NULL DEFAULT CURRENT_TIMESTAMP(3),
    `is_cancelled` BOOLEAN NOT NULL DEFAULT false,
    `user_id` VARCHAR(191) NOT NULL,
    `comp_code` VARCHAR(191) NOT NULL,
    `group` VARCHAR(191) NOT NULL DEFAULT 'Leave',
    `fin_year` VARCHAR(191) NOT NULL,
    `doc_id` VARCHAR(191) NOT NULL,
    `doc_date` DATETIME(3) NOT NULL,
    `from_date` DATETIME(3) NOT NULL,
    `to_date` DATETIME(3) NOT NULL,
    `total_days` DOUBLE NOT NULL,
    `hr` VARCHAR(191) NULL,
    `l_type` VARCHAR(191) NULL,
    `fl_type` VARCHAR(191) NULL,
    `tl_type` VARCHAR(191) NULL,
    `mobile` VARCHAR(191) NULL,
    `reason` VARCHAR(191) NULL,
    `approval_status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `approved_by` VARCHAR(191) NULL DEFAULT '',
    `reject_by` VARCHAR(191) NULL DEFAULT '',
    `hod` VARCHAR(191) NOT NULL,
    `leave_id` VARCHAR(191) NOT NULL,
    `create` INTEGER NOT NULL DEFAULT 0,
    `emp_name` VARCHAR(191) NULL,
    `update` INTEGER NOT NULL DEFAULT 0,
    `category` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `leave_entry_doc_id_key`(`doc_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `comp_code` VARCHAR(191) NOT NULL DEFAULT '',
    `active` VARCHAR(191) NOT NULL DEFAULT 'Yes',
    `default_role` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `role_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_on_page` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `role_id` INTEGER NULL,
    `role_name` VARCHAR(191) NOT NULL,
    `read` BOOLEAN NOT NULL DEFAULT false,
    `create` BOOLEAN NOT NULL DEFAULT false,
    `edit` BOOLEAN NOT NULL DEFAULT false,
    `link` VARCHAR(191) NOT NULL,
    `delete` BOOLEAN NOT NULL DEFAULT false,
    `is_default` BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `_permission_entryTouser` (
    `A` INTEGER NOT NULL,
    `B` INTEGER NOT NULL,

    UNIQUE INDEX `_permission_entryTouser_AB_unique`(`A`, `B`),
    INDEX `_permission_entryTouser_B_index`(`B`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `settings` ADD CONSTRAINT `settings_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id_card`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user` ADD CONSTRAINT `user_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `role`(`name`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `on_duty` ADD CONSTRAINT `on_duty_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `on_duty` ADD CONSTRAINT `on_duty_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `on_duty` ADD CONSTRAINT `on_duty_modified_by_fkey` FOREIGN KEY (`modified_by`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `on_duty` ADD CONSTRAINT `on_duty_category_fkey` FOREIGN KEY (`category`) REFERENCES `on_duty_master`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_code` ADD CONSTRAINT `company_code_id_card_fkey` FOREIGN KEY (`id_card`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `permission_entry` ADD CONSTRAINT `permission_entry_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `permission_entry` ADD CONSTRAINT `permission_entry_modified_by_fkey` FOREIGN KEY (`modified_by`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `permission_entry` ADD CONSTRAINT `permission_entry_category_fkey` FOREIGN KEY (`category`) REFERENCES `permission_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `permission_entry` ADD CONSTRAINT `permission_entry_hod_fkey` FOREIGN KEY (`hod`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `permission_entry` ADD CONSTRAINT `permission_entry_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_entry` ADD CONSTRAINT `leave_entry_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_entry` ADD CONSTRAINT `leave_entry_modified_by_fkey` FOREIGN KEY (`modified_by`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_entry` ADD CONSTRAINT `leave_entry_hod_fkey` FOREIGN KEY (`hod`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_entry` ADD CONSTRAINT `leave_entry_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id_card`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_entry` ADD CONSTRAINT `leave_entry_category_fkey` FOREIGN KEY (`category`) REFERENCES `permission_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_on_page` ADD CONSTRAINT `role_on_page_role_name_fkey` FOREIGN KEY (`role_name`) REFERENCES `role`(`name`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `_permission_entryTouser` ADD CONSTRAINT `_permission_entryTouser_A_fkey` FOREIGN KEY (`A`) REFERENCES `permission_entry`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `_permission_entryTouser` ADD CONSTRAINT `_permission_entryTouser_B_fkey` FOREIGN KEY (`B`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
