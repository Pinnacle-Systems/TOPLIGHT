-- TopLight: data load from the old mobile_tl dump (data only, no schema).
--
-- Run AFTER `prisma migrate deploy`, against an empty database:
--   mysql -u <user> -p <database> < legacyData.sql
--
-- Everything runs in one transaction: if any statement fails, nothing is inserted.
-- PermissionMaster, OndutyMaster and User use INSERT IGNORE because prisma/seed.js creates
-- "Others" / "Admin" with the same ids; all other tables use a plain INSERT (run once).
-- Not included: Location and UserLog (emulator logs), Settings (empty in the dump).

SET NAMES utf8mb4;
START TRANSACTION;

-- PermissionMaster (4 rows)
INSERT IGNORE INTO `PermissionMaster` (`id`, `name`, `active`, `pType`, `compCode`) VALUES
  (1, 'Others', 'y', 'permission', 'all'),
  (2, 'OTHERS', 'Yes', 'permission', 'TLT'),
  (4, 'EMERCENCY PERMISSION', 'Yes', 'permission', 'TLT'),
  (5, 'CASUAL LEAVE', 'Yes', 'leave', 'TLT');

-- OndutyMaster (4 rows)
INSERT IGNORE INTO `OndutyMaster` (`id`, `name`, `active`, `compCode`) VALUES
  (1, 'Others', 'y', 'all'),
  (2, 'OTHERS', 'Yes', 'SUPERADMIN'),
  (3, 'ONDUTY', 'Yes', 'TLT'),
  (4, 'COMPANY VISIT', 'Yes', 'TLT');

-- PermissionDocId (1 rows)
INSERT INTO `PermissionDocId` (`id`, `count`) VALUES
  (1, 1057);

-- Role (5 rows)
INSERT INTO `Role` (`id`, `name`, `compCode`, `active`, `defaultRole`) VALUES
  (2, 'USER@TLT', 'TLT', 'Yes', 0),
  (4, 'HOD@PSS', 'PSS', 'Yes', 0),
  (6, 'ADMIN@TLT', 'TLT', 'Yes', 0),
  (7, 'HR@SUPERADMIN', 'SUPERADMIN', 'Yes', 0),
  (8, 'HR@PSS', 'PSS', 'Yes', 0);

