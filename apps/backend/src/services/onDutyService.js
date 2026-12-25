import { prisma_Connector } from "../config/prismaConfig.js";
import fs from "fs"
import path from "path";
import formatDateToOracle from "../utils/oracleDateFormat.js";
import { getConnection } from "../constants/dbConnection.js";
import { generateUniqueId_Number } from "../utils/idGenerator.js";
import { compressedFilePaths, jsonFilePaths } from "../utils/paths.js";
import { mapOnduty as mapOndutyFields, mapOndutyeSingle, mapOndutyMaster, mapOndutyMasterList } from "../utils/responseMapper.js";
import {
  normalizePrismaLeaveEntry,
  normalizePrismaLocation,
  normalizePrismaOnDuty,
  normalizePrismaOnDutyMaster,
  normalizePrismaPermissionEntry,
  normalizePrismaTracker,
  normalizePrismaUser,
  normalizePrismaVehicleKm,
  toSnakeCaseFields,
} from "../utils/prismaFieldMapper.js";
import { logServiceError } from "../utils/logger.js";
import { mapOracleRows } from "../utils/oracleRows.js";
import {
  getCurrentIstDateRange,
  getIstDateRange,
} from "../utils/istDateRange.js";
import {
  parseIstDateTime,
  serializeIstDateValues,
} from "../utils/istDateTime.js";
import {
  buildOnDutyPunchLocations,
  mergeLocationHistoryRecords,
  sortHistoryPoints,
} from "../utils/locationHistoryUtils.js";
import {
  enqueueOndutyOracleWrite,
  submitOndutyOracleWrite,
} from "./ondutyOracleSync.js";
import {
  getHighestOracleOndutyDocIdCount,
  getNextOndutyDocIdPreview,
  getNextAvailableOndutyDocId,
  oracleOndutyDocIdExists,
} from "./ondutyDocId.js";
import {
  validateOndutyInLocation,
  validateOndutyOutLocation,
  readOptionalOndutyOutLocation,
  validStoredCoordinatePair,
  ONDUTY_LOCATION_ERROR,
} from "./ondutyLocationValidation.js";

import { promises as fsp } from 'fs';
import fetch from "node-fetch";
import { gunzipSync } from 'fflate';
import { getIO } from "../sockets/socketHandler.js";

const geocodeCache = new Map();

function mapOnduty(row) {
  return serializeIstDateValues(mapOndutyFields(row));
}

function getCurrentDayRange(now = new Date()) {
  const { startOfDay, endExclusive } = getCurrentIstDateRange(now);
  return { gte: startOfDay, lt: endExclusive };
}

export function buildOnDutyDateWhere(dateRange) {
  const range = { gte: dateRange.gte, lt: dateRange.lt };
  return {
    OR: [
      { doc_date: range },
      { created_at: range },
    ],
  };
}

function getCurrentOndutyDateWhere(now = new Date()) {
  return buildOnDutyDateWhere(getCurrentDayRange(now));
}

async function withOracleConnection(callback) {
  const connection = await getConnection();
  try {
    return await callback(connection);
  } finally {
    try {
      await connection.close();
    } catch (error) {
      logServiceError('OnDutyService:closeOracleConnection', error);
    }
  }
}

