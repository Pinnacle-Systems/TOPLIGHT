import { getConnection } from "../constants/dbConnection.js";
import formatDateToOracle from "../utils/oracleDateFormat.js";
import { generateUniqueId_Number } from "../utils/idGenerator.js";
import { prisma_Connector } from "../config/prismaConfig.js";
import { logServiceError } from "../utils/logger.js";
import { getAttendanceSourceMarker } from "./attendanceSourceMarker.js";
import { resolvePunchTime } from "./attendancePunchTime.js";
import digitValidator, { digitSlicer } from "../utils/digitValidator.js";
import { normalizePrismaUser } from "../utils/prismaFieldMapper.js";

async function resolvePunchTarget(req, res) {
  const requesterIdcard = String(req?.headers?.idcard || "").trim();
  const bodyIdcard = String(req?.body?.idcard || req?.body?.idCard || "").trim();
  const targetIdcard = bodyIdcard || requesterIdcard;
  const bodyCompCode = req?.body?.compcode || req?.body?.compCode;
  const isDelegatedPunch =
    targetIdcard.toUpperCase() !== requesterIdcard.toUpperCase();
  const targetCompCode = String(
    isDelegatedPunch
      ? bodyCompCode || ""
      : req?.headers?.compcode || bodyCompCode || ""
  ).trim().toUpperCase();

  if (!targetIdcard || !targetCompCode) {
    res.status(400).json({
      status: 0,
      message: "Employee ID and company code are required.",
    });
    return null;
  }

  if (isDelegatedPunch) {
    if (!requesterIdcard) {
      res.status(401).json({ status: 0, message: "Requester identity is required." });
      return null;
    }

    const requester = normalizePrismaUser(await prisma_Connector.user.findUnique({
      where: { id_card: requesterIdcard },
      select: {
        id_card: true,
        is_admin: true,
        companies: { select: { company_code: true } },
      },
    }));

    if (!requester) {
      res.status(403).json({ status: 0, message: "Requester is not authorized to punch for employees." });
      return null;
    }


    if (!requester.isAdmin) {
      const hasCompanyAccess = requester.companies.some(
        company => String(company.companyCode || "").trim().toUpperCase() === targetCompCode
      );
      if (!hasCompanyAccess) {
        res.status(403).json({ status: 0, message: "You are not authorized to punch for this company." });
        return null;
      }

      const assignedEmployee = normalizePrismaUser(await prisma_Connector.user.findFirst({
        where: { id_card: targetIdcard, hod: requester.idCard },
        select: { id_card: true },
      }));

      if (!assignedEmployee) {
        res.status(403).json({ status: 0, message: "You are not authorized to punch for this employee." });
        return null;
      }
    }
  }

  return { COMPCODE: targetCompCode, Idcard: targetIdcard, isDelegatedPunch };
}

// ---------------------------------------------------------------------------
// SHARED HELPER â€” get last punch row for today
// Returns: { inout: 0|1, atttime, unqid } or null
// ---------------------------------------------------------------------------
async function getLastPunchToday(connection, COMPCODE, Idcard , level , self ) {
   if(level === "admin" && self ) {
  Idcard =  digitValidator(Idcard , 11) ?  digitSlicer(Idcard) : 0
   }
  
  const result = await connection.execute(
    `SELECT INOUT, ATTTIME, UNQID
     FROM (
       SELECT INOUT, ATTTIME, UNQID
       FROM ${COMPCODE}ATT
       WHERE COMPCODE = :COMPCODE
         AND IDCARD   = :IDCARD
         AND TRUNC(ATTDATE) = TRUNC(SYSDATE)
       ORDER BY ATTDATE DESC, ATTTIME DESC
     )
     WHERE ROWNUM = 1`,
    { COMPCODE, IDCARD: Idcard }
  );
 console.log("LOG",result.rows)
  if (!result.rows?.length) return null;

  const [inout, atttime, unqid] = result.rows[0];
  return { inout, atttime, unqid };
}

// ---------------------------------------------------------------------------
// SHARED HELPER â€” INSERT a new punch row
// ---------------------------------------------------------------------------

async function resolveAuthorizedPunchTime(req, target, lastPunch, actionType) {
  const rawTime = req.body?.atttime ?? req.body?.punchTime ?? req.body?.time;
  const hasManualTime = rawTime != null && String(rawTime).trim() !== "";
  let allowManual = Boolean(target?.isDelegatedPunch);

  if (!allowManual && hasManualTime && req.body?.manual) {
    const requesterIdcard = String(req?.headers?.idcard || "").trim();
    if (requesterIdcard) {
      const requester = normalizePrismaUser(await prisma_Connector.user.findUnique({
        where: { id_card: requesterIdcard },
        select: { id_card: true, is_admin: true, level: true },
      }));
      const level = String(requester?.level || "").toLowerCase();
      if (requester?.isAdmin || level === "admin" || level === "hod" || level === "hr") {
        allowManual = true;
      } else if (requester?.idCard) {
        const subordinate = normalizePrismaUser(await prisma_Connector.user.findFirst({
          where: { OR: [{ hod: requester.idCard }, { hr: requester.idCard }] },
          select: { id_card: true },
        }));
        allowManual = Boolean(subordinate);
      }
    }
  }

  return resolvePunchTime({
    rawTime,
    allowManual,
    lastPunch,
    actionType,
  });
}