-- RoleOnPage (67 rows)
INSERT INTO `RoleOnPage` (`id`, `roleId`, `roleName`, `read`, `create`, `edit`, `link`, `delete`, `isDefault`) VALUES
  (11, 2, 'USER@TLT', 1, 1, 1, 'LOGIN', 1, 1),
  (12, 2, 'USER@TLT', 1, 1, 1, 'HOME', 1, 1),
  (13, 2, 'USER@TLT', 0, 0, 0, 'DashBoard', 0, 0),
  (14, 2, 'USER@TLT', 1, 1, 1, 'map', 1, 1),
  (15, 2, 'USER@TLT', 1, 1, 1, 'SPLASH', 1, 1),
  (16, 2, 'USER@TLT', 1, 1, 1, 'pentry', 1, 1),
  (24, 2, 'USER@TLT', 1, 1, 1, 'logs', 1, 1),
  (25, 2, 'USER@TLT', 1, 1, 1, 'uinfo', 1, 1),
  (26, 2, 'USER@TLT', 1, 1, 1, 'onduty', 1, 1),
  (27, 2, 'USER@TLT', 1, 1, 1, 'lentry', 1, 1),
  (28, 2, 'USER@TLT', 1, 1, 1, 'onduty_master', 1, 1),
  (29, 2, 'USER@TLT', 1, 1, 1, 'settings', 1, 1),
  (30, 2, 'USER@TLT', 1, 1, 1, 'm_permission', 1, 1),
  (31, 2, 'USER@TLT', 1, 1, 1, 'Att', 1, 1),
  (32, 2, 'USER@TLT', 1, 1, 1, 'p_approval', 1, 1),
  (33, 2, 'USER@TLT', 1, 1, 1, 'l_approval', 1, 1),
  (34, 2, 'USER@TLT', 1, 1, 1, 'USERANDROLES', 1, 1),
  (250, 6, 'ADMIN@TLT', 1, 1, 1, 'LOGIN', 1, 1),
  (251, 6, 'ADMIN@TLT', 1, 1, 1, 'HOME', 1, 1),
  (252, 6, 'ADMIN@TLT', 1, 1, 1, 'DashBoard', 1, 1),
  (253, 6, 'ADMIN@TLT', 1, 1, 1, 'map', 1, 1),
  (254, 6, 'ADMIN@TLT', 1, 1, 1, 'SPLASH', 1, 1),
  (255, 6, 'ADMIN@TLT', 1, 1, 1, 'uinfo', 1, 1),
  (256, 6, 'ADMIN@TLT', 1, 1, 1, 'logs', 1, 1),
  (257, 6, 'ADMIN@TLT', 1, 1, 1, 'report', 1, 1),
  (258, 6, 'ADMIN@TLT', 1, 1, 1, 'm_permission', 1, 1),
  (259, 6, 'ADMIN@TLT', 1, 1, 1, 'lentry', 1, 1),
  (260, 4, 'HOD@PSS', 1, 1, 1, 'LOGIN', 1, 1),
  (261, 4, 'HOD@PSS', 1, 1, 1, 'HOME', 1, 1),
  (262, 4, 'HOD@PSS', 0, 0, 0, 'DashBoard', 0, 0),
  (263, 4, 'HOD@PSS', 1, 1, 1, 'map', 1, 1),
  (264, 4, 'HOD@PSS', 1, 1, 1, 'SPLASH', 1, 1),
  (265, 4, 'HOD@PSS', 0, 0, 0, 'm_permission', 0, 0),
  (266, 4, 'HOD@PSS', 1, 1, 1, 'ATTENDANCEREPORT', 1, 1),
  (267, 4, 'HOD@PSS', 1, 1, 1, 'settings', 1, 1),
  (268, 4, 'HOD@PSS', 1, 1, 1, 'onduty_master', 1, 1),
  (269, 4, 'HOD@PSS', 1, 1, 1, 'onduty_report', 1, 1),
  (270, 4, 'HOD@PSS', 1, 1, 1, 'lentry', 1, 1),
  (271, 4, 'HOD@PSS', 1, 1, 1, 'onduty', 1, 1),
  (272, 4, 'HOD@PSS', 1, 1, 1, 'report', 1, 1),
  (273, 4, 'HOD@PSS', 1, 1, 1, 'USERANDROLES', 1, 1),
  (274, 4, 'HOD@PSS', 0, 0, 0, 'leave_report', 0, 0),
  (275, 4, 'HOD@PSS', 0, 0, 0, 'per_report', 0, 0),
  (276, 4, 'HOD@PSS', 1, 1, 1, 'onduty_approval', 1, 1),
  (277, 4, 'HOD@PSS', 0, 0, 0, 'p_approval', 0, 0),
  (278, 4, 'HOD@PSS', 0, 0, 0, 'pentry', 0, 0),
  (279, 4, 'HOD@PSS', 0, 0, 0, 'l_approval', 0, 0),
  (280, 4, 'HOD@PSS', 1, 1, 1, 'uinfo', 1, 1),
  (281, 4, 'HOD@PSS', 1, 1, 1, 'logs', 1, 1),
  (297, 4, 'HOD@PSS', 1, 1, 1, 'Att', 1, 1),
  (298, 4, 'HOD@PSS', 1, 1, 1, 'attendance_approval', 1, 1),
  (299, 4, 'HOD@PSS', 1, 1, 1, 'att_approval', 1, 1),
  (282, 8, 'HR@PSS', 1, 1, 1, 'LOGIN', 1, 1),
  (283, 8, 'HR@PSS', 1, 1, 1, 'SPLASH', 1, 1),
  (284, 8, 'HR@PSS', 0, 0, 0, 'pentry', 0, 0),
  (285, 8, 'HR@PSS', 1, 1, 1, 'l_approval', 1, 1),
  (286, 8, 'HR@PSS', 1, 1, 1, 'p_approval', 1, 1),
  (287, 8, 'HR@PSS', 1, 1, 1, 'onduty_approval', 1, 1),
  (288, 8, 'HR@PSS', 1, 1, 1, 'report', 1, 1),
  (289, 8, 'HR@PSS', 1, 1, 1, 'onduty_report', 1, 1),
  (290, 8, 'HR@PSS', 1, 1, 1, 'm_permission', 1, 1),
  (291, 8, 'HR@PSS', 1, 1, 1, 'ATTENDANCEREPORT', 1, 1),
  (292, 8, 'HR@PSS', 1, 1, 1, 'per_report', 1, 1),
  (293, 8, 'HR@PSS', 1, 1, 1, 'leave_report', 1, 1),
  (294, 8, 'HR@PSS', 1, 1, 1, 'HOME', 1, 1),
  (295, 8, 'HR@PSS', 1, 1, 1, 'attendance_approval', 1, 1),
  (296, 8, 'HR@PSS', 1, 1, 1, 'att_approval', 1, 1);

