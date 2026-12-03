-- AlterTable
ALTER TABLE `location` ADD COLUMN `address` TEXT NULL;

-- AlterTable
ALTER TABLE `onduty` ADD COLUMN `inAddress` TEXT NULL,
    ADD COLUMN `outAddress` TEXT NULL;