async function insertPunchRow(connection, { COMPCODE, Idcard, inout, pmno, atttime, empname, sourceMarker ,HREMPLOYMASTID , level , self }) {
  const UNQID = String(generateUniqueId_Number());
  const now = new Date();
  const istFormatted = formatDateToOracle(now) || "";
  const [istDatePart, istTime] = istFormatted.split(" ");
  const [yyyy, mm, dd] = (istDatePart || "").split("-");
  const dateStr = `${dd}-${mm}-${yyyy}`;
  const actualTime = atttime || istTime;

  const CHK = String(Idcard).substring(0, 10)
    + dateStr
    + String(actualTime).substring(0, 8);

  const attDateTimeStr = `${yyyy}-${mm}-${dd}`;
  
  if(level === "admin" && self){
   
   Idcard =  digitValidator(Idcard , 11) ?  digitSlicer(Idcard) : 0
  }



  const sql = `
    INSERT INTO ${COMPCODE}ATT (
      ATTDATE, ATTTIME, COMPCODE, IDCARD,
      USERNAME, IPADD, INOUT, PMNO, UNQID, CHK, DTYPE ,HREMPLOYMASTID
    ) VALUES (
      TO_DATE(:ATTDATE_TIME, 'YYYY-MM-DD'), :ATTTIME, :COMPCODE, :IDCARD,
      :USERNAME, :IPADD, :INOUT, :PMNO, :UNQID, :CHK, :DTYPE ,:HREMPLOYMASTID
    )
  `;

  const binds = {
    ATTDATE_TIME: attDateTimeStr,
    ATTTIME: actualTime,
    COMPCODE,
    IDCARD: Idcard,
    USERNAME: empname ?? null,
    IPADD: sourceMarker,
    INOUT: inout,               // 1 = IN, 0 = OUT
    PMNO: pmno,
    UNQID,
    CHK,                        // max 28 chars
    DTYPE: "ACTUAL",
    HREMPLOYMASTID:HREMPLOYMASTID
  };

  const result = await connection.execute(sql, binds);
  return { result, UNQID };
}


 async function getUserDetails({Idcard  ,COMPCODE},res) {
    const connection = await getConnection(res)
    try {
     
            const sql=`  
SELECT B.HREMPLOYMASTID
FROM HREMPLOYMAST A
 JOIN HREMPLOYDETAILS B ON A.HREMPLOYMASTID=B.HREMPLOYMASTID
JOIN GTDESIGNATIONMAST C ON C.GTDESIGNATIONMASTID=B.DESIGNATION
JOIN GTDEPTDESGMAST D ON D.GTDEPTDESGMASTID=B.DEPTNAME
JOIN GTCOMPMAST CM ON  CM.GTCOMPMASTID=A.COMPCODE 
left join  HRECONTACTDETAILS E on E.HREMPLOYMASTID=A.HREMPLOYMASTID
WHERE A.IDCARDNO=:IDCARDNO and CM.COMPCODE=:COMPCODE
`
            const result =await connection.execute(sql,{COMPCODE,IDCARDNO:Idcard})  
       const resp = result?.rows?.[0]
       
        return  {
           HREMPLOYMASTID: resp?.[0]
          } 


          

        }
    
    catch (err) {
      logServiceError('UserService:getUserDetails', err, {Idcard  ,COMPCODE});
        console.log(err)
    }
    finally {
        await connection.close()
    }
}


