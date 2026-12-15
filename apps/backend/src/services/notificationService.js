import { prisma_Connector } from "../config/prismaConfig.js";
import { mapPermission, mapLeave, mapOnduty } from "../utils/responseMapper.js";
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
        const mappedEmployeeWhere = { userId: { in: employeeIds } };
        const result = await prisma_Connector?.permissionEntry?.findMany({
            where: {
                compCode: COMPCODE,
                approvalStatus: 'pending',
                create: 1,
                ...mappedEmployeeWhere,
            },
            include: {
                userData: { select: { email: true, userName: true, idCard: true } },
                categoryData: { select: { id: true, name: true, pType: true } },
            },
        });

        const result_Leave = await prisma_Connector?.leaveEntry?.findMany({
            where: {
                compCode: COMPCODE,
                approvalStatus: 'pending',
                create: 1,
                ...mappedEmployeeWhere,
            },
            include: {
                userData: { select: { email: true, userName: true, idCard: true } },
                categoryData: { select: { id: true, name: true, pType: true } },
            },
        });

        const ondutyWhere = {
            compCode: COMPCODE,
            approvalStatus: 'pending',
            create: 1,
            ...(canViewCompanyOnduties ? {} : mappedEmployeeWhere),
        };
        const onduty_request = await prisma_Connector?.onduty?.findMany({
            where: ondutyWhere,
            include: {
                userData: { select: { email: true, userName: true, idCard: true } },
                categoryData: { select: { id: true, name: true } },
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

        const mappedPermission = (result || []).map(mapPermission);
        const mappedLeave = (result_Leave || []).map(mapLeave);
        const mappedOnduty = (onduty_request || []).map(mapOnduty);

        return res.json({ statusCode: 0, data: [...mappedPermission, ...mappedLeave, ...mappedOnduty, ...mappedAttendance] });
    } catch (err) {
        logServiceError('NotificationService:getPermissionRequest', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
}


export async function getDocId(req, res) {
    console.log(req);

    try {
        const result = await (prisma_Connector.permissionDocId || prisma_Connector.permissionDocID).findFirst({})
        res.json({ status: 1, data: result })
    }
    catch (err) {
        logServiceError('NotificationService:getDocId', err, req);
        console.log(err);
    }

}



export async function requestPermission(req, res) {
    const data = req?.body?.data
    try {
        const result = await prisma_Connector.permissionEntry.create({ data: data })
        res.json({ status: 1, data: result })
    }
    catch (err) {
        logServiceError('NotificationService:requestPermission', err, req);
        console.log(err);

    }

}

// ── Standard Descriptive Aliases ─────────────────────────────────────────────
export const getPendingApprovalRequests = getPermissionRequest;
export const getPermissionDocId = getDocId;
export const submitPermissionRequest = requestPermission;