-- User (9 rows)
INSERT IGNORE INTO `User` (`id`, `userName`, `pic`, `email`, `otpEmail`, `approval`, `password`, `idCard`, `roleId`, `otp`, `hod`, `hr`, `level`, `verificationOtp`, `expiresAt`, `createdAt`, `active`, `employeeId`, `isAllParty`, `isAdmin`, `fcm`) VALUES
  (1, 'Admin', NULL, NULL, NULL, 'HOD', '$2b$10$Fpvd4Tg1OyvFI3z9KeYTueT8WBMauLRNhJAVUPFCfUNY68wXv4MfO', 'ADMIN001', NULL, NULL, NULL, NULL, 'admin', NULL, NULL, '2026-10-26 09:06:09.206', 1, NULL, 0, 1, ''),
  (3, 'test', NULL, 'arun112002@123@gmail.com', 'arun112002@123@gmail.com', 'BOTH', '$2b$10$uewwGTzVw1vr6CI1K6R6Duh4Pbfwu.BSHKkzJR4d2yYYzK10ebXhm', '1448', 'USER@TLT', NULL, '100003', '100002', 'user', NULL, NULL, '2026-10-27 04:19:25.034', 1, NULL, 0, 0, ''),
  (9, 'aravind1', NULL, '', '', 'BOTH', '$2b$10$Zh52AOG5zWF/j7T2qyY17OgzbipXMVfR5iSNKlhitMzDRS77HTDkq', '100003', 'HOD@PSS', NULL, '100003', '100005', 'hod', NULL, NULL, '2026-10-27 07:43:43.536', 1, NULL, 0, 0, ''),
  (13, 'user1', NULL, 'user@gmail.com', 'user@gmail.com', 'BOTH', '$2b$10$oDXfpia79B6svZilkbNPwOTugDGle7Q/iHcbh0MilifLXEuOcrY6G', '383', 'USER@TLT', NULL, '16', '16', 'user', NULL, NULL, '2026-10-28 12:53:53.562', 1, NULL, 0, 0, ''),
  (14, 'hod', NULL, NULL, '', 'BOTH', '$2b$10$7S9zeVQs2.75NSWNREczle4N2BFnx1tgrZp.goXQ6HKtMe0ROH3fC', '16', NULL, NULL, '16', '16', 'hod', NULL, NULL, '2026-10-28 12:55:01.794', 1, NULL, 0, 0, ''),
  (15, 'siva', NULL, '', '', 'BOTH', '$2b$10$x7cdfHEyCC6oeAhyU93g9.V1E32ghjgIdh9rqTUojD2rwhJ95B/5K', '300', 'HOD@PSS', NULL, '100003', '100004', 'hod', NULL, NULL, '2026-10-29 05:38:33.479', 1, NULL, 0, 0, ''),
  (16, 'hr_100004_1793337476087', NULL, NULL, NULL, 'HOD', NULL, '100004', NULL, NULL, NULL, NULL, 'hr', NULL, NULL, '2026-10-30 05:17:56.091', 1, NULL, 0, 0, ''),
  (17, 'user2', NULL, '', '', 'BOTH', '$2b$10$CRm9gOrkRlPCctmZvJnxa.2AB1VpS6HlIIuh/zCvvYk2rVHj3NiW.', '181', 'USER@TLT', NULL, '300', '249', 'user', NULL, NULL, '2026-10-30 05:25:20.937', 1, NULL, 0, 0, ''),
  (19, 'hr', NULL, NULL, '', 'HOD', '$2b$10$RSxrBZa7QFqT5L.eeXtikeYlin0mE8ghFZEP0IsQnd7rcmzGtn/42', '249', 'HR@PSS', NULL, NULL, NULL, 'hr', NULL, NULL, '2026-10-31 13:02:25.486', 1, NULL, 0, 0, '');

-- CompanyCode (9 rows)
INSERT INTO `CompanyCode` (`id`, `idCard`, `companyCode`, `gComp`, `companyId`) VALUES
  (2, '1448', 'PSS', 'PSS', '1752551022714'),
  (3, '100003', 'PSS', 'PSS', '1752551022714'),
  (5, '383', 'PSS', 'PSS', '1752551022714'),
  (6, '16', 'PSS', 'PSS', '1752551022714'),
  (13, '249', 'PSS', 'PSS', '1752551022714'),
  (14, '181', 'PSS', 'PSS', '1752551022714'),
  (15, '300', 'PSS', 'PSS', '1752551022714'),
  (17, '100003', 'PSS', 'PSS', '1752551022714'),
  (18, '100003', 'PSS', 'PSS', '1752551022714');

