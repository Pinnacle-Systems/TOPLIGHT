import { getConnection } from "../constants/dbConnection.js";
import { logServiceError } from "../utils/logger.js";
import { prisma_Connector } from "../config/prismaConfig.js";
import { mapOracleRows } from "../utils/oracleRows.js";

export async function getMoreDetails(req, res) {
  const IDCARD = req.query.Idcard;
  const COMPCODE = String(req.headers?.compcode).toUpperCase();
  const connection = await getConnection(res);
  try {
    const sql = ` select em.AADHAARNAME,em.DISABILITY,em.GENDER,em.LANGUAGE,ed.HOSTEL,ed.ESI,ed.PF,ed.IDCARD,to_char(ed.DOJ,'DD-MM-YYYY') DOJ,ed.SALBY,em.FNAME from HREMPLOYMAST em join HREMPLOYDETAILS ed  on ed.HREMPLOYMASTID=em.HREMPLOYMASTID join GTCOMPMAST gc on gc.GTCOMPMASTID=em.COMPCODE where ed.IDCARD=:IDCARD and  gc.COMPCODE=:COMPCODE`;

    const result = await connection.execute(sql, { IDCARD, COMPCODE });
    const transformedResult = mapOracleRows(result);

    return res.json({ statusCode: 0, data: transformedResult });
  } catch (err) {
    logServiceError("MisDashboardService:getMoreDetails", err, req);
    console.error("Error retrieving data:", err);
    res.status(500).json({ error: "Internal Server Error" });
  } finally {
    await connection?.close();
  }
}

export async function getUserMobData(req, res) {
  const GCOMPCODE = String(req?.headers?.compcode).toUpperCase();
  const Idcard = req.query.Idcard;
  const connection = await getConnection(res);
  try {
    const sql = `SELECT * FROM MOBUSERVIEW  where IDCARD=:Idcard and GCOMPCODE=:GCOMPCODE`;
    const fcm_data = await prisma_Connector?.user?.findUnique({
      where: { id_card: Idcard },
      select: { fcm: true, level: true },
    });

    const result = await connection.execute(sql, { GCOMPCODE, Idcard });
    console.log("" + result.rows);

    const transformedResult = mapOracleRows(result);

    return res.json({ statusCode: 0, data: { ...transformedResult, ...fcm_data } });
  } catch (err) {
    logServiceError("MisDashboardService:getUserMobData", err, req);
    console.error("Error retrieving data:", err);
    res.status(500).json({ error: "Internal Server Error" });
  } finally {
    await connection?.close();
  }
}
