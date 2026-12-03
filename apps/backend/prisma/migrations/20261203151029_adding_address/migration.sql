-- AlterTable
ALTER TABLE `Location` ADD COLUMN `address` TEXT NULL;

-- AlterTable
ALTER TABLE `Onduty` ADD COLUMN `inAddress` TEXT NULL,
    ADD COLUMN `outAddress` TEXT NULL;