-- Trackers (5 rows)
INSERT INTO `Trackers` (`id`, `userId`, `isLive`, `compCode`, `docId`, `empName`, `endDocId`) VALUES
  (1, '1448', 0, 'TLT', NULL, 'KRISHNAVENI', ''),
  (2, '383', 0, 'TLT', NULL, 'SELVARAJ R', ''),
  (3, '16', 0, 'TLT', NULL, 'MOHAMED SALEEM', ''),
  (4, '300', 0, 'TLT', NULL, 'SIVA KUMAR M.', ''),
  (5, '181', 0, 'TLT', NULL, 'KAILASAM  P', '');

-- Vechilekm (5 rows)
INSERT INTO `Vechilekm` (`id`, `vehicleNo`, `compCode`, `km`) VALUES
  (1, '1448', 'TLT', '0'),
  (2, '383', 'TLT', '0'),
  (3, '16', 'TLT', '0'),
  (4, '300', 'TLT', '0'),
  (5, '181', 'TLT', '0');

-- LeaveEntry (5 rows)
INSERT INTO `LeaveEntry` (`id`, `createdOn`, `createdBy`, `modifiedBy`, `modifiedOn`, `isCancelled`, `userId`, `compCode`, `group`, `finYear`, `docId`, `docDate`, `fromDate`, `toDate`, `totalDays`, `hr`, `lType`, `flType`, `tlType`, `mobile`, `reason`, `approvalStatus`, `approvedBy`, `rejectBy`, `hod`, `leaveId`, `create`, `empName`, `update`, `category`) VALUES
  (1, '2026-10-31 11:58:44.369', '300', '300', '2026-10-31 11:58:44.369', 0, '300', 'TLT', 'Leave', '2025', 'TLT/LEV-000001', '2026-10-31 12:00:00.000', '2026-10-31 12:00:00.000', '2026-10-31 12:00:00.000', 1, '100004', 'CL', 'Full Day', 'Full Day', '9543538718', 'RESE', 'pending', '', '', '100003', '020c90d8-b5cc-41e5-bb75-7a37b3938624', 0, 'SIVA KUMAR M.', 0, 5),
  (2, '2026-10-31 12:23:15.426', '300', '300', '2026-10-31 12:23:15.426', 0, '300', 'TLT', 'Leave', '2025', 'TLT/LEV-000002', '2026-10-31 12:00:00.000', '2026-10-31 12:00:00.000', '2026-11-01 12:00:00.000', 2, '100004', 'CL', 'Full Day', 'Full Day', '9543538718', 'TEST', 'pending', '', '', '100003', '0dc6e812-9e13-419a-86b4-3b48e91cb2d3', 1, 'SIVA KUMAR M.', 0, 5),
  (3, '2026-10-31 12:29:44.601', '181', '181', '2026-10-31 12:29:44.601', 0, '181', 'TLT', 'Leave', '2025', 'TLT/LEV-000003', '2026-10-31 12:00:00.000', '2026-10-31 12:00:00.000', '2026-10-31 12:00:00.000', 1, '300', 'CL', 'Full Day', 'Full Day', '9344222634', 'LEAVE', 'rejected', '', '300', '300', 'fc569cae-09d5-4ddb-9170-8a1105342d16', 1, 'KAILASAM  P', 0, 5),
  (4, '2026-11-02 11:59:04.734', '181', '181', '2026-11-02 11:59:04.734', 0, '181', 'TLT', 'Leave', '2025', 'TLT/LEV-000004', '2026-11-02 12:00:00.000', '2026-11-02 12:00:00.000', '2026-11-17 12:00:00.000', 16, '249', 'CL', 'Full Day', 'Full Day', '9344222634', 'Default test', 'approved', '249', '', '300', 'fcaa37c0-b810-48f7-ba0a-9bf8127a78f9', 1, 'KAILASAM  P', 1, 5),
  (5, '2026-11-03 09:16:48.530', '181', '181', '2026-11-03 09:16:48.530', 0, '181', 'TLT', 'Leave', '2025', 'TLT/LEV-000005', '2026-11-03 12:00:00.000', '2026-11-03 12:00:00.000', '2026-11-30 12:00:00.000', 28, '249', 'CL', 'Full Day', 'Full Day', '9344222634', 'REMARKS', 'pending', '', '', '300', '1369df14-9c29-4902-b47b-c42e5d5d7133', 1, 'KAILASAM  P', 0, 5);