async function getAddressFromCoords(lat, lon) {
  if (!lat || !lon) return null;
  const nLat = Number(lat);
  const nLon = Number(lon);
  if (isNaN(nLat) || isNaN(nLon) || (nLat === 0 && nLon === 0)) return null;

  // Use coordinate key with ~100m grid for caching
  const cacheKey = `${nLat.toFixed(3)},${nLon.toFixed(3)}`;
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  let address = null;

  // 1. Try TomTom Reverse Geocode
  try {
    const tomtomKey = process.env.TOMTOM_API_KEY;
    if (tomtomKey) {
      const url = `https://api.tomtom.com/search/2/reverseGeocode/${nLat},${nLon}.json?key=${tomtomKey}&radius=50&language=en-US`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const best = data.addresses?.[0]?.address;
        if (best) {
          const street = `${best?.streetNumber || ''} ${best?.streetName || ''}`.trim();
          const municipality = best?.municipality || best?.countrySubdivision || '';
          const rawAddr = best?.freeformAddress || (street ? `${street}, ${municipality}` : municipality);
          const clean = String(rawAddr || '').trim().replace(/^,\s*/, '');
          if (clean && clean !== 'Unknown' && clean !== ', Unknown') {
            address = clean;
          }
        }
      }
    }
  } catch (e) {
    console.warn('[getAddressFromCoords] TomTom reverse geocode error:', e?.message);
  }

  // 2. Fallback to OpenStreetMap Nominatim if TomTom didn't resolve
  if (!address) {
    try {
      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${nLat}&lon=${nLon}&zoom=18&addressdetails=1`;
      const res = await fetch(nomUrl, {
        headers: { 'User-Agent': 'TopLight-MobileApp/1.0' },
      });
      if (res.ok) {
        const nomData = await res.json();
        if (nomData?.display_name) {
          address = nomData.display_name;
        }
      }
    } catch (nomErr) {
      console.warn('[getAddressFromCoords] Nominatim reverse geocode error:', nomErr?.message);
    }
  }

  // 3. Fallback to coordinate label
  if (!address) {
    address = `Near ${nLat.toFixed(4)}, ${nLon.toFixed(4)}`;
  }

  if (address) {
    if (geocodeCache.size > 1000) {
      const firstKey = geocodeCache.keys().next().value;
      geocodeCache.delete(firstKey);
    }
    geocodeCache.set(cacheKey, address);
  }

  return address;
}

export async function get__Onduty(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  const hod = req.query?.hod;
  const id = req.query?.id;
  try {
    let requestedDateWhere = null;
    const requestedDate = String(req?.query?.date || '').trim();
    if (requestedDate) {
      try {
        const { startOfDay, endExclusive } = getIstDateRange(requestedDate);
        requestedDateWhere = buildOnDutyDateWhere({
          gte: startOfDay,
          lt: endExclusive,
        });
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        return res.status(400).json({ status: 0, message: 'Date must be a valid YYYY-MM-DD date.' });
      }
    }

    const requesterId = String(req?.headers?.idcard || '').trim();
    const requester = hod && requesterId
      ? await prisma_Connector.user.findFirst({
        where: { id_card: requesterId },
        select: { level: true, is_admin: true },
      })
      : null;
    const normalizedRequester = normalizePrismaUser(requester);
    const canViewCompanyOnduties = Boolean(
      normalizedRequester?.isAdmin || String(normalizedRequester?.level || '').toLowerCase() === 'admin'
    );
    let where;
    if (!hod) {
      where = { comp_code: COMPCODE, user_id: id, create: 1 };
    } else if (canViewCompanyOnduties) {
      where = { comp_code: COMPCODE, create: 1 };
    } else {
      where = { comp_code: COMPCODE, OR: [{ hod }, { hr: hod }], create: 1 };
    }

    if (requestedDateWhere) {
      where = { AND: [where, requestedDateWhere] };
    }

    const result = await prisma_Connector.on_duty.findMany({
      where,
      include: {
        user_data: { select: { user_name: true, id_card: true } },
        created_by_user: { select: { user_name: true, id_card: true } },
        modified_by_user: { select: { user_name: true, id_card: true } }
      }
    });
    res.json({ status: 1, data: (result || []).map(entry => mapOnduty(normalizePrismaOnDuty(entry))) });
  }
  catch (err) {
    logServiceError('OnDutyService:get__Onduty', err, req);
    console.error(err);

    res.json({ status: 0, data: [] });
  }
}




export async function get__Onduty_edit(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  try {
    const result = await prisma_Connector.on_duty.findMany({ where: { comp_code: COMPCODE } });
    res.json({ status: 1, data: (result || []).map(entry => mapOnduty(normalizePrismaOnDuty(entry))) });
  }
  catch (err) {
    logServiceError('OnDutyService:get__Onduty_edit', err, req);
    console.error(err);

    res.json({ status: 0, data: [] });
  }
}



export async function get__vechilekm(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase()
  const VEHICLENO = req.query?.VEHICLENO
  // const id=req.query?.id
  try {
    const result = await prisma_Connector.vechile_km.findFirst({
      where: { comp_code: COMPCODE, vehicle_no: VEHICLENO },
    });
    res.json({ status: 1, data: normalizePrismaVehicleKm(result) })
  }
  catch (err) {
    logServiceError('OnDutyService:get__vechilekm', err, req);
    console.error(err);

  }
}




export async function get__Vechile(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  const currentIstDate = getCurrentIstDateRange().date;
  const where = req?.query?.where ? JSON.parse(req?.query?.where) : undefined;
  console.log("where", where);

  let connection = null;
  try {
    connection = await getConnection(res);
    if (!connection) return;

    const sql = `
             SELECT ROWNUM SNO, AA.*
             FROM (
                SELECT D.VEHICLENO "vechileno", D.VEHICLENAME||' - '|| D.VEHICLENO "vechilename", D.VEHINCHARGE USEDBY
                FROM GTINSURANCE A
                JOIN GTINSURANCEDET B ON A.GTINSURANCEID=B.GTINSURANCEID
                JOIN GTINSDESCMAST C ON B.DESCOFINSASSET=C.GTINSDESCMASTID
                LEFT JOIN HRVEHMAST D ON B.VEHICLENO=D.HRVEHMASTID
                JOIN GTINSCOMPMAST E ON B.INSUREDBY=E.GTINSCOMPMASTID
                JOIN GTCOMPMAST F ON A.COMPGROUP=F.COMPCODE
                WHERE F.COMPCODE=:COMPCODE
                  AND B.VALIDTO >= TO_DATE(:CURRENT_IST_DATE, 'YYYY-MM-DD')
             ) AA
        `;

    const oracleResult = await connection.execute(sql, { COMPCODE, CURRENT_IST_DATE: currentIstDate });
    const transformedResult = mapOracleRows(oracleResult);

    return res.json({ statusCode: 0, data: serializeIstDateValues(transformedResult) });
  }
  catch (err) {
    logServiceError('OnDutyService:get__Vechile', err, req);
    if (err.errorNum === 942 || err.code === 'ORA-00942') {
      console.warn(`[get__Vechile] Vehicle/insurance tables not found in Oracle schema (ORA-00942) for ${COMPCODE}. Returning empty vehicle list.`);
    } else {
      console.error('get__Vechile error:', err);
    }
    return res.json({ statusCode: 0, data: [] });
  }
  finally {
    try {
      await connection?.close();
    } catch (_) { }
  }
}

export async function getPermissionRequest(req, res) {

  const hod = req?.query?.hod
  const emp = req?.query?.emp



  const COMPCODE = String(req?.headers?.compcode).toUpperCase()
  if (hod) {
    try {
      const result = (await prisma_Connector?.permission_entry?.findMany({
        where: { comp_code: COMPCODE, hod, approval_status: "pending", AND: { create: 1 } }, include: {
          user_data: {
            select: {
              email: true, user_name: true, id_card: true
            }
          }
        },
      })).map(normalizePrismaPermissionEntry);

      const result_Leave = (await prisma_Connector?.leave_entry?.findMany({
        where: { comp_code: COMPCODE, hod, approval_status: "pending", AND: { create: 1 } }, include: {
          user_data: {
            select: {
              email: true, user_name: true, id_card: true
            }
          }
        },
      })).map(normalizePrismaLeaveEntry);

      console.log([...result, ...result_Leave]);

      return res.json({ statusCode: 0, data: [...result, ...result_Leave] })
    }
    catch (err) {
      logServiceError('OnDutyService:getPermissionRequest', err, req);
      console.error('Error retrieving data:', err);
      res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
    }
  } else if (emp) {
    return res.json({ statusCode: 0, data: [] })
  }
}


async function get_last_Row_Onduty(COMPCODE) {
  const result = await prisma_Connector.on_duty.findFirst({
    orderBy: {
      id: 'desc',
    },
    select: {
      id: true,
    }, where: { comp_code: COMPCODE }
  })

  return result
}

// ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ INTERNAL HELPER FOR ATOMIC SEQUENCES ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬
// Returns { count: number, docid: string }
export async function getDocId(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  const Idcard = String(req?.headers?.idcard);

  try {
    // 1. Return existing active session docid if found
    const activeSession = normalizePrismaOnDuty(await prisma_Connector.on_duty.findFirst({
      where: {
        comp_code: COMPCODE,
        id_card: Idcard,
        in_out: 'IN',
        approval_status: { in: ['pending', 'approved'] },
        ...getCurrentOndutyDateWhere(),
      },
      orderBy: { id: 'desc' },
    }));

    if (activeSession) {
      return res.json({
        status: 1,
        data: {
          activeSession: true,
          docId: activeSession.docId,
          docid: activeSession.docId,
          docDate: serializeIstDateValues({ docDate: activeSession.docDate }).docDate,
          inOut: activeSession.inOut,
        },
      });
    }

    const [localCountRows, oracleCount] = await Promise.all([
      prisma_Connector.$queryRawUnsafe(
        `SELECT COALESCE(
           MAX(CAST(SUBSTRING_INDEX(doc_id, '-', -1) AS UNSIGNED)),
           999
         ) AS max_count
         FROM on_duty
         WHERE comp_code = ?
           AND doc_id LIKE CONCAT(?, '/OND-%')`,
        COMPCODE,
        COMPCODE,
      ),
      withOracleConnection(connection =>
        getHighestOracleOndutyDocIdCount(connection, COMPCODE)
      ),
    ]);
    const localCount = Number(localCountRows?.[0]?.max_count ?? 999);
    if (!Number.isSafeInteger(localCount) || localCount < 0) {
      throw new Error('MySQL did not return a valid OnDuty DocID high-water mark');
    }
    const preview = getNextOndutyDocIdPreview(COMPCODE, localCount, oracleCount);

    return res.json({
      status: 1,
      data: preview,
    });

  } catch (err) {
    logServiceError('OnDutyService:getDocId', err, req);
    console.error('getDocId Error:', err);
    return res.status(500).json({ status: 0, message: 'Error generating DocID preview' });
  }
}


export async function getIn(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  const Idcard = String(req?.headers?.idcard);

  try {
    const result = normalizePrismaOnDuty(await prisma_Connector.on_duty.findFirst({
      orderBy: {
        id: 'desc',
      },
      include: { user_data: true },
      where: {
        comp_code: COMPCODE,
        id_card: Idcard,
        in_out: "IN",
        OR: [
          { approval_status: "approved" },
          { approval_status: "pending" },
        ],
        AND: [getCurrentOndutyDateWhere()],
      }
    }));

    // Return the stored departure location as-is; reads must not backfill it.
    res.json({ status: 1, data: mapOnduty(result) });
  }
  catch (err) {
    logServiceError('OnDutyService:getIn', err, req);
    console.error('getIn Error:', err);
    return res.status(500).json({
      status: 0,
      message: 'Failed to fetch active OnDuty session',
    });
  }
}

function buildPrismaData(body, photoname, in_time) {
  const {
    category,
    userId,
    hod,
    hr,
    empName,
    empname,
    others,
    vechileno,
    vehicleNo,
    start_km,
    startKm,
    bunk,
    Svechilekm,
    startVehicleKm,
    Evechilekm,
    endVehicleKm,
    in_location,
    inLocation,
    in_latitude,
    inLatitude,
    in_longtiude,
    inLongtiude,
    docdate,
    docDate,
    group,
    to_onduty,
    toOnduty,
  } = body;

  const data = {
    hod: hod ?? null,
    hr: hr ?? null,
    empName: empName ?? empname ?? null,
    others: others ?? null,
    vehicleNo: vehicleNo ?? vechileno ?? null,
    startKm: startKm ?? (start_km != null ? String(start_km) : null),
    bunk: bunk ?? null,
    startVehicleKm: startVehicleKm ?? (Svechilekm != null ? String(Svechilekm) : null),
    endVehicleKm: endVehicleKm ?? (Evechilekm != null ? String(Evechilekm) : null),
    inLocation: inLocation ?? in_location ?? null,
    inLatitude: inLatitude ?? (in_latitude != null ? String(in_latitude) : null),
    inLongtiude: inLongtiude ?? (in_longtiude != null ? String(in_longtiude) : null),
    inAddress: body.inAddress ?? body.in_address ?? null,
    outLocation: body.outLocation ?? body.out_location ?? null,
    outLatitude: body.outLatitude ?? (body.out_latitude != null ? String(body.out_latitude) : null),
    outLongtiude: body.outLongtiude ?? (body.out_longtiude != null ? String(body.out_longtiude) : null),
    outAddress: body.outAddress ?? body.out_address ?? null,
    docDate: parseIstDateTime(docDate ?? docdate ?? new Date()),
    group: group ?? 'onduty',
    toOnduty: toOnduty === true || toOnduty === 'true' || to_onduty === true || to_onduty === 'true',
    photo: photoname ? String(photoname).trim() : null,
    inTime: in_time ?? null,
    ...(userId != null ? { userId: String(userId) } : {}),
    ...(category != null && !isNaN(Number(category)) ? { category: Number(category) } : {}),
  };

  return data;
}

export async function requestOnduty(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  const photoPath = req?.file?.path;
  const photoname = req?.file?.filename;

  const cleanupFile = () => {
    if (photoPath && fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
  };

  let prismaRecord = null;
  let mysqlSaved = false;

  try {
    const { category, create, docid, docCount, level } = req.body || {};

    // 1. Validate
    if (!category || !create) {
      cleanupFile();
      return res.status(400).json({ status: 0, message: 'Category and create fields are required.' });
    }

    let docDate;
    try {
      docDate = parseIstDateTime(req.body?.docDate ?? req.body?.docdate ?? new Date());
    } catch {
      cleanupFile();
      return res.status(400).json({ status: 0, message: 'OnDuty date must be a valid IST date or timestamp.' });
    }

    // Reject missing, stale, inaccurate or unresolved location before any DB write.
    const location = validateOndutyInLocation(req.body);
    if (!location) {
      cleanupFile();
      return res.status(400).json({ status: 0, message: ONDUTY_LOCATION_ERROR });
    }

    const approvalType = String(req.body.approval || 'HOD').toUpperCase();
    const hodVal = req.body.hod && String(req.body.hod).trim() !== '' && req.body.hod !== 'null' && req.body.hod !== '0' ? String(req.body.hod).trim() : null;
    const hrVal = req.body.hr && String(req.body.hr).trim() !== '' && req.body.hr !== 'null' && req.body.hr !== '0' ? String(req.body.hr).trim() : null;

    if (approvalType === 'BOTH' && level !== 'admin') {
      if (!hodVal && !hrVal) {
        cleanupFile();
        return res.status(400).json({ status: 0, message: "Reporting HOD Not Assigned" });
      }
      if (!hodVal) {
        cleanupFile();
        return res.status(400).json({ status: 0, message: "Reporting HOD Not Assigned" });
      }
      if (!hrVal) {
        cleanupFile();
        return res.status(400).json({ status: 0, message: "Reporting HR is not assigned to your profile in User Control. Dual approval requires an HR." });
      }
    } else if (approvalType === 'HR' && level !== 'admin') {
      if (!hrVal && !hodVal) {
        cleanupFile();
        return res.status(400).json({ status: 0, message: "Reporting HR is not assigned to your profile. Please contact your administrator to assign an HR in User Control before submitting." });
      }
    } else {
      if (!hodVal && level !== 'admin') {
        cleanupFile();
        return res.status(400).json({ status: 0, message: "Reporting HOD Not Assigned" });
      }
    }

    const in_time = formatDateToOracle(new Date()).split(' ')[1];

    // Never resolve location again or substitute coordinates from previous trips.
    // The validated fix overrides both payload naming conventions in the mapper.
    const prismaData = {
      ...buildPrismaData({ ...req.body, docDate }, photoname, in_time),
      ...location,
      outLocation: null,
      outAddress: null,
      outLatitude: null,
      outLongtiude: null,
    };

    // Defensive FK check: verify userId exists in MySQL User table to prevent P2003
    if (prismaData.userId) {
      const userExists = await prisma_Connector.user.findFirst({
        where: { id_card: String(prismaData.userId) },
        select: { id_card: true },
      });
      if (!userExists) {
        console.warn(`[requestOnduty] Warning: userId '${prismaData.userId}' not found in MySQL User table. Setting to null for MySQL record.`);
        delete prismaData.userId;
      }
    }

    // Defensive FK check: verify category exists in OndutyMaster table to prevent P2003
    if (prismaData.category) {
      const categoryExists = await prisma_Connector.on_duty_master.findUnique({
        where: { id: prismaData.category },
        select: { id: true },
      });
      if (!categoryExists) {
        console.warn(`[requestOnduty] Warning: category '${prismaData.category}' not found in ondutyMaster table. Setting to null for MySQL record.`);
        delete prismaData.category;
      }
    }

    // Save the business record and tracker together, independently of Oracle.
    const saved = await prisma_Connector.$transaction(async tx => {
      const employeeLock = await tx.$queryRawUnsafe(
        'SELECT id FROM `user` WHERE id_card = ? FOR UPDATE',
        String(req.headers.idcard),
      );
      if (!employeeLock?.length) {
        const error = new Error('Employee profile was not found for this OnDuty request.');
        error.code = 'ON_DUTY_EMPLOYEE_NOT_FOUND';
        throw error;
      }

      const activeSession = normalizePrismaOnDuty(await tx.on_duty.findFirst({
        where: {
          comp_code: COMPCODE,
          id_card: req.headers.idcard,
          in_out: 'IN',
          approval_status: { in: ['pending', 'approved'] },
          ...getCurrentOndutyDateWhere(),
        },
        orderBy: { created_at: 'desc' },
      }));
      if (activeSession) {
        const error = new Error(
          `OnDuty session ${activeSession.docId} is still checked in. Check it out before starting another attendance cycle.`
        );
        error.code = 'ON_DUTY_ACTIVE_SESSION';
        error.activeSession = activeSession;
        throw error;
      }

      const existing = docid
        ? normalizePrismaOnDuty(await tx.on_duty.findUnique({ where: { doc_id: docid } }))
        : null;
      const isReserved = existing && existing.idCard === req.headers.idcard &&
        existing.compCode === COMPCODE && existing.create === 0 && existing.inOut === '';
      const allocation = await withOracleConnection(async oracleConnection => {
        const reserved = Boolean(isReserved) &&
          !(await oracleOndutyDocIdExists(oracleConnection, existing.docId, COMPCODE));
        const next = reserved
          ? null
          : await getNextAvailableOndutyDocId({
            compCode: COMPCODE,
            client: tx,
            oracleConnection,
          });
        return { reserved, next };
      });
      const data = {
        ...toSnakeCaseFields(prismaData),
        in_out: 'IN',
        comp_code: COMPCODE,
        id_card: req.headers.idcard,
        create: 1,
        updated_at: new Date(),
      };
      const record = normalizePrismaOnDuty(allocation.reserved
        ? await tx.on_duty.update({ where: { id: existing.id }, data })
        : await tx.on_duty.create({
          data: { ...data, doc_id: allocation.next.docId, created_at: new Date() },
        }));
      await tx.location.create({
        data: {
          latitude: Number(location.inLatitude),
          longitude: Number(location.inLongtiude),
          time_stamp: BigInt(Number(req.body.location_timestamp)),
          accuracy: Number(req.body.location_accuracy),
          comp_code: COMPCODE,
          user_id: record.idCard,
          doc_id: record.docId,
          address: location.inAddress,
        },
      });
      await tx.trackers.upsert({
        where: { user_id: record.idCard },
        create: { user_id: record.idCard, is_live: false, comp_code: COMPCODE, emp_name: record.empName },
        update: { is_live: false, doc_id: null, comp_code: COMPCODE, emp_name: record.empName },
      });

      const oracleData = {
        ID: generateUniqueId_Number(),
        DOCID: record.docId,
        IDCARD: record.idCard,
        EMPNAME: record.empName,
        HOD: record.hod,
        HR: record.hr,
        APPROVALSTATUS: String(record.approvalStatus ?? 'pending'),
        USERID: record.userId ?? null,
        OTHERS: record.others,
        GROUP_TYPE: record.group ?? 'onduty',
        INOUT: record.inOut,
        PHOTO: record.photo,
        COMPCODE: String(record.compCode),
        IN_LOCATION: record.inLocation,
        IN_TIME: in_time,
        IN_LATITUDE: record.inLatitude,
        IN_LONGTIUDE: record.inLongtiude,
        VECHILENO: record.vehicleNo,
        BUNK: record.bunk,
        START_KM: record.startKm,
        SVECHILEKM: record.startVehicleKm,
        CATEGORY: record.category ?? 1,
        CREATE_FLAG: Number.isFinite(Number(create)) ? Number(create) : 0,
        TO_ONDUTY: record.toOnduty ? 1 : 0,
        UPDATEDAT: formatDateToOracle(record.updatedAt),
        CREATEDAT: formatDateToOracle(record.createdAt),
      };

      const sql = `
        INSERT INTO ONDUTY (
          id, docid, idcard, empname, hod, hr, approvalstatus,
          userid, others, group_type, inout, photo, compcode,
          in_location, in_time, in_latitude, in_longtiude,
          vechileno, bunk, start_km, svechilekm,
          category, create_flag, to_onduty, updatedat, createdat
        ) VALUES (
          :ID, :DOCID, :IDCARD, :EMPNAME, :HOD, :HR, :APPROVALSTATUS,
          :USERID, :OTHERS, :GROUP_TYPE, :INOUT, :PHOTO, :COMPCODE,
          :IN_LOCATION, :IN_TIME, :IN_LATITUDE, :IN_LONGTIUDE,
          :VECHILENO, :BUNK, :START_KM, :SVECHILEKM,
          :CATEGORY, :CREATE_FLAG, :TO_ONDUTY,
          TO_DATE(:UPDATEDAT, 'YYYY-MM-DD HH24:MI:SS'),
          TO_DATE(:CREATEDAT, 'YYYY-MM-DD HH24:MI:SS')
        )
      `;
      const outboxId = await enqueueOndutyOracleWrite(tx, {
        kind: 'IN',
        sql,
        binds: oracleData,
      });

      return { record, outboxId };
    }, { maxWait: 15000, timeout: 60000 });
    prismaRecord = saved.record;
    mysqlSaved = true;

    const oracleSync = await submitOndutyOracleWrite({
      outboxId: saved.outboxId,
      docId: prismaRecord.docId,
      compCode: COMPCODE,
      kind: 'IN',
    });

    return res.status(201).json({
      status: 1,
      message: 'Onduty request created successfully',
      oracleSync,
      data: mapOnduty(prismaRecord),
    });

  } catch (err) {
    if (err.code === 'ON_DUTY_ACTIVE_SESSION') {
      cleanupFile();
      return res.status(409).json({
        status: 0,
        message: err.message,
        data: {
          docId: err.activeSession.docId,
          docDate: err.activeSession.docDate,
          inOut: err.activeSession.inOut,
        },
      });
    }
    if (err.code === 'ON_DUTY_EMPLOYEE_NOT_FOUND') {
      cleanupFile();
      return res.status(404).json({ status: 0, message: err.message });
    }
    logServiceError('OnDutyService:requestOnduty', err, req);
    console.error('requestOnduty error:', err);

    if (mysqlSaved) {
      return res.status(201).json({ status: 1, message: 'Onduty saved in MySQL; Oracle synchronization pending.', oracleSync: 'pending', data: mapOnduty(prismaRecord) });
    }
    cleanupFile();

    if (err.code === 'P2002') {
      return res.status(409).json({ status: 0, message: 'Duplicate entry detected' });
    }
    if (err.code === 'P2003') {
      const field = String(err.meta?.field_name || '');
      let message = 'Unable to complete request because a related record was not found.';
      if (field.includes('userId') || field.includes('user_id')) {
        message = 'User profile not found. Please log out, sign in again, or contact your administrator.';
      } else if (field.includes('category')) {
        message = 'Selected on-duty category is invalid. Please select a valid category and try again.';
      } else {
        message = `Unable to process request due to an invalid reference (${field || 'record'}).`;
      }
      return res.status(400).json({
        status: 0,
        message,
        error: process.env.NODE_ENV === 'development' ? err.message : undefined,
      });
    }

    if (err.errorNum) {
      return res.status(500).json({ status: 0, message: `Oracle error: ${err.message}`, oraError: err.errorNum });
    }

    return res.status(500).json({
      status: 0,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined,
    });

  }
}

export async function addOnduty_master(req, res) {
  const data = req?.body?.data || {};
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  try {
    const result = normalizePrismaOnDutyMaster(await prisma_Connector.on_duty_master.create({
      data: { ...toSnakeCaseFields(data), comp_code: COMPCODE },
    }));
    if (result?.id) {
      return res.json({ status: 1, data: serializeIstDateValues(mapOndutyMaster(result)) });
    } else {
      return res.json({ status: 0, data: null });
    }
  } catch (err) {
    logServiceError('OnDutyService:addOnduty_master', err, req);
    console.error(err);

    return res.json({ status: 0, message: err?.message || 'Failed to add onduty master', data: null });
  }
}



export async function send_location(req, res) {
  
  console.log(req?.body);

  const data = req?.body
  const COMPCODE = String(req?.headers?.compcode).toUpperCase()
  try {
    const numLat = Number(data.latitude);
    const numLon = Number(data.longitude);
    if (isNaN(numLat) || isNaN(numLon)) {
      return res.status(400).json({ status: 0, message: 'Invalid latitude or longitude' });
    }

    const rawTime = data.timeStamp ?? data.timestamp;
    const isNumericTimestamp = typeof rawTime === 'number' || typeof rawTime === 'bigint' ||
      (typeof rawTime === 'string' && /^\d+$/.test(rawTime.trim()));
    let parsedDateTime = null;
    if (!isNumericTimestamp && typeof rawTime === 'string') {
      try {
        parsedDateTime = parseIstDateTime(rawTime);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
      }
    }
    const numericTime = isNumericTimestamp
      ? Number(rawTime)
      : (parsedDateTime ? parsedDateTime.getTime() : NaN);
    const timestampNum = Number.isSafeInteger(numericTime) && numericTime > 0 && numericTime < 100000000000
      ? numericTime * 1000
      : numericTime;
    if (!Number.isSafeInteger(timestampNum) || timestampNum <= 0) {
      return res.status(400).json({ status: 0, message: 'A valid GPS capture timestamp is required.' });
    }
    const timeStampVal = BigInt(timestampNum);

    // Convert coordinates to address for separate address column
    const resolvedAddress = (data.address && !data.address.includes('Unknown'))
      ? data.address
      : await getAddressFromCoords(numLat, numLon);

    const locationPayload = {
      latitude: numLat,
      longitude: numLon,
      timeStamp: timeStampVal,
      createdAt: new Date(),
      accuracy: data.accuracy != null && !isNaN(Number(data.accuracy)) ? Number(data.accuracy) : null,
      speed: data.speed != null && !isNaN(Number(data.speed)) ? Number(data.speed) : null,
      bearing: data.bearing != null && !isNaN(Number(data.bearing)) ? Number(data.bearing) : null,
      altitude: data.altitude != null && !isNaN(Number(data.altitude)) ? Number(data.altitude) : null,
      provider: data.provider != null ? String(data.provider) : null,
      compCode: COMPCODE || (data.compCode ? String(data.compCode).trim().toUpperCase() : null),
      userId: data.userId != null ? String(data.userId).trim() : null,
      docId: data.docId != null ? String(data.docId).trim() : null,
      address: resolvedAddress || null,
    };

    const result = normalizePrismaLocation(await prisma_Connector.location.create({
      data: toSnakeCaseFields(locationPayload),
    }));
    // var auvit_data={PERMISSIONID:String(result?.permissionId),THRS:result?.thrs,APPROVALSTATUS:String(result?.approvalStatus),DOCID:String(result?.docid),REASON:result?.reason,TTIME:result?.tTime,FTIME:result?.fTime,COMPCODE:String(result?.compCode),CREATED_BY:String(result?.createdBy),CREATED_ON:formatDateToOracle(result?.createdOn),MODIFIED_BY:result?.createdBy,MODIFIED_ON:formatDateToOracle(result?.modifiedOn),IDCARD:Number(result?.userId),DOCDATE:result?.docDate,IS_CANCELLED:'false'}
    if (result?.id) {
      const safeResult = {
        ...result,
        timeStamp: Number(result.timeStamp),
        timestamp: Number(result.timeStamp),
        address: result.address || resolvedAddress,
        locationName: result.address || resolvedAddress,
        isLive: true,
      };
      const responseResult = serializeIstDateValues(safeResult);

      try {
        const io = getIO();
        if (io) {
          io.emit('location_update', responseResult);
          if (responseResult.userId) {
            io.emit(`location_update:${responseResult.userId}`, responseResult);
          }
        }
      } catch (sockErr) {
        console.warn('[send_location] Socket broadcast warning:', sockErr?.message);
      }

      return res.json({ status: 1, data: responseResult });
    } else {
      return res.json({ status: 0, data: {} })
    }

  } catch (err) {
    logServiceError('OnDutyService:send_location', err, req);
     console.error(err);
    return res.status(500).json({ status: 0, message: 'Failed to record location', error: err?.message });
   


  }


}






async function getLocationAccess(req) {
  const COMPCODE = String(req?.headers?.compcode || '').trim().toUpperCase();
  const requesterId = String(req?.headers?.idcard || '').trim();

  if (!COMPCODE || !requesterId) {
    return { error: 'Company and employee identity are required.', statusCode: 400 };
  }

  const requester = normalizePrismaUser(await prisma_Connector.user.findFirst({
    where: {
      id_card: requesterId,
      active: true,
    },
    select: {
      id_card: true,
      level: true,
      is_admin: true,
      is_all_party: true,
      companies: { select: { company_code: true } },
    },
  }));

  if (!requester) {
    return { error: 'You are not authorized for this company.', statusCode: 403 };
  }

  const isCompanyAdmin = requester.isAdmin ||
    requester.isAllParty ||
    requester.level === 'admin' ||
    requester.level === 'top';

  const hasCompanyAccess = isCompanyAdmin ||
    !requester.companies?.length ||
    requester.companies.some(
      c => String(c.companyCode || '').trim().toUpperCase() === COMPCODE
    );

  if (!hasCompanyAccess) {
    return { error: 'You are not authorized for this company.', statusCode: 403 };
  }

  const users = (await prisma_Connector.user.findMany({
    where: {
      active: true,
      ...(isCompanyAdmin
        ? {}
        : { OR: [{ id_card: requesterId }, { hod: requesterId }, { hr: requesterId }] }),
    },
    select: { id_card: true, user_name: true },
  })).map(normalizePrismaUser);

  const allowedUsers = users.some(user => user.idCard === requesterId)
    ? users
    : [{ idCard: requesterId, userName: null }, ...users];

  return {
    COMPCODE,
    requesterId,
    allowedUsers,
    allowedUserIds: allowedUsers.map(user => user.idCard).filter(Boolean),
  };
}

async function getPermittedTrackingUsers(access) {
  const trackers = (await prisma_Connector.trackers.findMany({
    where: {
      comp_code: access.COMPCODE,
      user_id: { in: access.allowedUserIds },
    },
  })).map(normalizePrismaTracker);
  const trackersByUser = new Map(trackers.map(tracker => [tracker.userId, tracker]));

  // OnDuty is the source of truth for whether an employee is currently live.
  // Tracker rows are retained as optional metadata only; periodic tracking is
  // not required for an active OnDuty employee to appear in the roster.
  const activeSessions = (await prisma_Connector.on_duty.findMany({
    where: {
      comp_code: access.COMPCODE,
      id_card: { in: access.allowedUserIds },
      in_out: 'IN',
      AND: [getCurrentOndutyDateWhere()],
    },
    orderBy: { created_at: 'desc' },
    select: { id_card: true, doc_id: true },
  })).map(normalizePrismaOnDuty);
  const activeDocByUser = new Map();
  for (const session of activeSessions) {
    if (!activeDocByUser.has(session.idCard)) {
      activeDocByUser.set(session.idCard, session.docId);
    }
  }

  return access.allowedUsers.map(user => {
    const tracker = trackersByUser.get(user.idCard);
    const activeDocId = activeDocByUser.get(user.idCard);
    const isLive = activeDocByUser.has(user.idCard);
    return {
      ...(tracker || {}),
      userId: user.idCard,
      UserId: user.idCard,
      idCard: user.idCard,
      empName: tracker?.empName || user.userName || user.idCard,
      empname: tracker?.empName || user.userName || user.idCard,
      isLive,
      docid: isLive ? activeDocId : null,
      docId: isLive ? activeDocId : null,
    };
  });
}

export async function get_tracking_users(req, res) {
  try {
    const access = await getLocationAccess(req);
    if (access.error) {
      return res.status(access.statusCode).json({ status: 0, message: access.error });
    }

    return res.json({ status: 1, data: await getPermittedTrackingUsers(access) });
  } catch (error) {
    logServiceError('OnDutyService:get_tracking_users', error, req);
    console.error('get_tracking_users error:', error);
    return res.status(500).json({ status: 0, message: 'Unable to load permitted employees.' });
  }
}

export async function get_live_location(req, res) {
  try {
    const access = await getLocationAccess(req);
    if (access.error) {
      return res.status(access.statusCode).json({ status: 0, message: access.error });
    }

    const userId = String(req?.query?.userId || access.requesterId).trim();
    if (!access.allowedUserIds.includes(userId)) {
      return res.status(403).json({ status: 0, message: 'You cannot view this employee location.' });
    }

    const activeOnduty = normalizePrismaOnDuty(await prisma_Connector.on_duty.findFirst({
      where: {
        comp_code: access.COMPCODE,
        id_card: userId,
        in_out: 'IN',
        AND: [getCurrentOndutyDateWhere()],
      },
      orderBy: { created_at: 'desc' },
    }));

    // Punched-out employees have no active session and must not expose a live
    // location, regardless of any stale tracker or location rows.
    if (!activeOnduty) {
      return res.json([]);
    }

    const currentDocId = activeOnduty.docId;

    let latestLocation = null;
    if (currentDocId) {
      latestLocation = normalizePrismaLocation(await prisma_Connector.location.findFirst({
        where: { comp_code: access.COMPCODE, user_id: userId, doc_id: currentDocId },
        orderBy: { time_stamp: 'desc' },
      }));
    }

    if (
      !latestLocation ||
      latestLocation.docId !== currentDocId ||
      !validStoredCoordinatePair(latestLocation.latitude, latestLocation.longitude)
    ) {
      return res.json([]);
    }
    const locationSource = latestLocation;

    const numLat = Number(locationSource.latitude);
    const numLon = Number(locationSource.longitude);
    const storedTimestamp = Number(locationSource.timeStamp);
    const timestampNum = Number.isSafeInteger(storedTimestamp) &&
      storedTimestamp > 0 && storedTimestamp < 100000000000
      ? storedTimestamp * 1000
      : storedTimestamp;
    if (!Number.isSafeInteger(timestampNum) || timestampNum <= 0) return res.json([]);

    // Ensure live location always provides a human-readable converted address
    let liveAddress = locationSource.address || locationSource.locationName || locationSource.location || null;
    if (!liveAddress || liveAddress.startsWith('Near ') || liveAddress.includes('Unknown') || liveAddress === 'Location unavailable' || liveAddress === 'GPS coordinates ready') {
      const resolved = await getAddressFromCoords(numLat, numLon);
      if (resolved && !resolved.startsWith('Near ')) {
        liveAddress = resolved;
        if (typeof latestLocation.id === 'number') {
          prisma_Connector.location.update({
            where: { id: latestLocation.id },
            data: { address: resolved },
          }).catch(() => {});
        }
      }
    }

    return res.json(serializeIstDateValues([{
      id: locationSource.id,
      userId: locationSource.userId,
      compCode: locationSource.compCode,
      latitude: numLat,
      longitude: numLon,
      docId: locationSource.docId,
      isLive: true,
      address: liveAddress || `Near ${numLat.toFixed(4)}, ${numLon.toFixed(4)}`,
      locationName: liveAddress || `Near ${numLat.toFixed(4)}, ${numLon.toFixed(4)}`,
      createdAt: locationSource.createdAt,
      timestamp: timestampNum,
      timeStamp: timestampNum,
    }]));
  } catch (error) {
    logServiceError('OnDutyService:get_live_location', error, req);
    console.error('get_live_location error:', error);
    return res.status(500).json({ status: 0, message: 'Unable to load live location.' });
  }
}

export async function requestReachedOut(req, res) {
  const { docid, VEHICLENO, ...reset } = req?.body;
  const COMPCODE = String(req.headers?.compcode).toUpperCase();
  const Idcard = String(req?.headers?.idcard);

  try {
    if (!String(docid || '').trim()) {
      return res.status(400).json({ status: 0, message: 'OnDuty reference is required.' });
    }

    const currentOnduty = normalizePrismaOnDuty(await prisma_Connector.on_duty.findFirst({
      where: { doc_id: docid, id_card: Idcard, comp_code: COMPCODE }
    }));

    if (!currentOnduty) {
      return res.json({ status: 0, message: "Onduty record not found" });
    }

    const outTime = String(currentOnduty.outTime || '').trim();
    if (
      currentOnduty.inOut !== 'OUT' ||
      !outTime ||
      ['null', 'undefined'].includes(outTime.toLowerCase())
    ) {
      return res.status(409).json({
        status: 0,
        message: 'Please complete OnDuty OUT before marking Reached.',
      });
    }

    const endKmVal = reset?.Evechilekm ?? reset?.endVehicleKm ?? reset?.end_km ?? reset?.endKm;

    // New clients omit location. Do not overwrite previously recorded OUT data
    // on Reached unless a legacy client explicitly supplies a valid pair/address.
    const outLocationData = readOptionalOndutyOutLocation(reset);

    const result = normalizePrismaOnDuty(await prisma_Connector.on_duty?.update({
      where: { doc_id: docid },
      data: toSnakeCaseFields({
        ...(reset.end_km != null || reset.endKm != null ? { endKm: String(reset.endKm ?? reset.end_km) } : {}),
        ...(reset.Evechilekm != null || reset.endVehicleKm != null ? { endVehicleKm: String(reset.endVehicleKm ?? reset.Evechilekm) } : {}),
        ...(outLocationData || {}),
        inOut: "OUT",
        updatedAt: new Date()
      })
    }));

    if (result?.id) {
      const vNo = VEHICLENO || result.vehicleNo || "" + Idcard;
      if (endKmVal) {
        await prisma_Connector?.vechile_km?.upsert({
          where: { vehicle_no: vNo },
          create: { km: String(endKmVal), vehicle_no: vNo, comp_code: COMPCODE },
          update: { km: String(endKmVal), comp_code: COMPCODE }
        });
      }
      await prisma_Connector?.trackers?.updateMany({ where: { user_id: Idcard }, data: { end_doc_id: "" } });
      res.json({ status: 1, data: mapOnduty(result) });
    } else {
      res.json({ status: 0, data: {} });
    }
  } catch (err) {
    logServiceError('OnDutyService:requestReachedOut', err, req);
    res.json({ status: 0, data: {} });
    console.error("requestReachedOut error:", err);
  }
}

export async function get_reached(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  const Idcard = String(req?.headers?.idcard);
  const currentDay = getCurrentDayRange();

  try {
    const data = normalizePrismaTracker(await prisma_Connector?.trackers?.findUnique({
      where: { user_id: Idcard },
    }));
    const targetDocId = data?.endDocId || data?.endDocid;
    if (!targetDocId) {
      return res.json({ status: 0, data: {} });
    }
    const result = normalizePrismaOnDuty(await prisma_Connector.on_duty.findFirst({
      where: {
        comp_code: COMPCODE,
        doc_id: targetDocId,
        in_out: "OUT",
        end_vehicle_km: null,
        create: 1,
        created_at: currentDay,
      }
    }));
    if (result?.endVehicleKm) {
      res.json({ status: 0, data: {} });
    } else if (result) {
      // No historical location backfill or mutation on this read.
      res.json({ status: 1, data: mapOnduty(result) });
    } else {
      res.json({ status: 0, data: {} });
    }
  } catch (err) {
    logServiceError('OnDutyService:get_reached', err, req);
    console.error('get_reached error:', err);
    res.json({ status: 0, data: {} });
  }
}

export async function get_history_location(req, res) {
  try {
    const access = await getLocationAccess(req);
    if (access.error) {
      return res.status(access.statusCode).json({ status: 0, message: access.error });
    }

    const date = String(req?.query?.date || '').trim();
    const requestedUserId = String(req?.query?.userId || '').trim();
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ status: 0, message: 'Date must use YYYY-MM-DD format.' });
    }

    let dateRange;
    try {
      dateRange = date ? getIstDateRange(date) : getCurrentIstDateRange();
    } catch {
      return res.status(400).json({ status: 0, message: 'The requested date is invalid.' });
    }
    const { date: archiveDate, startOfDay, endExclusive } = dateRange;

    if (requestedUserId && !access.allowedUserIds.includes(requestedUserId)) {
      return res.status(403).json({ status: 0, message: 'You cannot view this employee history.' });
    }

    const allowedIds = requestedUserId ? [requestedUserId] : access.allowedUserIds;

    // Retrieve available trip dates for this employee so the UI can navigate between dates
    const tripDatesRows = (await prisma_Connector.on_duty.findMany({
      where: {
        comp_code: access.COMPCODE,
        id_card: { in: allowedIds },
      },
      select: { doc_date: true, created_at: true },
      orderBy: { created_at: 'desc' },
    })).map(normalizePrismaOnDuty);
    const availableDates = Array.from(new Set(
      tripDatesRows
        .map(row => {
          const tripDate = row.docDate || row.createdAt;
          return tripDate ? formatDateToOracle(tripDate)?.slice(0, 10) : null;
        })
        .filter(Boolean)
    ));

    const groupByDocId = dataArray => dataArray.reduce(
      (acc, item) => {
        if (!item.docId) return acc;
        const docId = String(item.docId);
        if (!acc.docIds.includes(docId)) acc.docIds.push(docId);
        acc.groupedData[docId] = acc.groupedData[docId] || [];
        acc.groupedData[docId].push({
          ...item,
          latitude: Number(item.latitude),
          longitude: Number(item.longitude),
          address: item.address || item.location || null,
          locationName: item.address || item.location || null,
          timestamp: item.timeStamp != null ? Number(item.timeStamp) : (item.timestamp != null ? Number(item.timestamp) : (item.createdAt ? parseIstDateTime(item.createdAt).getTime() : null)),
          timeStamp: item.timeStamp != null ? Number(item.timeStamp) : (item.timestamp != null ? Number(item.timestamp) : (item.createdAt ? parseIstDateTime(item.createdAt).getTime() : null)),
        });
        return acc;
      },
      { groupedData: {}, docIds: [] },
    );

    const nextArchiveDate = formatDateToOracle(endExclusive)?.slice(0, 10);
    const archiveDates = [...new Set([archiveDate, nextArchiveDate].filter(Boolean))];
    const archiveFiles = [];
    try {
      for (const fileDate of archiveDates) {
        for (const [candidate, compressed] of [
          [jsonFilePaths(fileDate), false],
          [compressedFilePaths(fileDate), true],
        ]) {
          try {
            await fsp.access(candidate, fs.constants.R_OK);
            archiveFiles.push({ path: candidate, compressed });
            break;
          } catch (archiveError) {
            if (archiveError.code !== 'ENOENT') throw archiveError;
          }
        }
      }
    } catch (readErr) {
      logServiceError('OnDutyService:get_history_location', readErr, req);
      console.error('Location archive lookup error:', readErr);
      return res.status(500).json({
        status: 0,
        data: [],
        meta: [],
        message: 'Failed to locate location history.',
      });
    }

    let archivedRecords = [];
    for (const archiveFile of archiveFiles) {
      let fileContent;
      try {
        const archiveBuffer = await fsp.readFile(archiveFile.path);
        fileContent = archiveFile.compressed
          ? Buffer.from(gunzipSync(archiveBuffer)).toString('utf8')
          : archiveBuffer.toString('utf8');
      } catch (readErr) {
        logServiceError('OnDutyService:get_history_location', readErr, req);
        console.error(`Location archive read error (${archiveFile.path}):`, readErr);
        return res.status(500).json({
          status: 0,
          data: [],
          meta: [],
          availableDates,
          message: 'Failed to read location history.',
        });
      }

      if (fileContent.trim()) {
        try {
          const trimmed = fileContent.trim();
          const jsonData = trimmed.startsWith('{')
            ? JSON.parse(`[${trimmed.replace(/}\s*{/g, '},{')}]`)
            : JSON.parse(trimmed);
          archivedRecords.push(...(Array.isArray(jsonData) ? jsonData : [jsonData]));
        } catch (parseErr) {
          logServiceError('OnDutyService:get_history_location', parseErr, req);
          console.error(`Location archive JSON parse error (${archiveFile.path}):`, parseErr);
          return res.status(500).json({
            status: 0,
            data: [],
            meta: [],
            availableDates,
            message: 'Failed to parse location history.',
          });
        }
      }
    }

    const databaseRecords = await prisma_Connector.location.findMany({
      where: {
        comp_code: access.COMPCODE,
        user_id: { in: allowedIds },
        doc_id: { not: null },
        created_at: { gte: startOfDay, lt: endExclusive },
      },
      orderBy: { created_at: 'asc' },
    });
    const historyFilter = {
      allowedUserIds: allowedIds,
      compCode: access.COMPCODE,
      startOfDay,
      endExclusive,
    };
    const archiveLocationRecords = mergeLocationHistoryRecords(archivedRecords, [], historyFilter);
    const locationRecords = mergeLocationHistoryRecords(
      archiveLocationRecords,
      databaseRecords,
      historyFilter,
    );
    const { groupedData, docIds } = groupByDocId(locationRecords);

    const ondutyTrips = (await prisma_Connector.on_duty.findMany({
      where: {
        comp_code: access.COMPCODE,
        id_card: { in: allowedIds },
        OR: [
          { doc_date: { gte: startOfDay, lt: endExclusive } },
          { created_at: { gte: startOfDay, lt: endExclusive } },
        ],
      },
      orderBy: { created_at: 'asc' },
    })).map(normalizePrismaOnDuty);
    const punchLocations = buildOnDutyPunchLocations(ondutyTrips);

    for (const trip of ondutyTrips) {
      const docId = trip.docId;
      if (!docId) continue;
      if (!docIds.includes(docId)) docIds.push(docId);
      groupedData[docId] = groupedData[docId] || [];

      const hasIn = validStoredCoordinatePair(trip.inLatitude, trip.inLongtiude);
      const hasOut = validStoredCoordinatePair(trip.outLatitude, trip.outLongtiude);
      const tripTimestamp = parseIstDateTime(trip.docDate || trip.createdAt).getTime();
      const checkoutTimestamp = parseIstDateTime(trip.createdAt).getTime();

      if (groupedData[docId].length === 0) {
        if (hasIn) {
          groupedData[docId].push({
            id: `onduty-in-${docId}`,
            docId,
            userId: trip.idCard,
            compCode: trip.compCode,
            latitude: Number(trip.inLatitude),
            longitude: Number(trip.inLongtiude),
            location: trip.inLocation,
            address: trip.inAddress || trip.inLocation,
            locationName: trip.inAddress || trip.inLocation,
            createdAt: trip.docDate || trip.createdAt,
            timestamp: tripTimestamp,
            timeStamp: tripTimestamp,
            kind: 'start',
            label: 'Start (Check-in)'
          });
        }
        if (hasOut) {
          groupedData[docId].push({
            id: `onduty-out-${docId}`,
            docId,
            userId: trip.idCard,
            compCode: trip.compCode,
            latitude: Number(trip.outLatitude),
            longitude: Number(trip.outLongtiude),
            location: trip.outLocation,
            address: trip.outAddress || trip.outLocation,
            locationName: trip.outAddress || trip.outLocation,
            createdAt: trip.createdAt,
            timestamp: checkoutTimestamp,
            timeStamp: checkoutTimestamp,
            kind: 'end',
            label: 'End (Check-out)'
          });
        }
      }
    }

    for (const docId of Object.keys(groupedData)) {
      groupedData[docId] = sortHistoryPoints(groupedData[docId]);
    }

    if (!Object.values(groupedData).some(points => points.length > 0)) {
      return res.json({
        status: 0,
        data: [],
        meta: [],
        availableDates,
        punchLocations,
        message: 'No location data found for this date.',
      });
    }

    const historyAvailableDates = availableDates.includes(archiveDate)
      ? availableDates
      : [...availableDates, archiveDate];

    return res.json({
      status: 1,
      data: [serializeIstDateValues(groupedData)],
      meta: docIds.filter(Boolean),
      availableDates: historyAvailableDates,
      punchLocations,
      source: archiveLocationRecords.length > 0 ? 'file' : 'db',
    });
  } catch (err) {
    logServiceError('OnDutyService:get_history_location', err, req);
    console.error('get_history_location error:', err);
    return res.status(500).json({
      status: 0,
      data: [],
      meta: [],
      message: 'Internal server error',
    });
  }
}






export async function requestOndutyOut(req, res) {
  const { docid, ...reset } = req?.body;
  const COMPCODE = String(req.headers?.compcode).toUpperCase();
  const Idcard = String(req?.headers?.idcard);
  const out_time = formatDateToOracle(new Date()).split(' ')[1];

  let savedResult = null;

  try {
    const outLocationData = validateOndutyOutLocation(reset);
    if (!outLocationData) {
      return res.status(400).json({
        status: 0,
        message: 'A valid, fresh GPS fix is required. Please capture your location again to check out.',
      });
    }

    // 1. Validate
    if (!docid) {
      return res.status(400).json({ status: 0, message: 'docid is required.' });
    }

    // 2. Check record exists
    const existing = normalizePrismaOnDuty(await prisma_Connector.on_duty.findUnique({
      where: { doc_id: docid },
    }));

    if (!existing) {
      return res.status(404).json({ status: 0, message: `No onduty record found for docid: ${docid}` });
    }

    // 3. Security: ensure this user owns the record
    if (existing.idCard !== Idcard || existing.compCode !== COMPCODE) {
      return res.status(403).json({ status: 0, message: 'Unauthorized: This OnDuty record does not belong to you.' });
    }

    // 4. Guard: prevent re-closing an already closed session
    if (existing.inOut === 'OUT') {
      return res.status(409).json({
        status: 0,
        message: 'This OnDuty session is already checked out.',
        data: { docId: existing.docId, outTime: existing.outTime },
      });
    }

    // MySQL checkout and tracker state are one local transaction.
    const toOnduty = reset.to_onduty === true || reset.to_onduty === 'true' || reset.toOnduty === true;
    const saved = await prisma_Connector.$transaction(async tx => {
      const record = normalizePrismaOnDuty(await tx.on_duty.update({
        where: { doc_id: docid },
        data: toSnakeCaseFields({
          ...outLocationData, outTime: out_time,
          endKm: reset.end_km != null ? String(reset.end_km) : (reset.endKm != null ? String(reset.endKm) : null),
          endVehicleKm: reset.Evechilekm != null ? String(reset.Evechilekm) : (reset.endVehicleKm != null ? String(reset.endVehicleKm) : null),
          toOnduty, inOut: 'OUT', updatedAt: new Date(),
        }),
      }));
      await tx.trackers.upsert({
        where: { user_id: Idcard },
        create: { user_id: Idcard, is_live: false, comp_code: COMPCODE, doc_id: null, end_doc_id: toOnduty ? null : docid },
        update: { is_live: false, comp_code: COMPCODE, doc_id: null, end_doc_id: toOnduty ? '' : docid },
      });

      const sql = `
        UPDATE ONDUTY
        SET
          OUT_LOCATION  = :OUT_LOCATION,
          OUT_LATITUDE  = :OUT_LATITUDE,
          OUT_LONGTIUDE = :OUT_LONGTIUDE,
          OUT_TIME      = :OUT_TIME,
          END_KM        = :END_KM,
          INOUT         = 'OUT',
          TO_ONDUTY     = :TO_ONDUTY,
          UPDATEDAT     = TO_DATE(:UPDATEDAT, 'YYYY-MM-DD HH24:MI:SS'),
          UPDATE_FLAG   = 1
        WHERE DOCID    = :DOCID
          AND COMPCODE = :COMPCODE
      `;
      const oracleBinds = {
        OUT_LOCATION: record.outLocation ?? null,
        OUT_LATITUDE: record.outLatitude ?? null,
        OUT_LONGTIUDE: record.outLongtiude ?? null,
        OUT_TIME: record.outTime ?? null,
        END_KM: record.endKm ?? null,
        TO_ONDUTY: record.toOnduty ? 1 : 0,
        UPDATEDAT: formatDateToOracle(record.updatedAt),
        DOCID: record.docId,
        COMPCODE,
      };
      const outboxId = await enqueueOndutyOracleWrite(tx, {
        kind: 'OUT',
        sql,
        binds: oracleBinds,
        updatedAt: record.updatedAt,
      });
      return { record, outboxId };
    });
    savedResult = saved.record;

    const oracleSync = await submitOndutyOracleWrite({
      outboxId: saved.outboxId,
      docId: savedResult.docId,
      compCode: COMPCODE,
      kind: 'OUT',
    });
    return res.status(200).json({ status: 1, data: mapOnduty(savedResult), isNext: toOnduty,
      message: 'OnDuty OUT submitted successfully.', oracleSync });

  } catch (err) {
    logServiceError('OnDutyService:requestOndutyOut', err, req);
    console.error('requestOndutyOut error:', err);
    if (savedResult) return res.status(200).json({ status: 1, data: mapOnduty(savedResult), isNext: savedResult.toOnduty, message: 'OnDuty OUT saved in MySQL; Oracle synchronization pending.', oracleSync: 'pending' });

    if (err.code === 'P2002') {
      return res.status(409).json({ status: 0, message: 'Duplicate entry detected in trackers. Please try again.' });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({ status: 0, message: 'Onduty record not found.' });
    }
    if (err.code === 'P2003') {
      const field = String(err.meta?.field_name || '');
      let message = 'Unable to complete request because a related record was not found.';
      if (field.includes('userId') || field.includes('user_id')) {
        message = 'User profile not found. Please log out, sign in again, or contact your administrator.';
      } else if (field.includes('category')) {
        message = 'Selected on-duty category is invalid. Please select a valid category and try again.';
      } else {
        message = `Unable to process request due to an invalid reference (${field || 'record'}).`;
      }
      return res.status(400).json({
        status: 0,
        message,
        error: process.env.NODE_ENV === 'development' ? err.message : undefined,
      });
    }

    if (err.errorNum) {
      return res.status(500).json({ status: 0, message: `Oracle error: ${err.message}`, oraError: err.errorNum });
    }

    return res.status(500).json({
      status: 0,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined,
    });

  }
}

export async function requestonduty_Approval(req, res) {
  const COMPCODE = String(req.headers?.compcode).toUpperCase();
  const docid = req?.body?.docid;
  const p_app = req?.body?.approval;
  const approvedBy = req?.body?.approvedBy;
  const rejectBy = req?.body?.rejectBy;
  const reject_reason = req?.body?.reject_reason || req?.body?.rejectRemark || req?.body?.rejectReason || req?.body?.reason || '';

  let savedResult = null;

  try {
    // 1. Validate
    if (!docid || !p_app) {
      return res.status(400).json({
        status: 0,
        message: "docid and approval status are required.",
      });
    }

    if (!["approved", "rejected", "pending"].includes(p_app)) {
      return res.status(400).json({
        status: 0,
        message: `Invalid approval status: ${p_app}`,
      });
    }

    if (p_app === "rejected" && !reject_reason) {
      return res.status(400).json({
        status: 0,
        message: "reject_reason is required when rejecting.",
      });
    }

    // 2. Check record exists
    const existing = normalizePrismaOnDuty(await prisma_Connector.on_duty.findUnique({
      where: { doc_id: docid },
    }));

    if (!existing) {
      return res.status(404).json({
        status: 0,
        message: `No onduty record found for docid: ${docid}`,
      });
    }

    // 3. Prisma UPDATE
    const saved = await prisma_Connector.$transaction(async tx => {
      const result = normalizePrismaOnDuty(await tx.on_duty.update({
        where: { doc_id: docid },
        data: {
          approval_status: p_app,
          approved_by: approvedBy ?? null,
          reject_by: rejectBy ?? null,
          reject_reason: reject_reason ?? null,
          updated_at: new Date(),
        },
      }));

      if (!result?.id) {
        const error = new Error('Prisma update failed.');
        error.code = 'ON_DUTY_UPDATE_FAILED';
        throw error;
      }

      const sql = `
        UPDATE ONDUTY
        SET
          APPROVALSTATUS = :APPROVALSTATUS,
          APPROVEDBY     = :APPROVEDBY,
          REJECTBY       = :REJECTBY,
          REJECT_REASON  = :REJECT_REASON,
          UPDATEDAT      = TO_DATE(:UPDATEDAT, 'YYYY-MM-DD HH24:MI:SS'),
          UPDATE_FLAG    = 1
        WHERE DOCID    = :DOCID
          AND COMPCODE = :COMPCODE
      `;
      const oracleBinds = {
        APPROVALSTATUS: p_app,
        APPROVEDBY: approvedBy ?? null,
        REJECTBY: rejectBy ?? null,
        REJECT_REASON: reject_reason ?? null,
        UPDATEDAT: formatDateToOracle(result.updatedAt),
        DOCID: docid,
        COMPCODE,
      };
      const outboxId = await enqueueOndutyOracleWrite(tx, {
        kind: 'APPROVAL',
        sql,
        binds: oracleBinds,
        updatedAt: result.updatedAt,
      });
      return { result, outboxId };
    });

    savedResult = saved.result;
    const oracleSync = await submitOndutyOracleWrite({
      outboxId: saved.outboxId,
      docId: savedResult.docId,
      compCode: COMPCODE,
      kind: 'APPROVAL',
    });
    return res.status(200).json({ status: 1, data: mapOnduty(savedResult), message: `OnDuty ${p_app} successfully.`, oracleSync });

  } catch (err) {
    logServiceError('OnDutyService:requestonduty_Approval', err, req);
    console.error("requestonduty_Approval error:", err);
    if (savedResult) return res.status(200).json({ status: 1, data: mapOnduty(savedResult), oracleSync: 'pending', message: 'OnDuty approval saved in MySQL; Oracle synchronization pending.' });

    if (err.code === "P2025") {
      return res.status(404).json({
        status: 0,
        message: "Onduty record not found in Prisma.",
      });
    }

    return res.status(500).json({
      status: 0,
      message: "Internal server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });

  }
}

export async function get_all_Onduty_reason(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();

  try {
    const result = (await prisma_Connector.on_duty_master.findMany({
      where: { comp_code: COMPCODE },
    })).map(normalizePrismaOnDutyMaster);
    res.json({ status: 1, data: serializeIstDateValues(mapOndutyMasterList(result)) });
  }
  catch (err) {
    logServiceError('OnDutyService:get_all_Onduty_reason', err, req);
    console.error(err);

    res.json({ status: 0, data: [] });
  }
}

export async function get_Uploaded_IMAG(req, res) {
  try {
    const filename = req?.query?.image
    if (filename) {
      const ImagePath = path.join(process.cwd(), ".", "uploads")
      res.setHeader('Content-Type', 'image/png');
      if (fs.existsSync(ImagePath + "/" + filename)) {

        const ImageStream = fs?.createReadStream(ImagePath + "/" + filename)
        ImageStream.pipe(res)
      } else {
        res?.json({ error: "No Image Founded" })
      }
    }

  } catch (error) {
    logServiceError('OnDutyService:get_Uploaded_IMAG', error, req);
    res?.json({ error: "No Image Founded" })
  }
}

// â”€â”€ Standard Function Aliases â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const getOndutyEntries = get__Onduty;
export const getOndutyEdit = get__Onduty_edit;
export const getOndutyDocId = getDocId;
export const getVehicles = get__Vechile;
export const getVehicleKm = get__vechilekm;
export const getAllOndutyReasons = get_all_Onduty_reason;
export const getHistoryLocation = get_history_location;
export const getLiveLocation = get_live_location;
export const getTrackingUsers = get_tracking_users;
export const getReachedTrips = get_reached;
export const getUploadedImage = get_Uploaded_IMAG;
export const approveOndutyRequest = requestonduty_Approval;
export const saveLocationTracking = send_location;







