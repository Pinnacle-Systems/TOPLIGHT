/*
  Warnings:

  - You are about to drop the column `employeeId` on the `user` table. All the data in the column will be lost.
  - You are about to drop the column `expiresAt` on the `user` table. All the data in the column will be lost.
  - You are about to drop the column `verificationOtp` on the `user` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE `user` DROP COLUMN `employeeId`,
    DROP COLUMN `expiresAt`,
    DROP COLUMN `verificationOtp`;