-- PermissionEntry (19 rows)
INSERT INTO `PermissionEntry` (`id`, `createdOn`, `createdBy`, `modifiedBy`, `modifiedOn`, `group`, `isCancelled`, `userId`, `compCode`, `docId`, `docDate`, `fTime`, `tTime`, `totalHrs`, `mobile`, `create`, `update`, `approvedBy`, `rejectBy`, `permissionId`, `userName`, `reason`, `approvalStatus`, `hod`, `hr`, `category`, `rejectReason`) VALUES
  (3, '2026-10-27 09:49:00.661', '1448', '1448', '2026-10-27 09:49:00.661', 'Permission', 0, '1448', 'TLT', 'PER-000003', '2026-10-27 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '8525944401', 1, 1, '', '100003', '179309454066058', 'KRISHNAVENI', 'fsdfsdfsdf', 'rejected', '100003', '100002', 2, NULL),
  (4, '2026-10-27 09:55:38.688', '1448', '1448', '2026-10-27 09:55:38.688', 'Permission', 0, '1448', 'TLT', 'PER-000004', '2026-10-27 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '8525944401', 1, 1, '', '100003', '179309493868776', 'KRISHNAVENI', 'NEW TOKEN', 'rejected', '100003', '100002', 2, NULL),
  (5, '2026-10-28 12:51:06.239', '100003', '100003', '2026-10-28 12:51:06.239', 'Permission', 0, '100003', 'TLT', 'PER-000005', '2026-10-28 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', NULL, 1, 0, '', '', '179319186623773', 'aravind1', 'NEW ENTRY', 'pending', '100003', '100005', 4, NULL),
  (6, '2026-10-30 05:17:56.433', '300', '300', '2026-10-30 05:17:56.433', 'Permission', 0, '300', 'TLT', 'PER-000006', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9543538718', 1, 0, '', '', '179333747643056', 'SIVA KUMAR M.', 'TEST', 'pending', '100003', '100004', 2, NULL),
  (7, '2026-10-30 07:18:42.037', '300', '300', '2026-10-30 07:18:42.037', 'Permission', 0, '300', 'TLT', 'PER-000007', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9543538718', 1, 0, '', '', '179334472203597', 'SIVA KUMAR M.', 'TEST', 'pending', '100003', '100004', 2, NULL),
  (8, '2026-10-30 07:21:24.551', '181', '181', '2026-10-30 07:21:24.551', 'Permission', 0, '181', 'TLT', 'PER-000008', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, '', '300', '179334488455067', 'KAILASAM  P', 'BNI TEST', 'rejected', '300', '300', 2, NULL),
  (9, '2026-10-30 09:34:48.156', '300', '300', '2026-10-30 09:34:48.156', 'Permission', 0, '300', 'TLT', 'PER-000009', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9543538718', 1, 0, '', '', '179335288815524', 'SIVA KUMAR M.', 'P', 'pending', '100003', '100004', 4, NULL),
  (10, '2026-10-30 11:29:15.306', '300', '300', '2026-10-30 11:29:15.306', 'Permission', 0, '300', 'TLT', 'PER-000010', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9543538718', 1, 0, '', '', '179335975530411', 'SIVA KUMAR M.', 'SERVER', 'pending', '100003', '100004', 4, NULL),
  (11, '2026-10-30 11:29:33.509', '300', '300', '2026-10-30 11:29:33.509', 'Permission', 0, '300', 'TLT', 'PER-000011', '2026-10-21 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9543538718', 1, 0, '', '', '179335977350782', 'SIVA KUMAR M.', 'PERMISSION', 'pending', '100003', '100004', 2, NULL),
  (12, '2026-10-30 11:33:05.151', '181', '181', '2026-10-30 11:33:05.151', 'Permission', 0, '181', 'TLT', 'PER-000012', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, '', '300', '179335998514932', 'KAILASAM  P', 'NEW', 'rejected', '300', '300', 4, NULL),
  (13, '2026-10-30 11:47:43.965', '181', '181', '2026-10-30 11:47:43.965', 'Permission', 0, '181', 'TLT', 'PER-000013', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, '', '300', '179336086396273', 'KAILASAM  P', 'TEST', 'rejected', '300', '300', 4, NULL),
  (14, '2026-10-30 12:17:44.050', '181', '181', '2026-10-30 12:17:44.050', 'Permission', 0, '181', 'TLT', 'PER-000014', '2026-10-30 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, '300', '', '179336266404794', 'KAILASAM  P', 'TEST', 'approved', '300', '300', 4, NULL),
  (15, '2026-10-31 04:53:27.882', '181', '181', '2026-10-31 04:53:27.882', 'Permission', 0, '181', 'TLT', 'PER-000015', '2026-10-31 12:00:00.000', '08:00 AM', '10:00 AM', '2h 0m', '9344222634', 1, 0, '', '', '179342240787962', 'KAILASAM  P', 'sdsdfsdfsdfsd', 'pending', '300', '300', 2, NULL),
  (16, '2026-10-31 07:08:33.643', '181', '181', '2026-10-31 07:08:33.643', 'Permission', 0, '181', 'TLT', 'PER-000016', '2026-10-31 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, NULL, '300', '179343051363958', 'KAILASAM  P', 'REASON', 'rejected', '300', '300', 4, 'REJECT'),
  (17, '2026-10-31 11:51:38.285', '181', '181', '2026-10-31 11:51:38.285', 'Permission', 0, '181', 'TLT', 'PER-000017', '2026-10-31 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, NULL, '300', '179344749828328', 'KAILASAM  P', 'TEST', 'rejected', '300', '300', 4, 'REJECTED'),
  (18, '2026-10-31 11:54:24.229', '181', '181', '2026-10-31 11:54:24.229', 'Permission', 0, '181', 'TLT', 'PER-000018', '2026-10-31 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, NULL, '300', '179344766422717', 'KAILASAM  P', 'PERMISSION TEST', 'rejected', '300', '300', 4, 'REJECT'),
  (19, '2026-10-31 13:12:39.697', '181', '181', '2026-10-31 13:12:39.697', 'Permission', 0, '181', 'TLT', 'PER-000019', '2026-10-31 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, '249', NULL, '179345235969410', 'KAILASAM  P', 'TEST', 'approved', '300', '249', 4, NULL),
  (20, '2026-11-03 09:17:33.601', '181', '181', '2026-11-03 09:17:33.601', 'Permission', 0, '181', 'TLT', 'PER-000020', '2026-11-03 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 1, NULL, '249', '179369745359912', 'KAILASAM  P', 'TEST PERMISSION', 'rejected', '300', '249', 4, '[['),
  (21, '2026-11-17 11:29:30.892', '181', '181', '2026-11-17 11:29:30.892', 'Permission', 0, '181', 'TLT', 'PER-000021', '2026-11-17 12:00:00.000', '09:00 AM', '10:00 AM', '1h 0m', '9344222634', 1, 0, '', '', '179491497089161', 'KAILASAM  P', 'REMARKS', 'pending', '300', '249', 2, NULL);

-- Onduty (24 rows)
INSERT INTO `Onduty` (`id`, `docId`, `docDate`, `idCard`, `empName`, `hod`, `hr`, `startVehicleKm`, `endVehicleKm`, `approvalStatus`, `userId`, `others`, `group`, `inTime`, `outTime`, `inOut`, `photo`, `rejectReason`, `compCode`, `updatedOn`, `inLocation`, `inLatitude`, `inLongtiude`, `vehicleNo`, `bunk`, `startKm`, `endKm`, `outLocation`, `outLatitude`, `outLongtiude`, `toOnduty`, `createdBy`, `modifiedBy`, `rejectBy`, `approvedBy`, `create`, `update`, `createdAt`, `updatedAt`, `category`) VALUES
  (35, 'TLT/OND-001034', '2026-10-31 11:47:10.363', '181', 'KAILASAM  P', '300', '300', '0', '0', 'rejected', '181', 'CHECK', 'onduty', '17:17:13', '17:17:17', 'OUT', '1793447233036-206249468-TLT_KAILASAM__P_onduty.jpg', 'TEST', 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '300', '', 1, 1, '2026-10-31 11:47:13.824', '2026-10-31 11:48:44.918', 3),
  (36, 'TLT/OND-001035', '2026-11-02 04:42:27.046', '181', 'KAILASAM  P', '300', '249', '0', NULL, 'pending', '181', 'New test', 'onduty', '10:12:02', '10:12:12', 'OUT', '1793594521590-960524376-TLT_KAILASAM__P_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Parkway, Mountain View, CA 94043', '37.4219983', '-122.084', 1, NULL, NULL, '', '', 1, 1, '2026-11-02 04:42:02.454', '2026-11-02 04:42:13.680', 3),
  (37, 'TLT/OND-001036', '2026-11-02 04:43:02.399', '181', 'KAILASAM  P', '300', '249', '0', '0', 'approved', '181', 'TEST', 'onduty', '10:12:37', '10:12:40', 'OUT', '1793594556580-13053021-TLT_KAILASAM__P_onduty.jpg', '', 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '249', 1, 1, '2026-11-02 04:42:37.324', '2026-11-03 05:06:18.340', 3),
  (38, 'TLT/OND-001037', '2026-11-02 11:57:00.805', '181', 'KAILASAM  P', '300', '249', '0', '0', 'rejected', '181', 'TEST', 'onduty', '17:27:06', '17:28:05', 'OUT', '1793620625350-22302160-TLT_KAILASAM__P_onduty.jpg', 'Reject', 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '249', '', 1, 1, '2026-11-02 11:57:06.273', '2026-11-03 05:06:10.802', 3),
  (39, 'TLT/OND-001038', '2026-11-17 11:26:44.236', '181', 'KAILASAM  P', '300', '249', '0', NULL, 'pending', '181', 'TEST', 'onduty', '16:56:29', '16:56:37', 'OUT', '1794914788575-94075213-TLT_KAILASAM__P_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Parkway, Mountain View, CA 94043', '37.4219983', '-122.084', 1, NULL, NULL, '', '', 1, 1, '2026-11-17 11:26:29.503', '2026-11-17 11:26:38.094', 3),
  (40, 'TLT/OND-001039', '2026-11-17 11:27:08.106', '181', 'KAILASAM  P', '300', '249', '0', '0', 'pending', '181', 'REMARKS', 'onduty', '16:56:52', '16:56:54', 'OUT', '1794914812255-60884759-TLT_KAILASAM__P_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-17 11:26:52.956', '2026-11-17 11:26:57.496', 3),
  (41, 'TLT/OND-001040', '2026-11-21 06:08:37.583', '383', 'SELVARAJ R', '16', '16', '0', '0', 'pending', '383', 'test', 'onduty', '11:38:34', '11:39:02', 'OUT', '1795241313975-876708224-TLT_SELVARAJ_R_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-21 06:08:34.834', '2026-11-21 06:10:06.862', 3),
  (42, 'TLT/OND-001041', '2026-11-21 06:10:32.504', '383', 'SELVARAJ R', '16', '16', '0', NULL, 'pending', '383', 'test2', 'onduty', '11:40:29', '11:40:33', 'OUT', '1795241428655-726924497-TLT_SELVARAJ_R_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Parkway, Mountain View, CA 94043', '37.4219983', '-122.084', 1, NULL, NULL, '', '', 1, 1, '2026-11-21 06:10:29.432', '2026-11-21 06:10:34.331', 3),
  (43, 'TLT/OND-001042', '2026-11-21 06:11:04.135', '383', 'SELVARAJ R', '16', '16', '0', '0', 'pending', '383', 'Another duty', 'onduty', '11:41:01', '11:41:04', 'OUT', '1795241460293-104404987-TLT_SELVARAJ_R_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-21 06:11:01.049', '2026-11-21 06:11:06.680', 3),
  (44, 'TLT/OND-001043', '2026-11-21 07:26:04.863', '383', 'SELVARAJ R', '16', '16', '0', '0', 'pending', '383', 'Reached', 'onduty', '12:56:01', '12:56:04', 'OUT', '1795245961058-688316446-TLT_SELVARAJ_R_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-21 07:26:01.847', '2026-11-21 07:31:43.777', 3),
  (45, 'TLT/OND-001044', '2026-11-21 07:34:45.244', '383', 'SELVARAJ R', '16', '16', '0', '0', 'pending', '383', 'testing purpose', 'onduty', '13:04:42', '13:04:44', 'OUT', '1795246481442-840793521-TLT_SELVARAJ_R_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-21 07:34:42.243', '2026-11-21 07:34:47.499', 3),
  (46, 'TLT/OND-001045', '2026-11-21 07:38:17.309', '383', 'SELVARAJ R', '16', '16', '0', '0', 'pending', '383', 'TEST', 'onduty', '13:08:14', '13:08:16', 'OUT', '1795246693450-341245272-TLT_SELVARAJ_R_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-21 07:38:14.116', '2026-11-21 07:39:02.393', 3),
  (47, 'TLT/OND-001046', '2026-11-21 07:41:20.012', '383', 'SELVARAJ R', '16', '16', '0', NULL, 'pending', '383', 'Remarks Test', 'onduty', '13:11:16', '13:11:21', 'OUT', '1795246876156-102750321-TLT_SELVARAJ_R_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Parkway, Mountain View, CA 94043', '37.4219983', '-122.084', 1, NULL, NULL, '', '', 1, 1, '2026-11-21 07:41:16.803', '2026-11-21 07:41:22.060', 3),
  (48, 'TLT/OND-001047', '2026-11-23 04:21:24.140', '300', 'SIVA KUMAR M.', '100003', '100004', '0', '0', 'pending', '300', 'TEST', 'onduty', '09:51:29', '09:51:38', 'OUT', '1795407688734-508694692-TLT_SIVA_KUMAR_M._onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-23 04:21:29.527', '2026-11-23 04:21:42.523', 3),
  (49, 'TLT/OND-001048', '2026-11-23 07:37:11.736', '300', 'SIVA KUMAR M.', '100003', '100004', '0', NULL, 'pending', '300', 'TEST', 'onduty', '13:07:15', '11:54:47', 'OUT', '1795419434787-692623088-TLT_SIVA_KUMAR_M._onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Parkway, Mountain View, CA 94043', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-23 07:37:15.807', '2026-11-24 06:24:48.335', 4),
  (50, 'TLT/OND-001049', '2026-11-23 07:57:16.652', '1448', 'KRISHNAVENI', '100003', '100002', '0', '0', 'pending', '1448', 'TEST', 'onduty', '13:27:20', '15:09:28', 'OUT', '1795420639769-303704928-TLT_KRISHNAVENI_onduty.jpg', NULL, 'TLT', NULL, 'Amphitheatre Parkway, Mountain View, Santa Clara County, California, 94043, United States', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-23 07:57:20.695', '2026-11-23 09:39:32.675', 3),
  (51, 'TLT/OND-001050', '2026-11-23 09:39:55.884', '1448', 'KRISHNAVENI', '100003', '100002', '0', '0', 'pending', '1448', 'test', 'onduty', '15:09:50', '15:12:18', 'OUT', '1795426789621-275989767-TLT_KRISHNAVENI_onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-23 09:39:50.179', '2026-11-23 09:42:22.580', 3),
  (52, 'TLT/OND-001051', '2026-11-23 09:45:32.816', '1448', 'KRISHNAVENI', '100003', '100002', '0', '0', 'pending', '1448', 'TEST', 'onduty', '15:15:26', '15:15:29', 'OUT', '1795427126389-29047067-TLT_KRISHNAVENI_onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-23 09:45:27.061', '2026-11-23 09:52:51.718', 3),
  (53, 'TLT/OND-001052', '2026-11-23 09:55:05.316', '1448', 'KRISHNAVENI', '100003', '100002', '0', '0', 'pending', '1448', 'TEST', 'onduty', '15:24:59', '15:27:51', 'OUT', '1795427698886-447421715-TLT_KRISHNAVENI_onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-23 09:54:59.495', '2026-11-23 09:58:27.332', 3),
  (54, 'TLT/OND-001053', '2026-11-23 11:39:32.840', '181', 'KAILASAM  P', '300', '249', '0', '0', 'pending', '181', 'DURATION MY ', 'onduty', '17:09:36', '17:09:48', 'OUT', '1795433975564-862728183-TLT_KAILASAM__P_onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-23 11:39:36.554', '2026-11-23 11:40:01.914', 3),
  (55, 'TLT/OND-001054', '2026-11-24 06:26:00.286', '300', 'SIVA KUMAR M.', '100003', '100004', '0', '0', 'pending', '300', 'TEST', 'onduty', '11:56:04', '11:56:09', 'OUT', '1795501563661-952708771-TLT_SIVA_KUMAR_M._onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Parkway, Mountain View, CA 94043', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Parkway, Mountain View, CA 94043', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-24 06:26:04.525', '2026-11-24 06:26:11.879', 4),
  (56, 'TLT/OND-001055', '2026-11-24 07:03:31.865', '300', 'SIVA KUMAR M.', '100003', '100004', '0', '0', 'pending', '300', 'TEST', 'onduty', '12:33:38', '12:34:19', 'OUT', '1795503817362-365667035-TLT_SIVA_KUMAR_M._onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-24 07:03:38.831', '2026-11-24 07:04:23.691', 3),
  (57, 'TLT/OND-001056', '2026-11-24 07:07:26.523', '300', 'SIVA KUMAR M.', '100003', '100004', '0', '0', 'pending', '300', 'ONDUTY  TEST', 'onduty', '12:37:32', '12:38:59', 'OUT', '1795504051883-359393487-TLT_SIVA_KUMAR_M._onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-24 07:07:32.508', '2026-11-24 07:09:56.381', 3),
  (58, 'TLT/OND-001057', '2026-11-24 07:11:24.248', '300', 'SIVA KUMAR M.', '100003', '100004', '0', '0', 'pending', '300', 'TEST', 'onduty', '12:41:30', '12:47:09', 'OUT', '1795504289608-303478149-TLT_SIVA_KUMAR_M._onduty.jpg', NULL, 'TLT', NULL, '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', '', '', '0', '0', '1600 Amphitheatre Pkwy, Mountain View, CA 94043, USA', '37.4219983', '-122.084', 0, NULL, NULL, '', '', 1, 1, '2026-11-24 07:11:30.235', '2026-11-24 07:17:15.338', 3);

COMMIT;