// ---------------------------------------------------------------------------
// PUNCH IN  â€” POST /attendance/punch-in
// Headers : compcode, idcard
// Body    : { idcard, compcode, empname, manual? }
// ---------------------------------------------------------------------------
export async function punchIn(req, res) {
  const { empname ,HREMPLOYMASTID ,level ,self } = req.body || {};
  let connection;
  let stage = "resolve-target";
  let targetTable = null;

  try {
    const target = await resolvePunchTarget(req, res);
    console.log("punchIn target:", target);
    if (!target) return;
    const { COMPCODE, Idcard, isDelegatedPunch } = target;
    targetTable = `${COMPCODE}ATT`;
    const sourceMarker = getAttendanceSourceMarker({
      delegated: isDelegatedPunch,
      manual: req.body?.manual,
    });
    stage = "connect";
    connection = await getConnection();


     if(!HREMPLOYMASTID){
     req.body.HREMPLOYMASTID   = await(await getUserDetails({Idcard:Idcard , COMPCODE:COMPCODE},res))?.HREMPLOYMASTID
    }
    // 1. Check last punch â€” must be INOUT=0 (OUT) or no row at all to allow IN

    stage = "read-last-punch";
    const lastPunch = await getLastPunchToday(connection, COMPCODE, Idcard , level , self);


    if (lastPunch && lastPunch.inout === 1) {
      // Last punch was IN â†’ already punched in, block duplicate
      return res.status(400).json({
        status: 0,
        message: "Already punched in. Please punch out first.",
        data: { inTime: lastPunch.atttime },
      });
    }

    // 2. lastPunch is null (no punch today) OR lastPunch.inout === 0 (last was OUT)
    //    Both cases allow a new PUNCH IN — manual time for employee punches, or backend IST
    const now = new Date();
    const resolvedTime = await resolveAuthorizedPunchTime(req, target, lastPunch, "IN");
    if (!resolvedTime.ok) {
      return res.status(resolvedTime.statusCode || 400).json({
        status: 0,
        message: resolvedTime.error,
      });
    }
    const inTime = resolvedTime.time;

    

    stage = "insert-punch";
    const { result, UNQID } = await insertPunchRow(connection, {
      COMPCODE,
      Idcard,
      inout: 1,           // IN
      pmno: 1,           // MOBATTLOG_TRG maps PMNO=2 to OUT; other values map to IN
      atttime: inTime,
      empname,
      sourceMarker,
      HREMPLOYMASTID : HREMPLOYMASTID || req.body.HREMPLOYMASTID,
      level :level ,
      self : self
    });

    if (!result?.rowsAffected || result.rowsAffected < 1) {
      return res.status(500).json({ status: 0, message: "Oracle insert failed." });
    }

    stage = "commit";
    await connection.commit();

    return res.status(201).json({
      status: 1,
      message: "Punch In successful.",
      data: {
        unqid: UNQID,
        idcard: Idcard,
        inTime,
        punchDate: formatDateToOracle(now),
      },
    });

  } catch (err) {
    logServiceError(
      `AttendanceService:punchIn stage=${stage} table=${JSON.stringify(targetTable)}`,
      err,
      req,
    );
    try { await connection?.rollback(); } catch (_) { }
    return res.status(500).json({
      status: 0,
      message: err.errorNum ? `Oracle error: ${err.message}` : "Internal server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  } finally {
    await connection?.close();
  }
}


// ---------------------------------------------------------------------------
// PUNCH OUT  â€” PUT /attendance/punch-out
// Headers : compcode, idcard
// Body    : { idcard?, compcode?, empname?, manual? }
// ---------------------------------------------------------------------------
export async function punchOut(req, res) {
  let connection;

  try {
    const target = await resolvePunchTarget(req, res);
    if (!target) return;
    const { COMPCODE, Idcard, isDelegatedPunch} = target;
    const {HREMPLOYMASTID ,  level , self} = req.body
    const sourceMarker = getAttendanceSourceMarker({
      delegated: isDelegatedPunch,
      manual: req.body?.manual,
    });
    connection = await getConnection();


     if(!HREMPLOYMASTID){
     req.body.HREMPLOYMASTID   = await(await getUserDetails({Idcard:Idcard , COMPCODE:COMPCODE},res)).HREMPLOYMASTID
    }

    // 1. Check last punch â€” must be INOUT=1 (IN) to allow OUT
    const lastPunch = await getLastPunchToday(connection, COMPCODE, Idcard ,level , self );

    if (!lastPunch) {
      return res.status(404).json({
        status: 0,
        message: "No punch-in found for today. Please punch in first.",
      });
    }

    if (lastPunch.inout === 0) {
      // Last punch was OUT â†’ already punched out
      return res.status(400).json({
        status: 0,
        message: "Already punched out. Please punch in first.",
        data: { outTime: lastPunch.atttime },
      });
    }

    // 2. lastPunch.inout === 1 → valid, insert OUT row — manual time for employee punches, or backend IST
    const now = new Date();
    const resolvedTime = await resolveAuthorizedPunchTime(req, target, lastPunch, "OUT");
    if (!resolvedTime.ok) {
      return res.status(resolvedTime.statusCode || 400).json({
        status: 0,
        message: resolvedTime.error,
      });
    }
    const outTime = resolvedTime.time;

    const { result, UNQID } = await insertPunchRow(connection, {
      COMPCODE,
      Idcard,
      inout: 0,           // OUT
      pmno: 2,           // MOBATTLOG_TRG uses PMNO=2 to mark an OUT punch
      atttime: outTime,
      empname: req.body?.empname || lastPunch?.username || null,
      sourceMarker,
      HREMPLOYMASTID : HREMPLOYMASTID || req.body.HREMPLOYMASTID,
      self: self,
      level : level
    });

    if (!result?.rowsAffected || result.rowsAffected < 1) {
      return res.status(500).json({ status: 0, message: "Oracle insert failed." });
    }

    await connection.commit();

    return res.status(200).json({
      status: 1,
      message: "Punch Out successful.",
      data: {
        unqid: UNQID,
        idcard: Idcard,
        inTime: lastPunch.atttime,   // from the IN row
        outTime,
        punchDate: formatDateToOracle(now),
      },
    });

  } catch (err) {
    logServiceError("AttendanceService:punchOut", err, req);
    try { await connection?.rollback(); } catch (_) { }
    return res.status(500).json({
      status: 0,
      message: err.errorNum ? `Oracle error: ${err.message}` : "Internal server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  } finally {
    await connection?.close();
  }
}


// ---------------------------------------------------------------------------
// GET STATUS  â€” GET /attendance/status
// Headers : compcode, idcard
// Returns : { punchIn, punchOut, status: "NONE"|"IN"|"OUT" }
// ---------------------------------------------------------------------------
export async function getAttendanceStatus(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  var Idcard = String(req?.headers?.idcard);
  const level = req?.query.level 
  const self  = req?.query?.self

  const connection = await getConnection();

  try {
    // Fetch all today's rows ordered oldestâ†’newest
     if(level === "admin" && self){
       Idcard =  digitValidator(Idcard , 11) ?  digitSlicer(Idcard) : 0
        }
    const result = await connection.execute(
      `SELECT INOUT, ATTTIME
       FROM ${COMPCODE}ATT
       WHERE COMPCODE = :COMPCODE
         AND IDCARD   = :IDCARD
         AND IPADD IN('By HOD/Admin','Captured via Mobile')
         AND TRUNC(ATTDATE) = TRUNC(SYSDATE)
       ORDER BY ATTDATE ASC, ATTTIME ASC`,
      { COMPCODE, IDCARD: Idcard }
    );

    if (!result.rows?.length) {
      return res.status(200).json({
        status: 1,
        data: { punchIn: null, punchOut: null, status: "NONE" },
      });
    }

    // Find first IN row and last OUT row
    let punchIn = null;
    let punchOut = null;

    for (const [inout, atttime] of result.rows) {
      if (inout === 1 && !punchIn) punchIn = atttime;  // first IN
      if (inout === 0) punchOut = atttime;  // last OUT
    }

    // Status = last row's INOUT
    const lastRow = result.rows[result.rows.length - 1];
    const lastInout = Number(lastRow[0]);

    return res.status(200).json({
      status: 1,
      data: {
        punchIn,
        punchOut,
        // "IN"  â†’ last punch was IN  â†’ show PUNCH OUT button
        // "OUT" â†’ last punch was OUT â†’ show PUNCH IN button
        status: lastInout === 1 ? "IN" : "OUT",
      },
    });

  } catch (err) {
    logServiceError("AttendanceService:getAttendanceStatus", err, req);
    return res.status(500).json({ status: 0, message: err.message });
  } finally {
    await connection?.close();
  }
}



// ---------------------------------------------------------------------------
// GET PUNCH SUMMARY  â€” GET /attendance/summary
// Headers : compcode, idcard  (via SetHeader)
// Returns : punches[], totalPunches, totalMinutesWorked, totalTimeFormatted
// ---------------------------------------------------------------------------
export async function getPunchSummary(req, res) {
  const COMPCODE = String(req?.headers?.compcode).toUpperCase();
  const Idcard = String(req?.headers?.idcard);

  const connection = await getConnection();

  try {
    const result = await connection.execute(
      `SELECT INOUT, ATTTIME, ATTDATE
       FROM ${COMPCODE}ATT
       WHERE COMPCODE = :COMPCODE
         AND IDCARD   = :IDCARD
          AND IPADD IN('By HOD/Admin','Captured via Mobile')
         AND TRUNC(ATTDATE) = TRUNC(SYSDATE)
       ORDER BY ATTDATE ASC, ATTTIME ASC`,
      { COMPCODE, IDCARD: Idcard }
    );

    if (!result.rows?.length) {
      return res.status(200).json({
        status: 1,
        data: {
          punches: [],
          totalPunches: 0,
          totalMinutesWorked: 0,
          totalTimeFormatted: "00:00",
        },
      });
    }

    const rows = result.rows; // [[INOUT, ATTTIME, ATTDATE], ...]

    // â”€â”€ Build punch pairs (INâ†’OUT) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const punches = [];
    let totalSeconds = 0;
    let pendingIn = null;   // holds the unmatched IN row

    for (const [inout, atttime] of rows) {
      const statusDigit = Number(inout);
      if (statusDigit === 1) {
        // New IN punch
        pendingIn = atttime;
      } else if (statusDigit === 0 && pendingIn) {
        // OUT punch paired with previous IN
        const inSecs = timeToSeconds(pendingIn);
        const outSecs = timeToSeconds(atttime);
        const durationSeconds = outSecs - inSecs;
        const validDuration = durationSeconds > 0 ? durationSeconds : 0;

        punches.push({
          inTime: pendingIn,
          outTime: atttime,
          durationSeconds: validDuration,
          durationFormatted: formatDuration(validDuration),
        });

        totalSeconds += validDuration;
        pendingIn = null;
      }
    }

    // If there's an unmatched IN (still inside), add it as active with duration
    if (pendingIn) {
      const inSecs = timeToSeconds(pendingIn);
      const nowParts = new Date();
      const nowSecs = (nowParts.getHours() * 3600) + (nowParts.getMinutes() * 60) + nowParts.getSeconds();
      const activeSeconds = Math.max(0, nowSecs - inSecs);

      totalSeconds += activeSeconds;

      punches.push({
        inTime: pendingIn,
        outTime: null,        // still inside
        durationSeconds: activeSeconds,
        durationMinutes: Math.floor(activeSeconds / 60),
        durationFormatted: activeSeconds > 0 ? `Active (${formatDuration(activeSeconds)})` : "Active",
      });
    }

    // â”€â”€ Calculate total span (first punch to last punch/now) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const firstRow = rows[0];
    const lastRow = rows[rows.length - 1];

    const spanStart = firstRow[1]; // atttime of first punch
    let spanEnd = lastRow[1];  // atttime of last punch

    // If last punch is IN (1), span ends at current time
    if (Number(lastRow[0]) === 1) {
      spanEnd = formatDateToOracle(new Date()).split(" ")[1];
    }

    const spanSecs = timeToSeconds(spanEnd) - timeToSeconds(spanStart);
    const totalSpanSeconds = spanSecs > 0 ? spanSecs : 0;

    return res.status(200).json({
      status: 1,
      data: {
        punches,
        totalPunches: punches.length,
        totalMinutesWorked: Math.floor(totalSpanSeconds / 60),
        totalTimeFormatted: formatDuration(totalSpanSeconds),
        totalSpanSeconds,
        totalSpanFormatted: formatDuration(totalSpanSeconds),
      },
    });

  } catch (err) {
    logServiceError("AttendanceService:getPunchSummary", err, req);
    return res.status(500).json({ status: 0, message: err.message });
  } finally {
    await connection?.close();
  }
}

// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// "09:30:05" â†’ 34205 (seconds since midnight)
function timeToSeconds(timeStr) {
  if (!timeStr) return 0;
  const [h, m, s] = timeStr.split(":").map(Number);
  return (h * 3600) + (m * 60) + (s || 0);
}

function getPunchDirection(inout, pmno) {
  if (inout !== null && inout !== undefined && String(inout).trim() !== '') {
    const direction = Number(inout);
    if (direction === 0 || direction === 1) return direction;
  }

  const punchNo = Number(pmno);
  if (punchNo === 1) return 1;
  if (punchNo === 2) return 0;
  return null;
}

// Format seconds into "HH:mm:ss" for both summary and log rows
function formatDuration(totalSeconds) {
  if (!totalSeconds || totalSeconds <= 0) return "00:00:00";

  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatTimeIST(timeStr) {
  if (!timeStr || timeStr === '--:--' || timeStr === '-' || timeStr === 'null') return '--:--';
  const str = String(timeStr).trim();
  if (/am|pm/i.test(str)) return str.toUpperCase();
  const parts = str.split(':');
  if (parts.length >= 2) {
    let h = parseInt(parts[0], 10);
    const m = String(parts[1]).padStart(2, '0');
    if (isNaN(h)) return str;
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
  }
  return str;
}

function formatHumanDuration(totalSeconds) {
  if (!totalSeconds || totalSeconds <= 0) return "0m";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0 && m === 0) return `${h}h 0m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}


// ---------------------------------------------------------------------------
// GET ATTENDANCE APPROVAL LIST FROM ATT
// ---------------------------------------------------------------------------
export async function fetchAttendanceApprovalItems(connection, { COMPCODE, employeeIds = [], includeAll = false } = {}) {
  const uniqueEmployeeIds = Array.isArray(employeeIds)
    ? [...new Set(employeeIds.map(id => String(id || '').trim()).filter(Boolean))]
    : [];
  const canViewAllEmployees = includeAll === true;
  if (!canViewAllEmployees && uniqueEmployeeIds.length === 0) return [];

  const employeeFilter = canViewAllEmployees
    ? ''
    : `AND IDCARD IN (${uniqueEmployeeIds.map((_, index) => `:employee${index}`).join(', ')})`;
  const binds = Object.fromEntries(uniqueEmployeeIds.map((id, index) => [`employee${index}`, id]));
  const sql = `
    WITH PENDING_PUNCHES AS (
      SELECT ATTDATE, ATTTIME, COMPCODE, IDCARD, INOUT, PMNO, UNQID, USERNAME, DTYPE, APPROVAL_STATUS
      FROM ${COMPCODE}ATT
      WHERE IDCARD IS NOT NULL
        AND (APPROVAL_STATUS IS NULL OR LOWER(TRIM(APPROVAL_STATUS)) = 'pending')
        ${employeeFilter}
        AND IPADD IN('By HOD/Admin','Captured via Mobile')
    ),
    PENDING_DAYS AS (
      SELECT DISTINCT IDCARD, TRUNC(ATTDATE) AS ATTDATE_DAY
      FROM PENDING_PUNCHES
    ),
    RANKED_HISTORY AS (
      SELECT
        A.IDCARD,
        TRUNC(A.ATTDATE) AS ATTDATE_DAY,
        CASE
          WHEN TRIM(TO_CHAR(A.INOUT)) = '1' THEN 1
          WHEN TRIM(TO_CHAR(A.INOUT)) = '0' THEN 0
          WHEN TRIM(TO_CHAR(A.PMNO)) = '1' THEN 1
          WHEN TRIM(TO_CHAR(A.PMNO)) = '2' THEN 0
        END AS LATEST_INOUT,
        ROW_NUMBER() OVER (
          PARTITION BY A.IDCARD, TRUNC(A.ATTDATE)
          ORDER BY A.ATTDATE DESC, A.ATTTIME DESC, A.UNQID DESC NULLS LAST
        ) AS ROW_NUM
      FROM ${COMPCODE}ATT A
      JOIN PENDING_DAYS D
        ON D.IDCARD = A.IDCARD
       AND D.ATTDATE_DAY = TRUNC(A.ATTDATE)
      WHERE A.IPADD IN('By HOD/Admin','Captured via Mobile')
        AND (A.APPROVAL_STATUS IS NULL OR LOWER(TRIM(A.APPROVAL_STATUS)) IN ('pending', 'approved'))
        AND (
          TRIM(TO_CHAR(A.INOUT)) IN ('0', '1')
          OR TRIM(TO_CHAR(A.PMNO)) IN ('1', '2')
        )
        AND REGEXP_LIKE(
          TRIM(TO_CHAR(A.ATTTIME)),
          '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
        )
    )
    SELECT
      TO_CHAR(P.ATTDATE, 'YYYY-MM-DD') AS ATTDATE_STR,
      P.ATTDATE,
      P.ATTTIME,
      P.COMPCODE,
      P.IDCARD,
      P.INOUT,
      P.PMNO,
      P.UNQID,
      P.USERNAME,
      P.DTYPE,
      P.APPROVAL_STATUS,
      H.LATEST_INOUT
    FROM PENDING_PUNCHES P
    LEFT JOIN RANKED_HISTORY H
      ON H.IDCARD = P.IDCARD
     AND H.ATTDATE_DAY = TRUNC(P.ATTDATE)
     AND H.ROW_NUM = 1
    ORDER BY P.ATTDATE DESC, P.ATTTIME DESC, P.UNQID DESC NULLS LAST
  `;

  const result = await connection.execute(sql, binds);
  if (!result?.rows?.length) return [];

  const groups = {};
  for (const [attDateStr, attdate, atttime, compcode, idcard, inout, pmno, unqid, username, dtype, approvalStatus, latestInout] of result.rows) {
    const key = `${idcard}_${attDateStr}`;
    if (!groups[key]) {
      const rawName = username ? String(username).split('@')[0].trim() : String(idcard);
      const formattedName = rawName.charAt(0).toUpperCase() + rawName.slice(1).toLowerCase();
      const latestDirection = latestInout == null ? null : Number(latestInout);
      groups[key] = {
        id: `ATT-${idcard}-${attDateStr}`,
        docid: `ATT-${idcard}-${attDateStr}`,
        docId: `ATT-${idcard}-${attDateStr}`,
        idcard: String(idcard),
        idCard: String(idcard),
        empname: formattedName,
        empName: formattedName,
        userName: formattedName,
        compcode: compcode || 'PSS',
        deptname: '',
        attDateStr: attDateStr,
        dateStr: attDateStr,
        date: attDateStr,
        docdate: attdate,
        docDate: attdate,
        createdAt: attdate,
        group: 'attendance',
        approvalStatus: approvalStatus || 'pending',
        approval_status: approvalStatus || 'pending',
        latestInout: latestDirection === 0 || latestDirection === 1 ? latestDirection : null,
        punches: [],
        firstIn: null,
        lastOut: null,
        totalPunches: 0,
      };
    }

    const punchDirection = getPunchDirection(inout, pmno);
    groups[key].punches.push({
      inout: punchDirection,
      pmno: Number(pmno),
      atttime,
      atttimeFormatted: formatTimeIST(atttime),
      unqid,
      dtype,
    });
  }

  const uniqueIdcards = [...new Set(Object.values(groups).map(g => g.idcard).filter(Boolean))];
  const userMap = {};
  if (uniqueIdcards.length > 0) {
    try {
      const users = (await prisma_Connector.user.findMany({
        where: { id_card: { in: uniqueIdcards } },
        select: { id_card: true, user_name: true }
      })).map(normalizePrismaUser);
      users.forEach(u => {
        if (u.idCard) userMap[String(u.idCard).trim()] = u.userName;
      });
    } catch (_) { }
  }

  const list = Object.values(groups).map(item => {
    if (userMap[item.idcard]) {
      item.empname = userMap[item.idcard];
      item.empName = userMap[item.idcard];
      item.userName = userMap[item.idcard];
    }
    item.punches.sort((a, b) => {
      const timeDifference = timeToSeconds(a.atttime) - timeToSeconds(b.atttime);
      if (timeDifference !== 0) return timeDifference;
      return String(a.unqid || '').localeCompare(String(b.unqid || ''), undefined, { numeric: true });
    });
    item.totalPunches = item.punches.length;

    const firstInRow = item.punches.find(p => p.inout === 1);
    const lastOutRow = [...item.punches].reverse().find(p => p.inout === 0);

    item.punchIn = firstInRow ? firstInRow.atttime : '--:--';
    item.punchOut = lastOutRow ? lastOutRow.atttime : '--:--';
    item.lastInout = item.latestInout;

    let workedSeconds = 0;
    if (firstInRow && lastOutRow) {
      const diff = timeToSeconds(lastOutRow.atttime) - timeToSeconds(firstInRow.atttime);
      if (diff > 0) workedSeconds = diff;
    }
    item.totalTimeFormatted = formatDuration(workedSeconds);
    item.humanWorked = formatHumanDuration(workedSeconds);
    item.totalMinutesWorked = Math.floor(workedSeconds / 60);
    item.punchInFormatted = formatTimeIST(item.punchIn);
    item.punchOutFormatted = formatTimeIST(item.punchOut);

    const statusTag = item.lastInout === 1
      ? 'Punched IN'
      : item.lastInout === 0 ? 'Punched OUT' : 'No valid punch';
    item.reason = `${statusTag} · Total: ${item.humanWorked}`;
    item.userdata = {
      username: item.empname,
      userName: item.empname,
      Idcard: item.idcard,
      idCard: item.idcard,
    };
    item.userData = item.userdata;

    return item;
  });

  return list;
}

export async function getApprovalRequesterScope(requesterId) {
  const normalizedRequesterId = String(requesterId || '').trim();
  if (!normalizedRequesterId) {
    return { requester: null, includeAll: false, employeeIds: [] };
  }

  const requester = normalizePrismaUser(await prisma_Connector.user.findFirst({
    where: { id_card: normalizedRequesterId },
    select: { id_card: true, user_name: true, level: true, is_admin: true },
  }));
  if (!requester) {
    return { requester: null, includeAll: false, employeeIds: [] };
  }

  const includeAll = Boolean(
    requester.isAdmin || String(requester.level || '').toLowerCase() === 'admin'
  );
  const supervisorIds = [...new Set([
    requester.idCard,
    requester.userName,
    normalizedRequesterId,
  ].map(id => String(id || '').trim()).filter(Boolean))];
  const employeeResults = supervisorIds.length > 0
    ? await prisma_Connector.user.findMany({
      where: {
        OR: [
          { hod: { in: supervisorIds } },
          { hr: { in: supervisorIds } },
        ],
      },
      select: { id_card: true },
    })
    : [];
  const employees = Array.isArray(employeeResults)
    ? employeeResults.map(normalizePrismaUser)
    : employeeResults;
  const employeeIds = Array.isArray(employees)
    ? [...new Set(
      employees.map(employee => String(employee?.idCard || '').trim()).filter(Boolean)
    )]
    : [];

  return { requester, includeAll, employeeIds };
}

export async function fetchAttendanceApprovalItemsForRequester(
  connection,
  { COMPCODE, requesterId, requesterScope } = {},
) {
  const scope = requesterScope || await getApprovalRequesterScope(requesterId);
  if (!scope.requester) return [];

  const includeAll = Boolean(
    scope.requester.isAdmin || String(scope.requester.level || '').toLowerCase() === 'admin'
  );
  const employeeIds = Array.isArray(scope.employeeIds) ? scope.employeeIds : [];
  if (!includeAll && employeeIds.length === 0) return [];

  return fetchAttendanceApprovalItems(connection, {
    COMPCODE,
    employeeIds,
    includeAll,
  });
}

export async function getAttendanceApprovalList(req, res) {
  let connection;
  try {
    const COMPCODE = String(req?.headers?.compcode).toUpperCase();
    const requesterId = String(req?.headers?.idcard || '').trim();
    connection = await getConnection();
    if (!connection) return res.status(500).json({ status: 0, message: "Database connection failed", data: [] });

    const data = await fetchAttendanceApprovalItemsForRequester(connection, { COMPCODE, requesterId });
    return res.status(200).json({ status: 1, data });
  } catch (err) {
    logServiceError("AttendanceService:getAttendanceApprovalList", err, req);
    return res.status(500).json({ status: 0, message: err.message, data: [] });
  } finally {
    await connection?.close();
  }
}


// ---------------------------------------------------------------------------
// APPROVE / REJECT ATTENDANCE RECORD (UPDATE APPROVAL_STATUS IN ATT)
// ---------------------------------------------------------------------------
export async function requestAttendance_Approval(req, res) {
  let connection;
  try {
    let {
      idcard,
      idCard,
      attdate,
      dateStr,
      date,
      unqids,
      unqid,
      docid,
      docId,
      approval,
      status,
      approvedBy,
      rejectBy,
      rejectRemark,
      rejectReason,
      reason,
    } = req.body || {};
    const COMPCODE = String(req?.headers?.compcode).toUpperCase();

    const approvalStatus = String(approval || status || '').trim().toLowerCase();
    if (!['approved', 'rejected', 'pending'].includes(approvalStatus)) {
      return res.status(400).json({
        status: 0,
        message: "Invalid approval status. Must be 'approved', 'rejected', or 'pending'.",
      });
    }

    if (!idcard && idCard) idcard = idCard;
    if (!attdate && dateStr) attdate = dateStr;
    if (!attdate && date) attdate = date;
    const effectiveDocId = docid || docId;

    if ((!idcard || !attdate) && effectiveDocId && String(effectiveDocId).startsWith('ATT-')) {
      const parts = String(effectiveDocId).split('-');
      if (parts.length >= 3) {
        if (!idcard) idcard = parts[1];
        if (!attdate) attdate = parts.slice(2).join('-');
      }
    }

    async function resolveApproverIdCard(val, headerVal) {
      const candidate = String(val || headerVal || '').trim();
      if (!candidate) return null;
      try {
        const found = normalizePrismaUser(await prisma_Connector.user.findFirst({
          where: { OR: [{ id_card: candidate }, { user_name: candidate }] },
          select: { id_card: true },
        }));
        if (found?.idCard) return String(found.idCard).trim();
      } catch (_) { }
      return candidate;
    }

    const headerIdCard = req.headers?.idcard || req.headers?.Idcard;
    const effectiveApprovedBy = approvalStatus === 'approved'
      ? await resolveApproverIdCard(approvedBy, headerIdCard)
      : null;
    const effectiveRejectBy = approvalStatus === 'rejected'
      ? await resolveApproverIdCard(rejectBy, headerIdCard)
      : null;
    const effectiveRejectReason = approvalStatus === 'rejected' ? (rejectRemark || rejectReason || reason || '') : null;

    connection = await getConnection();
    if (!connection) {
      return res.status(500).json({ status: 0, message: "Database connection failed" });
    }

    let rowsAffected = 0;

    // 1. If unqids are provided, update matching UNQIDs directly
    const validUnqids = Array.isArray(unqids) ? unqids.filter(Boolean) : (unqid ? [unqid] : []);
    if (validUnqids.length > 0) {
      const placeholders = validUnqids.map((_, i) => `:unq${i}`).join(', ');
      const bindObj = Object.fromEntries(validUnqids.map((u, i) => [`unq${i}`, String(u)]));
      bindObj.approvalStatus = approvalStatus;
      bindObj.approvedBy = effectiveApprovedBy;
      bindObj.rejectBy = effectiveRejectBy;
      bindObj.rejectRemark = effectiveRejectReason;

      const sqlByUnqid = `
        UPDATE PSSTLT.${COMPCODE}ATT
        SET 
          APPROVAL_STATUS = :approvalStatus,
          APPROVED_BY     = :approvedBy,
          REJECTED_BY     = :rejectBy,
          REJECTED_REASON = :rejectRemark,
          APPROVAL_DATE   = SYSDATE
        WHERE UNQID IN (${placeholders})
      `;
      const result = await connection.execute(sqlByUnqid, bindObj, { autoCommit: true });
      rowsAffected = result?.rowsAffected || 0;
    }

    // 2. If rowsAffected is 0 and idcard + attdate are known, update by IDCARD & ATTDATE
    if (rowsAffected === 0 && idcard && attdate) {
      const cleanDate = String(attdate).slice(0, 10);
      const sqlByDate = `
        UPDATE PSSTLT.${COMPCODE}ATT
        SET 
          APPROVAL_STATUS = :approvalStatus,
          APPROVED_BY     = :approvedBy,
          REJECTED_BY     = :rejectBy,
          REJECTED_REASON = :rejectRemark,
          APPROVAL_DATE   = SYSDATE
        WHERE IDCARD = :idcard
          AND TRUNC(ATTDATE) = TO_DATE(:attdate, 'YYYY-MM-DD')
      `;
      const result = await connection.execute(
        sqlByDate,
        {
          approvalStatus,
          approvedBy: effectiveApprovedBy,
          rejectBy: effectiveRejectBy,
          rejectRemark: effectiveRejectReason,
          idcard: String(idcard),
          attdate: cleanDate,
        },
        { autoCommit: true }
      );
      rowsAffected = result?.rowsAffected || 0;
    }

    if (rowsAffected === 0) {
      return res.status(404).json({
        status: 0,
        message: "No matching attendance records found to update.",
      });
    }

    return res.status(200).json({
      status: 1,
      message: `Attendance ${approvalStatus} successfully.`,
      rowsAffected,
    });
  } catch (err) {
    logServiceError("AttendanceService:requestAttendance_Approval", err, req);
    return res.status(500).json({ status: 0, message: err.message });
  } finally {
    await connection?.close();
  }
}

export const approveAttendanceRecord = requestAttendance_Approval;
