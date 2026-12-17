import { prisma_Connector } from "../config/prismaConfig.js";
import { getConnection } from "../constants/dbConnection.js";
import bcrypt from "bcryptjs";
import { mapUser } from "../utils/responseMapper.js";
import {
    normalizePrismaCompany,
    normalizePrismaLeaveEntry,
    normalizePrismaLocation,
    normalizePrismaOnDuty,
    normalizePrismaOnDutyMaster,
    normalizePrismaPermissionEntry,
    normalizePrismaPermissionMaster,
    normalizePrismaRole,
    normalizePrismaRolePage,
    normalizePrismaSettings,
    normalizePrismaTracker,
    normalizePrismaUser,
    normalizePrismaUserLog,
    normalizePrismaVehicleKm,
    toSnakeCaseFields,
} from "../utils/prismaFieldMapper.js";
import { logServiceError } from "../utils/logger.js";


export async function get(req, res) {
    const connection = await getConnection(res)
    try {
        const result = await connection.execute(`
        select * from (select finyr  from GTFINANCIALYEAR order by finyr desc) finyr     
        where rownum <= 3
     `)
        let resp = result.rows.map(po => ({
            finYear: po[0]
        }))

        return res.json({ statusCode: 0, data: resp })
    }
    catch (err) {
        logServiceError('CommonMastersService:get', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}

export async function getBuyer(req, res) {
    const connection = await getConnection(res)
    try {
        const result = await connection.execute(`
        SELECT C.COMPCODE,COUNT(*) TOT FROM HREMPLOYMAST A 
JOIN HREMPLOYDETAILS B ON A.HREMPLOYMASTID = B.HREMPLOYMASTID
JOIN GTCOMPMAST C ON C.GTCOMPMASTID = A.COMPCODE
WHERE B.IDACTIVE = 'YES'
GROUP BY C.COMPCODE
     `)
        let resp = result.rows.map(po => ({
            buyerName: po[0]
        }))

        return res.json({ statusCode: 0, data: resp })
    }
    catch (err) {
        logServiceError('CommonMastersService:getBuyer', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}


export async function getMonthData(req, res) {
    const connection = await getConnection(res)
    try {
        const { filterYear, filterBuyer } = req.query;
        const result = await connection.execute(`
            SELECT A.PAYPERIOD FROM MONTHLYPAYFRQ A
              WHERE A.finyr = '${filterYear}' 
GROUP BY A.PAYPERIOD
      ORDER BY TO_DATE(A.PAYPERIOD, 'Month YYYY')        
     `)
        console.log(result, 'res');
        let resp = result.rows.map(po => ({
            month: po[0]
        }))

        return res.json({ statusCode: 0, data: resp })
    }
    catch (err) {
        logServiceError('CommonMastersService:getMonthData', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}

export async function getCompCodeData(req, res) {
    const connection = await getConnection(res)
    try {
        const { } = req.query;
        const sql =
            `
       SELECT C.COMPCODE,COUNT(*) TOT FROM HREMPLOYMAST A 
JOIN HREMPLOYDETAILS B ON A.HREMPLOYMASTID = B.HREMPLOYMASTID
JOIN GTCOMPMAST C ON C.GTCOMPMASTID = A.COMPCODE
WHERE B.IDACTIVE = 'YES'
GROUP BY C.COMPCODE`
        console.log(sql, '84');
        const result = await connection.execute(sql)
        let resp = result.rows.map(po => ({
            com: po[0]
        }))

        return res.json({ statusCode: 0, data: resp })
    }
    catch (err) {
        logServiceError('CommonMastersService:getCompCodeData', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}
const modelAliases = {
    onduty: "on_duty",
    onduty_master: "on_duty_master",
    vechilekm: "vechile_km",
};

const getModelName = (table) => {
    if (!table) return null;
    const snakeCaseName = String(table)
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .toLowerCase();
    return modelAliases[snakeCaseName] || snakeCaseName;
};

const getModel = (table) => {
    const modelName = getModelName(table);
    return modelName ? prisma_Connector?.[modelName] : null;
};

const normalizeModelResult = (table, result) => {
    const normalizers = {
        company_code: normalizePrismaCompany,
        leave_entry: normalizePrismaLeaveEntry,
        location: normalizePrismaLocation,
        on_duty: normalizePrismaOnDuty,
        on_duty_master: normalizePrismaOnDutyMaster,
        permission_entry: normalizePrismaPermissionEntry,
        permission_master: normalizePrismaPermissionMaster,
        role: normalizePrismaRole,
        role_on_page: normalizePrismaRolePage,
        settings: normalizePrismaSettings,
        trackers: normalizePrismaTracker,
        user: normalizePrismaUser,
        user_log: normalizePrismaUserLog,
        vechile_km: normalizePrismaVehicleKm,
    };
    const normalize = normalizers[getModelName(table)];
    return normalize ? normalize(result) : result;
};

function mapPayloadFields(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    const mapped = { ...obj };
    const aliases = {
        COMPCODE: "compCode",
        Idcard: "idCard",
        idcard: "idCard",
        username: "userName",
        ptype: "pType",
        GCOMP: "gComp",
    };
    for (const [source, target] of Object.entries(aliases)) {
        if (source in mapped) {
            mapped[target] = mapped[source];
            delete mapped[source];
        }
    }
    return toSnakeCaseFields(mapped);
}

export async function delete_Common_Data(req, res) {
    const COMPCODE = String(req?.headers?.compcode).toUpperCase();
    const onlywhere = req?.body?.onlywhere;
    const where = mapPayloadFields(req?.body?.where || {});
    const table = req?.body?.table;

    try {
        if (table && String(table).toLowerCase() === 'user') {
            const rawId = where.id || where.user_id || req?.body?.where?.id;
            const userId = Number(rawId);
            if (!userId) {
                return res.json({ status: 0, message: "Invalid user ID" });
            }

            const userRecord = normalizePrismaUser(await prisma_Connector.user.findUnique({
                where: { id: userId },
            }));
            if (!userRecord) {
                return res.json({ status: 0, message: "User not found" });
            }

            try {

                // Remove company allocations and settings for this user's idCard
                if (userRecord.idCard) {
                    await prisma_Connector.company_code.deleteMany({
                        where: { id_card: userRecord.idCard }
                    }).catch(() => {});
                    await prisma_Connector.settings.deleteMany({
                        where: { user_id: userRecord.idCard }
                    }).catch(() => {});
                }

                // Attempt hard delete
                const result = await prisma_Connector.user.delete({ where: { id: userId } });
                return res.json({
                    status: 1,
                    data: normalizePrismaUser(result),
                    message: "User deleted successfully",
                });
            } catch (deleteErr) {
        logServiceError('CommonMastersService:delete_Common_Data', deleteErr, req);
                console.warn('[delete_Common_Data] User hard delete failed, executing soft-delete:', deleteErr?.message);
                const result = normalizePrismaUser(await prisma_Connector.user.update({
                    where: { id: userId },
                    data: {
                        active: false,
                        user_name: `${userRecord.userName}_deleted_${Date.now()}`
                    }
                }));
                return res.json({ status: 1, data: result, message: "User deleted successfully" });
            }
        }

        const model = getModel(table);
        const queryWhere = onlywhere ? { ...where } : { comp_code: COMPCODE, ...where };
        const result = await model?.delete({ where: queryWhere });
        res.json({ status: 1, data: normalizeModelResult(table, result) });
    }
    catch (err) {
        logServiceError('CommonMastersService:delete_Common_Data', err, req);
        console.log(err);
        res.json({ status: 0, data: {}, error: err?.message });
    }
}


export async function Update_Common_Data_prisma(req, res) {
    const COMPCODE = String(req?.headers?.compcode).toUpperCase()
    const where = mapPayloadFields(req?.body?.where || {})
    const onlywhere = req?.body?.onlywhere
    const table = req?.body?.table
    const data = { ...req?.body?.data }
    const Comp_data = req?.body?.data?.Compcodes
    const user_updation = req?.body?.data?.user_updation

    if (data?.password) {
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(data?.password, saltRounds);
        data.password = hashedPassword;
    }

    if (Comp_data && user_updation) {
        const userTargetIdCard = data?.idCard || data?.Idcard;
        const userTargetGComp = data?.gComp || data?.GCOMP || COMPCODE;
        
        const delete_succesued = await prisma_Connector?.company_code?.deleteMany({
            where: { id_card: userTargetIdCard, g_comp: userTargetGComp }
        });

        if (delete_succesued?.count > 0 || delete_succesued?.count == 0) {
            try {
                const { GCOMP, gComp, user_updation, Compcodes, Companies, Idcard, idcard, username, otpemail, ...reset } = data;
                
                const normalizedCompanies = Array.isArray(Comp_data) ? Comp_data.map(item => ({
                    company_code: item.companyCode,
                    company_id: String(item.companyid || item.companyId || ''),
                    g_comp: item.GCOMP || item.gComp || userTargetGComp
                })) : [];

                const userUpdateData = {
                    ...mapPayloadFields(reset),
                    ...(userTargetIdCard ? { id_card: userTargetIdCard } : {}),
                    ...(username ? { user_name: username } : {}),
                    ...(otpemail ? { otp_email: otpemail } : {}),
                    companies: { create: normalizedCompanies }
                };

                const queryWhere = onlywhere ? { ...where } : { comp_code: COMPCODE, ...where };
                const model = getModel(table);
                const result = normalizePrismaUser(await model?.update({
                    data: userUpdateData,
                    where: queryWhere
                }));

                res.json({ status: 1, data: mapUser(result) });
            }
            catch (err) {
        logServiceError('CommonMastersService:Update_Common_Data_prisma', err, req);
                console.log(err);
                res.json({ status: 0, data: {} });
            }
        }
    } else {
        try {
            const model = getModel(table);
            const mappedData = mapPayloadFields(data);
            const queryWhere = onlywhere ? { ...where } : { comp_code: COMPCODE, ...where };
            const result = await model?.update({
                data: mappedData,
                where: queryWhere
            });

            const normalizedResult = normalizeModelResult(table, result);
            const responseData = (getModelName(table) === 'user') ? mapUser(normalizedResult) : normalizedResult;
            res.json({ status: 1, data: responseData });
        }
        catch (err) {
        logServiceError('CommonMastersService:Update_Common_Data_prisma', err, req);
            console.log(err);
            res.json({ status: 0, data: {} });
        }
    }
}

// ── Standard Descriptive Aliases ─────────────────────────────────────────────
export const getFinancialYears = get;
export const getBuyers = getBuyer;
export const getMonths = getMonthData;
export const getCompanyCodesData = getCompCodeData;
export const deleteCommonData = delete_Common_Data;
export const updateCommonData = Update_Common_Data_prisma;
