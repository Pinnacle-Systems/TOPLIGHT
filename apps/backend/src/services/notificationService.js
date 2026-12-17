import { prisma_Connector } from "../config/prismaConfig.js";
import { mapPermission, mapLeave, mapOnduty } from "../utils/responseMapper.js";
import {
    normalizePrismaLeaveEntry,
    normalizePrismaOnDuty,
    normalizePrismaPermissionEntry,
    toSnakeCaseFields,
} from "../utils/prismaFieldMapper.js";
import { logServiceError } from "../utils/logger.js";
import { getConnection } from "../constants/dbConnection.js";
import {
    fetchAttendanceApprovalItemsForRequester,
    getApprovalRequesterScope,
} from "./attendanceService.js";



export async function getPermissionRequest(req, res) {
    const requesterId = String(req?.headers?.idcard || '').trim();
    const COMPCODE = String(req?.headers?.compcode || '').toUpperCase();
    if (!requesterId) return res.json({ statusCode: 0, data: [] });

    try {
        const requesterScope = await getApprovalRequesterScope(requesterId);
        if (!requesterScope.requester) return res.json({ statusCode: 0, data: [] });
        const employeeIds = Array.isArray(requesterScope.employeeIds)
            ? [...new Set(requesterScope.employeeIds.map(id => String(id || '').trim()).filter(Boolean))]
            : [];
        const canViewAllEmployees = Boolean(
            requesterScope.requester.isAdmin ||
            String(requesterScope.requester.level || '').toLowerCase() === 'admin'
        );
        if (!canViewAllEmployees && employeeIds.length === 0) {
            return res.json({ statusCode: 0, data: [] });
        }

        const canViewCompanyOnduties = canViewAllEmployees;
        const mappedEmployeeWhere = { user_id: { in: employeeIds } };
        const result = await prisma_Connector?.permission_entry?.findMany({
            where: {
                comp_code: COMPCODE,
                approval_status: 'pending',
                create: 1,
                ...mappedEmployeeWhere,
            },
            include: {
                user_data: { select: { email: true, user_name: true, id_card: true } },
                category_data: { select: { id: true, name: true, p_type: true } },
            },
        });

        const result_Leave = await prisma_Connector?.leave_entry?.findMany({
            where: {
                comp_code: COMPCODE,
                approval_status: 'pending',
                create: 1,
                ...mappedEmployeeWhere,
            },
            include: {
                user_data: { select: { email: true, user_name: true, id_card: true } },
                category_data: { select: { id: true, name: true, p_type: true } },
            },
        });

        const ondutyWhere = {
            comp_code: COMPCODE,
            approval_status: 'pending',
            create: 1,
            ...(canViewCompanyOnduties ? {} : mappedEmployeeWhere),
        };
        const onduty_request = await prisma_Connector?.on_duty?.findMany({
            where: ondutyWhere,
            include: {
                user_data: { select: { email: true, user_name: true, id_card: true } },
                category_data: { select: { id: true, name: true } },
            },
        });

        // 4. Attendance requests from PSSATT
        let mappedAttendance = [];
        let conn = null;
        try {
            conn = await getConnection();
            if (conn) {
                mappedAttendance = await fetchAttendanceApprovalItemsForRequester(conn, {
                    COMPCODE,
                    requesterId,
                    requesterScope: { ...requesterScope, employeeIds },
                });
            }
        } catch (connErr) {
            console.warn('[NotificationService] Attendance query warning:', connErr?.message);
        } finally {
            await conn?.close();
        }

        const mappedPermission = (result || []).map(entry => mapPermission(normalizePrismaPermissionEntry(entry)));
        const mappedLeave = (result_Leave || []).map(entry => mapLeave(normalizePrismaLeaveEntry(entry)));
        const mappedOnduty = (onduty_request || []).map(entry => mapOnduty(normalizePrismaOnDuty(entry)));

        return res.json({ statusCode: 0, data: [...mappedPermission, ...mappedLeave, ...mappedOnduty, ...mappedAttendance] });
    } catch (err) {
        logServiceError('NotificationService:getPermissionRequest', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
}


export async function requestPermission(req, res) {
    const data = req?.body?.data
    try {
        const result = await prisma_Connector.permission_entry.create({ data: toSnakeCaseFields(data) })
        res.json({ status: 1, data: normalizePrismaPermissionEntry(result) })
    }
    catch (err) {
        logServiceError('NotificationService:requestPermission', err, req);
        console.log(err);

    }

}

// ── Standard Descriptive Aliases ─────────────────────────────────────────────
export const getPendingApprovalRequests = getPermissionRequest;
export const submitPermissionRequest = requestPermission;






